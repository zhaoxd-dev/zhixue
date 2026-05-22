"""
作业解析 API 路由

提供作业题目的上传、识别、AI 分析、渐进提示、答题提交和状态管理。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from pydantic import BaseModel, Field, BeforeValidator
from typing import Annotated
from datetime import datetime
import json

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import ErrorBookEntry, ChildProfile, KnowledgePoint
from app.services.homework_service import analyze_problem, get_progressive_hint, ocr_problem

router = APIRouter()


# —— Pydantic Schemas ——


class HomeworkCreate(BaseModel):
    child_id: int
    problem_image_url: Optional[str] = None  # 可选: 文本导入时不需要图片
    problem_content: Optional[str] = None  # 可提前填入 (手动输入题目)
    subject: Optional[str] = None
    knowledge_point_ids: Optional[list[int]] = None  # 手动关联知识点
    child_attempt: Optional[str] = None
    child_attempt_image_url: Optional[str] = None
    model_id: Optional[str] = None  # "provider:model"
    add_to_errorbook: bool = False  # 是否同时加入错题本


def _filter_kp_ids(v):
    """Filter out non-integer values (legacy string names) from knowledge_point_ids."""
    if not v:
        return None
    ids = [x for x in v if isinstance(x, int)]
    return ids if ids else None


class HomeworkResponse(BaseModel):
    id: int
    child_id: int
    problem_content: Optional[str] = None
    problem_image_url: Optional[str] = None
    subject: Optional[str] = None
    knowledge_point_ids: Annotated[Optional[list[int]], BeforeValidator(_filter_kp_ids)] = None
    child_attempt: Optional[str] = None
    child_attempt_image_url: Optional[str] = None
    stuck_points: Optional[str] = None
    analysis: Optional[str] = None
    correct_solution: Optional[str] = None
    status: str = "unresolved"
    created_at: datetime
    resolved_at: Optional[datetime] = None

    entry_type: Optional[str] = None

    model_config = {"from_attributes": True}


class AnalyzeRequest(BaseModel):
    model_id: Optional[str] = None


class HintRequest(BaseModel):
    model_id: Optional[str] = None


class HintResponse(BaseModel):
    hint_number: int
    hint: str
    has_more: bool


class AttemptSubmit(BaseModel):
    child_attempt: Optional[str] = None
    child_attempt_image_url: Optional[str] = None
    model_id: Optional[str] = None


class StatusUpdate(BaseModel):
    status: str  # "unresolved", "resolved", "mastered"


# —— Helpers ——


async def _verify_child_ownership(
    child_id: int,
    user_id: int,
    db: AsyncSession,
) -> ChildProfile:
    """验证子女归属权, 返回 ChildProfile 或抛出 403/404。"""
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = result.scalar_one_or_none()
    if child is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该子女档案",
        )
    if child.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权访问该子女档案",
        )
    return child


async def _get_entry_with_ownership(
    entry_id: int,
    user_id: int,
    db: AsyncSession,
) -> tuple[ErrorBookEntry, ChildProfile]:
    """获取作业条目并验证归属权。返回 (ErrorBookEntry, ChildProfile) 或抛出异常。"""
    result = await db.execute(
        select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该作业记录",
        )
    child = await _verify_child_ownership(entry.child_id, user_id, db)
    return entry, child


def _parse_existing_hints(analysis: str | None) -> list[str]:
    """从 analysis 字段中解析已有的渐进式提示。"""
    if not analysis:
        return []
    hints: list[str] = []
    parts = analysis.split("--- 提示")
    for part in parts[1:]:  # 跳过第一段 (原始分析)
        # 格式: " N ---\n提示内容"
        lines = part.strip().split("\n", 1)
        if len(lines) > 1:
            hints.append(lines[1].strip())
        elif lines:
            # 可能只有一行: " N ---提示内容"
            text = lines[0]
            sep_idx = text.find("---")
            if sep_idx != -1:
                hints.append(text[sep_idx + 3:].strip())
    return hints


async def _match_knowledge_point_ids(
    knowledge_point_names: list[str],
    db: AsyncSession,
) -> list[int]:
    """根据知识点名称模糊匹配 KnowledgePoint 表中的 ID。"""
    matched_ids: list[int] = []
    for name in knowledge_point_names:
        if not name:
            continue
        result = await db.execute(
            select(KnowledgePoint.id)
            .where(KnowledgePoint.title.ilike(f"%{name}%"))
            .limit(1)
        )
        kp_id = result.scalar_one_or_none()
        if kp_id is not None:
            matched_ids.append(kp_id)
    return matched_ids


# —— Endpoints ——


@router.post("/", response_model=HomeworkResponse, status_code=status.HTTP_201_CREATED)
async def create_homework(
    data: HomeworkCreate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    创建作业记录。

    上传题目图片后自动进行 OCR 识别; 也可手动传入 problem_content。
    """
    child = await _verify_child_ownership(data.child_id, user_id, db)

    entry = ErrorBookEntry(
        child_id=data.child_id,
        problem_image_url=data.problem_image_url,
        problem_content=data.problem_content,
        subject=data.subject,
        knowledge_point_ids=data.knowledge_point_ids,
        child_attempt=data.child_attempt,
        child_attempt_image_url=data.child_attempt_image_url,
        entry_type="both" if data.add_to_errorbook else "homework",
    )

    # 不自动 OCR 识别 — 用户手动点击"AI分析"时再调用，避免浪费 token
    db.add(entry)
    await db.commit()
    await db.refresh(entry)

    return entry


@router.get("/", response_model=List[HomeworkResponse])
async def list_homework(
    child_id: int = Query(..., description="子女ID"),
    status_filter: Optional[str] = Query(None, alias="status", description="状态筛选"),
    subject: Optional[str] = Query(None, description="学科筛选"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取子女的作业列表, 支持按状态和学科筛选。"""
    await _verify_child_ownership(child_id, user_id, db)

    stmt = (
        select(ErrorBookEntry)
        .where(ErrorBookEntry.child_id == child_id)
        .where(
            (ErrorBookEntry.entry_type == "homework") |
            (ErrorBookEntry.entry_type == "both") |
            (ErrorBookEntry.entry_type.is_(None))
        )
    )

    if status_filter:
        stmt = stmt.where(ErrorBookEntry.status == status_filter)
    if subject:
        stmt = stmt.where(ErrorBookEntry.subject == subject)

    stmt = stmt.order_by(desc(ErrorBookEntry.created_at)).offset(offset).limit(limit)

    result = await db.execute(stmt)
    entries = result.scalars().all()

    return entries


@router.get("/{entry_id}", response_model=HomeworkResponse)
async def get_homework(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取作业详情。"""
    entry, _ = await _get_entry_with_ownership(entry_id, user_id, db)
    return entry


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_homework(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """删除作业记录。"""
    entry, _ = await _get_entry_with_ownership(entry_id, user_id, db)
    await db.delete(entry)
    await db.commit()


class BatchDeleteRequest(BaseModel):
    entry_ids: list[int]


@router.post("/batch-delete")
async def batch_delete_homework(
    data: BatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """批量删除作业记录。"""
    deleted = 0
    for entry_id in data.entry_ids:
        result = await db.execute(
            select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
        )
        entry = result.scalar_one_or_none()
        if entry is None:
            continue
        await _verify_child_ownership(entry.child_id, user_id, db)
        await db.delete(entry)
        deleted += 1
    await db.commit()
    return {"deleted": deleted}


class BatchAddToErrorbookRequest(BaseModel):
    entry_ids: list[int]


@router.post("/batch-add-to-errorbook")
async def batch_add_to_errorbook(
    data: BatchAddToErrorbookRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """将选中的作业记录批量导入错题本（entry_type 设为 both）。"""
    updated = 0
    for entry_id in data.entry_ids:
        result = await db.execute(
            select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
        )
        entry = result.scalar_one_or_none()
        if entry is None:
            continue
        await _verify_child_ownership(entry.child_id, user_id, db)
        if entry.entry_type != "both":
            entry.entry_type = "both"
            updated += 1
    await db.commit()
    return {"updated": updated}


@router.post("/{entry_id}/analyze", response_model=HomeworkResponse)
async def analyze_homework(
    entry_id: int,
    data: AnalyzeRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    AI 分析作业题目。

    分析知识点、难度、学生卡点, 并尝试匹配知识图谱中的知识点 ID。
    """
    entry, child = await _get_entry_with_ownership(entry_id, user_id, db)

    if not entry.problem_content and not entry.problem_image_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="题目内容为空, 无法分析。请先上传题目图片或输入题目文字。",
        )

    # analyze_problem 本身支持多模态 (图片+文字), 不需要预先 OCR
    analysis_result = await analyze_problem(
        problem_content=entry.problem_content or "",
        problem_image_url=entry.problem_image_url,
        child_attempt=entry.child_attempt,
        child_attempt_image_url=entry.child_attempt_image_url,
        child_grade=child.grade,
        model_full_id=data.model_id,
    )

    # 保存分析结果
    entry.analysis = analysis_result.get("analysis", "")

    # 保存卡点 (JSON 列表序列化为文本)
    stuck_list = analysis_result.get("stuck_points", [])
    if stuck_list:
        entry.stuck_points = json.dumps(stuck_list, ensure_ascii=False)

    # 尝试匹配知识点 ID
    kp_names = analysis_result.get("knowledge_points", [])
    if kp_names:
        matched_ids = await _match_knowledge_point_ids(kp_names, db)
        entry.knowledge_point_ids = matched_ids

    await db.commit()
    await db.refresh(entry)

    return entry


@router.post("/{entry_id}/hint", response_model=HintResponse)
async def get_hint(
    entry_id: int,
    data: HintRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    获取渐进式提示 (苏格拉底式引导)。

    每次调用返回比上一次更具体的提示, 最多 5 个提示。
    """
    entry, child = await _get_entry_with_ownership(entry_id, user_id, db)

    if not entry.problem_content and not entry.problem_image_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="题目内容为空, 无法生成提示。请先上传题目图片或输入题目文字。",
        )

    # 若有图片但无文字, 按需 OCR 识别并保存
    problem_text = entry.problem_content
    if not problem_text and entry.problem_image_url:
        problem_text = await ocr_problem(
            image_url=entry.problem_image_url,
            child_grade=child.grade,
            model_full_id=data.model_id,
        )
        if problem_text:
            entry.problem_content = problem_text
            await db.flush()

    if not problem_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="图片识别失败, 无法生成提示。请尝试手动输入题目文字。",
        )

    # 解析已有提示
    previous_hints = _parse_existing_hints(entry.analysis)
    hint_number = len(previous_hints) + 1

    if hint_number > 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="已达到最大提示次数(5次), 请尝试自己解答或查看分析。",
        )

    hint_text = await get_progressive_hint(
        problem_content=problem_text,
        hint_number=hint_number,
        previous_hints=previous_hints,
        child_grade=child.grade,
        model_full_id=data.model_id,
    )

    # 将提示追加到 analysis 字段
    hint_block = f"\n\n--- 提示 {hint_number} ---\n{hint_text}"
    if entry.analysis:
        entry.analysis += hint_block
    else:
        entry.analysis = hint_block.strip()

    await db.commit()
    await db.refresh(entry)

    return HintResponse(
        hint_number=hint_number,
        hint=hint_text,
        has_more=hint_number < 5,
    )


@router.post("/{entry_id}/attempt", response_model=HomeworkResponse)
async def submit_attempt(
    entry_id: int,
    data: AttemptSubmit,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    提交学生的解答, 并重新进行 AI 分析。

    AI 会对比题目和学生的解答, 给出点评。
    """
    entry, child = await _get_entry_with_ownership(entry_id, user_id, db)

    # 更新学生解答
    if data.child_attempt is not None:
        entry.child_attempt = data.child_attempt
    if data.child_attempt_image_url is not None:
        entry.child_attempt_image_url = data.child_attempt_image_url

    # 如果有题目内容, 重新分析 (含学生解答)
    if entry.problem_content or entry.problem_image_url:
        analysis_result = await analyze_problem(
            problem_content=entry.problem_content or "",
            problem_image_url=entry.problem_image_url,
            child_attempt=entry.child_attempt,
            child_attempt_image_url=entry.child_attempt_image_url,
            child_grade=child.grade,
            model_full_id=data.model_id,
        )

        entry.analysis = analysis_result.get("analysis", "")

        stuck_list = analysis_result.get("stuck_points", [])
        if stuck_list:
            entry.stuck_points = json.dumps(stuck_list, ensure_ascii=False)

        kp_names = analysis_result.get("knowledge_points", [])
        if kp_names:
            matched_ids = await _match_knowledge_point_ids(kp_names, db)
            entry.knowledge_point_ids = matched_ids

    await db.commit()
    await db.refresh(entry)

    return entry


@router.put("/{entry_id}/status", response_model=HomeworkResponse)
async def update_status(
    entry_id: int,
    data: StatusUpdate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """更新作业状态 (unresolved / resolved / mastered)。"""
    entry, _ = await _get_entry_with_ownership(entry_id, user_id, db)

    valid_statuses = {"unresolved", "resolved", "mastered"}
    if data.status not in valid_statuses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"无效的状态值, 可选值: {', '.join(valid_statuses)}",
        )

    entry.status = data.status

    # 标记完成时间
    if data.status in ("resolved", "mastered"):
        from datetime import datetime, timezone
        entry.resolved_at = datetime.now(timezone.utc)
    else:
        entry.resolved_at = None

    await db.commit()
    await db.refresh(entry)

    return entry


class KnowledgePointsUpdate(BaseModel):
    knowledge_point_ids: list[int]


@router.put("/{entry_id}/knowledge-points", response_model=HomeworkResponse)
async def update_knowledge_points(
    entry_id: int,
    data: KnowledgePointsUpdate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """更新错题条目关联的知识点列表。"""
    entry, _ = await _get_entry_with_ownership(entry_id, user_id, db)

    # Validate that all provided IDs exist
    if data.knowledge_point_ids:
        kp_result = await db.execute(
            select(KnowledgePoint.id).where(KnowledgePoint.id.in_(data.knowledge_point_ids))
        )
        found_ids = {row.id for row in kp_result.all()}
        missing = [kid for kid in data.knowledge_point_ids if kid not in found_ids]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"知识点不存在: {missing}",
            )

    entry.knowledge_point_ids = data.knowledge_point_ids
    await db.commit()
    await db.refresh(entry)

    return entry

