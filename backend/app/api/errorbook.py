"""
错题本 API 路由 (Phase 6)

提供错题本的统计概览、分组列表、批量操作、PDF 导出以及薄弱知识点汇总。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select, desc, func as sa_func, case
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime, timezone
import io
import os

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import ErrorBookEntry, ChildProfile, KnowledgePoint

router = APIRouter()

# —— Subject Display Names ————————————————————

SUBJECTS_MAP = {
    "math": "数学",
    "chinese": "语文",
    "english": "英语",
    "physics": "物理",
    "chemistry": "化学",
    "biology": "生物",
    "history": "历史",
    "geography": "地理",
    "politics": "政治",
}


# —— Pydantic Schemas ————————————————————


class ErrorBookStats(BaseModel):
    total: int
    unresolved: int
    resolved: int
    mastered: int
    by_subject: dict  # {"math": {"total": 5, "unresolved": 3}, ...}
    resolution_rate: float  # 0.0 - 1.0


class ErrorBookItemResponse(BaseModel):
    id: int
    child_id: int
    problem_content: Optional[str] = None
    problem_image_url: Optional[str] = None
    subject: Optional[str] = None
    knowledge_point_ids: Optional[list] = None
    child_attempt: Optional[str] = None
    child_attempt_image_url: Optional[str] = None
    stuck_points: Optional[str] = None
    analysis: Optional[str] = None
    correct_solution: Optional[str] = None
    status: str = "unresolved"
    entry_type: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None
    knowledge_point_titles: list[str] = []  # resolved titles

    model_config = {"from_attributes": True}


class BatchStatusUpdate(BaseModel):
    entry_ids: list[int]
    status: str  # "unresolved", "resolved", "mastered"


class ExportRequest(BaseModel):
    child_id: int
    entry_ids: Optional[list[int]] = None  # 指定要导出的错题 ID 列表 (可选)
    subject: Optional[str] = None
    status: Optional[str] = None
    include_analysis: bool = True
    include_hints: bool = False


class KnowledgeSummaryItem(BaseModel):
    knowledge_point_id: int
    title: str
    error_count: int
    subject: Optional[str] = None


class ErrorBookCreate(BaseModel):
    child_id: int
    problem_content: Optional[str] = None
    problem_image_url: Optional[str] = None
    subject: Optional[str] = None
    knowledge_point_ids: Optional[List[int]] = None


class ErrorBookUpdate(BaseModel):
    problem_content: Optional[str] = None
    subject: Optional[str] = None
    knowledge_point_ids: Optional[List[int]] = None
    stuck_points: Optional[str] = None


class AnalyzeKnowledgeRequest(BaseModel):
    child_id: int
    problem_content: Optional[str] = None
    problem_image_url: Optional[str] = None
    subject: Optional[str] = None
    model_id: Optional[str] = None


class RecognizedPoint(BaseModel):
    title: str
    matched_point_id: Optional[int] = None
    confidence: float = 0.0
    is_new: bool = False


class AnalyzeKnowledgeResponse(BaseModel):
    recognized: List[RecognizedPoint]
    raw_text: Optional[str] = None


# —— Helpers ————————————————————


async def _verify_child_ownership(
    child_id: int,
    user_id: int,
    db: AsyncSession,
) -> ChildProfile:
    """验证子女归属权，返回 ChildProfile 或抛出 403/404。"""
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


async def _resolve_knowledge_point_titles(
    kp_ids: list | None,
    db: AsyncSession,
) -> list[str]:
    """将 knowledge_point_ids 列表解析为对应的知识点标题。"""
    if not kp_ids:
        return []
    # Filter to only integer IDs (the list might contain string names as fallback)
    int_ids = [kid for kid in kp_ids if isinstance(kid, int)]
    if not int_ids:
        # If all entries are strings, return them as-is (they are names already)
        return [str(kid) for kid in kp_ids]

    result = await db.execute(
        select(KnowledgePoint.id, KnowledgePoint.title)
        .where(KnowledgePoint.id.in_(int_ids))
    )
    id_to_title = {row.id: row.title for row in result.all()}
    titles = []
    for kid in kp_ids:
        if isinstance(kid, int) and kid in id_to_title:
            titles.append(id_to_title[kid])
        else:
            titles.append(str(kid))
    return titles


# —— Endpoints ————————————————————


@router.post("/", response_model=ErrorBookItemResponse, status_code=status.HTTP_201_CREATED)
async def create_error_entry(
    data: ErrorBookCreate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """手动创建错题"""
    child = await _verify_child_ownership(data.child_id, user_id, db)

    entry = ErrorBookEntry(
        child_id=data.child_id,
        problem_content=data.problem_content,
        problem_image_url=data.problem_image_url,
        subject=data.subject,
        knowledge_point_ids=data.knowledge_point_ids or [],
        entry_type="errorbook",
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)

    titles = await _resolve_knowledge_point_titles(entry.knowledge_point_ids, db)
    return ErrorBookItemResponse(
        id=entry.id,
        child_id=entry.child_id,
        problem_content=entry.problem_content,
        problem_image_url=entry.problem_image_url,
        subject=entry.subject,
        knowledge_point_ids=entry.knowledge_point_ids,
        child_attempt=entry.child_attempt,
        child_attempt_image_url=entry.child_attempt_image_url,
        stuck_points=entry.stuck_points,
        analysis=entry.analysis,
        correct_solution=entry.correct_solution,
        status=entry.status,
        entry_type=entry.entry_type,
        created_at=entry.created_at,
        resolved_at=entry.resolved_at,
        knowledge_point_titles=titles,
    )


@router.post("/analyze-knowledge", response_model=AnalyzeKnowledgeResponse)
async def analyze_knowledge_points(
    data: AnalyzeKnowledgeRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """通过AI分析题目内容，识别知识点并与已有知识点匹配"""
    import json as json_mod
    import os
    import base64

    from app.services.llm_provider import call_llm_text, call_llm_multimodal

    await _verify_child_ownership(data.child_id, user_id, db)

    if not data.problem_content and not data.problem_image_url:
        raise HTTPException(status_code=400, detail="请提供题目内容或图片")

    # Resolve image URL to base64 if local
    resolved_image_urls: list[str] = []
    if data.problem_image_url:
        url = data.problem_image_url
        if url.startswith("/uploads/"):
            file_path = os.path.join(
                os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                url.lstrip("/"),
            )
            if os.path.isfile(file_path):
                with open(file_path, "rb") as f:
                    b64 = base64.b64encode(f.read()).decode()
                ext = os.path.splitext(file_path)[1].lower().lstrip(".")
                mime = {"jpg": "jpeg", "jpeg": "jpeg", "png": "png", "gif": "gif", "webp": "webp"}.get(ext, "jpeg")
                resolved_image_urls.append(f"data:image/{mime};base64,{b64}")
            else:
                resolved_image_urls.append(url)
        else:
            resolved_image_urls.append(url)

    subject_hint = f" (科目: {data.subject})" if data.subject else ""
    has_text = bool(data.problem_content and data.problem_content.strip())
    has_image = bool(resolved_image_urls)

    if has_image:
        text_parts = []
        if has_text:
            text_parts.append(f"题目内容:\n{data.problem_content.strip()}")
        text_parts.append(
            f"请仔细分析{'以上题目和' if has_text else ''}这张图片{subject_hint}, 识别其中涉及的所有知识点。\n\n"
            f"请以JSON数组格式返回, 每个元素包含:\n"
            f'- "title": 知识点名称 (简洁准确)\n'
            f'- "confidence": 置信度 (0-1)\n\n'
            f"只返回JSON数组, 不要其他文字。示例:\n"
            f'[{{"title": "二次方程求解", "confidence": 0.9}}, {{"title": "因式分解", "confidence": 0.7}}]'
        )
        prompt = "\n".join(text_parts)
        try:
            ai_response = await call_llm_multimodal(
                system_prompt="你是一个K-12教育知识点识别专家。请从题目内容中识别涉及的知识点。",
                text_content=prompt,
                image_urls=resolved_image_urls,
                model_full_id=data.model_id,
            )
        except Exception:
            return AnalyzeKnowledgeResponse(recognized=[], raw_text="AI服务暂不可用")
    else:
        prompt = (
            f"请仔细分析以下题目内容{subject_hint}, 识别其中涉及的所有知识点。\n\n"
            f"题目内容:\n{data.problem_content.strip()}\n\n"
            f"请以JSON数组格式返回, 每个元素包含:\n"
            f'- "title": 知识点名称 (简洁准确)\n'
            f'- "confidence": 置信度 (0-1)\n\n'
            f"只返回JSON数组, 不要其他文字。示例:\n"
            f'[{{"title": "二次方程求解", "confidence": 0.9}}, {{"title": "因式分解", "confidence": 0.7}}]'
        )
        try:
            ai_response = await call_llm_text(
                system_prompt="你是一个K-12教育知识点识别专家。请从题目内容中识别涉及的知识点。",
                text_content=prompt,
                model_full_id=data.model_id,
            )
        except Exception:
            return AnalyzeKnowledgeResponse(recognized=[], raw_text="AI服务暂不可用")

    # Parse AI response JSON
    raw_text = ai_response or ""
    recognized_names: list[dict] = []
    try:
        text = raw_text.strip()
        if "```" in text:
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
            text = text.strip()
        recognized_names = json_mod.loads(text)
        if not isinstance(recognized_names, list):
            recognized_names = []
    except Exception:
        recognized_names = []

    # Match against existing knowledge points
    existing_stmt = select(KnowledgePoint.id, KnowledgePoint.title, KnowledgePoint.subject)
    if data.subject:
        existing_stmt = existing_stmt.where(KnowledgePoint.subject == data.subject)
    existing_result = await db.execute(existing_stmt)
    existing_points = existing_result.all()

    recognized: list[RecognizedPoint] = []
    for item in recognized_names:
        title = item.get("title", "")
        confidence = item.get("confidence", 0.5)
        if not title:
            continue

        matched_id = None
        for ep in existing_points:
            if ep.title == title or title in ep.title or ep.title in title:
                matched_id = ep.id
                break

        recognized.append(RecognizedPoint(
            title=title,
            matched_point_id=matched_id,
            confidence=confidence,
            is_new=matched_id is None,
        ))

    return AnalyzeKnowledgeResponse(recognized=recognized, raw_text=raw_text)


@router.put("/{entry_id}", response_model=ErrorBookItemResponse)
async def update_error_entry(
    entry_id: int,
    data: ErrorBookUpdate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """更新错题（关联知识点、感悟等）"""
    result = await db.execute(
        select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="错题不存在")

    await _verify_child_ownership(entry.child_id, user_id, db)

    update_fields = data.model_dump(exclude_unset=True)
    for field, value in update_fields.items():
        setattr(entry, field, value)

    await db.commit()
    await db.refresh(entry)

    titles = await _resolve_knowledge_point_titles(entry.knowledge_point_ids, db)
    return ErrorBookItemResponse(
        id=entry.id,
        child_id=entry.child_id,
        problem_content=entry.problem_content,
        problem_image_url=entry.problem_image_url,
        subject=entry.subject,
        knowledge_point_ids=entry.knowledge_point_ids,
        child_attempt=entry.child_attempt,
        child_attempt_image_url=entry.child_attempt_image_url,
        stuck_points=entry.stuck_points,
        analysis=entry.analysis,
        correct_solution=entry.correct_solution,
        status=entry.status,
        entry_type=entry.entry_type,
        created_at=entry.created_at,
        resolved_at=entry.resolved_at,
        knowledge_point_titles=titles,
    )


@router.get("/stats", response_model=ErrorBookStats)
async def get_error_book_stats(
    child_id: int = Query(..., description="子女ID"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取子女的错题本统计数据。
    包含总数、各状态计数、各学科分布和解决率。
    """
    await _verify_child_ownership(child_id, user_id, db)

    # --- Overall counts ---
    overall_stmt = select(
        sa_func.count(ErrorBookEntry.id).label("total"),
        sa_func.count(
            case((ErrorBookEntry.status == "unresolved", ErrorBookEntry.id))
        ).label("unresolved"),
        sa_func.count(
            case((ErrorBookEntry.status == "resolved", ErrorBookEntry.id))
        ).label("resolved"),
        sa_func.count(
            case((ErrorBookEntry.status == "mastered", ErrorBookEntry.id))
        ).label("mastered"),
    ).where(
        ErrorBookEntry.child_id == child_id,
    ).where(
        (ErrorBookEntry.entry_type == "errorbook") |
        (ErrorBookEntry.entry_type == "both") |
        (ErrorBookEntry.entry_type.is_(None))
    )

    result = await db.execute(overall_stmt)
    row = result.one()
    total = row.total or 0
    unresolved = row.unresolved or 0
    resolved = row.resolved or 0
    mastered = row.mastered or 0
    resolution_rate = (resolved + mastered) / total if total > 0 else 0.0

    # --- Per-subject breakdown ---
    subject_stmt = select(
        ErrorBookEntry.subject,
        sa_func.count(ErrorBookEntry.id).label("total"),
        sa_func.count(
            case((ErrorBookEntry.status == "unresolved", ErrorBookEntry.id))
        ).label("unresolved"),
        sa_func.count(
            case((ErrorBookEntry.status == "resolved", ErrorBookEntry.id))
        ).label("resolved"),
        sa_func.count(
            case((ErrorBookEntry.status == "mastered", ErrorBookEntry.id))
        ).label("mastered"),
    ).where(
        ErrorBookEntry.child_id == child_id,
        ErrorBookEntry.subject.is_not(None),
    ).where(
        (ErrorBookEntry.entry_type == "errorbook") |
        (ErrorBookEntry.entry_type == "both") |
        (ErrorBookEntry.entry_type.is_(None))
    ).group_by(ErrorBookEntry.subject)

    subj_result = await db.execute(subject_stmt)
    by_subject: dict = {}
    for srow in subj_result.all():
        by_subject[srow.subject] = {
            "total": srow.total or 0,
            "unresolved": srow.unresolved or 0,
            "resolved": srow.resolved or 0,
            "mastered": srow.mastered or 0,
        }

    return ErrorBookStats(
        total=total,
        unresolved=unresolved,
        resolved=resolved,
        mastered=mastered,
        by_subject=by_subject,
        resolution_rate=round(resolution_rate, 4),
    )


@router.get("/", response_model=List[ErrorBookItemResponse])
async def list_error_book(
    child_id: int = Query(..., description="子女ID"),
    status_filter: Optional[str] = Query(None, alias="status", description="状态筛选"),
    subject: Optional[str] = Query(None, description="学科筛选"),
    group_by: Optional[str] = Query(None, description="分组方式: subject / date"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取子女的错题本列表（含知识点标题解析）。

    支持按状态、学科筛选，以及按学科或日期排序分组。
    """
    await _verify_child_ownership(child_id, user_id, db)

    stmt = select(ErrorBookEntry).where(ErrorBookEntry.child_id == child_id).where(
        (ErrorBookEntry.entry_type == "errorbook") |
        (ErrorBookEntry.entry_type == "both") |
        (ErrorBookEntry.entry_type.is_(None))
    )

    if status_filter:
        stmt = stmt.where(ErrorBookEntry.status == status_filter)
    if subject:
        stmt = stmt.where(ErrorBookEntry.subject == subject)

    # Ordering based on group_by hint
    if group_by == "subject":
        stmt = stmt.order_by(ErrorBookEntry.subject, desc(ErrorBookEntry.created_at))
    elif group_by == "date":
        stmt = stmt.order_by(desc(ErrorBookEntry.created_at))
    else:
        stmt = stmt.order_by(desc(ErrorBookEntry.created_at))

    stmt = stmt.offset(offset).limit(limit)

    result = await db.execute(stmt)
    entries = result.scalars().all()

    # Resolve knowledge point titles for all entries in a single batch query
    all_kp_ids: set[int] = set()
    for entry in entries:
        if entry.knowledge_point_ids:
            for kid in entry.knowledge_point_ids:
                if isinstance(kid, int):
                    all_kp_ids.add(kid)

    id_to_title: dict[int, str] = {}
    if all_kp_ids:
        kp_result = await db.execute(
            select(KnowledgePoint.id, KnowledgePoint.title)
            .where(KnowledgePoint.id.in_(list(all_kp_ids)))
        )
        id_to_title = {row.id: row.title for row in kp_result.all()}

    # Build response items
    items: list[ErrorBookItemResponse] = []
    for entry in entries:
        titles: list[str] = []
        if entry.knowledge_point_ids:
            for kid in entry.knowledge_point_ids:
                if isinstance(kid, int) and kid in id_to_title:
                    titles.append(id_to_title[kid])
                else:
                    titles.append(str(kid))

        items.append(
            ErrorBookItemResponse(
                id=entry.id,
                child_id=entry.child_id,
                problem_content=entry.problem_content,
                problem_image_url=entry.problem_image_url,
                subject=entry.subject,
                knowledge_point_ids=entry.knowledge_point_ids,
                child_attempt=entry.child_attempt,
                child_attempt_image_url=entry.child_attempt_image_url,
                stuck_points=entry.stuck_points,
                analysis=entry.analysis,
                correct_solution=entry.correct_solution,
                status=entry.status,
                entry_type=entry.entry_type,
                created_at=entry.created_at,
                resolved_at=entry.resolved_at,
                knowledge_point_titles=titles,
            )
        )

    return items


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_error_entry(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """删除错题记录。"""
    result = await db.execute(
        select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="错题不存在")
    await _verify_child_ownership(entry.child_id, user_id, db)
    await db.delete(entry)
    await db.commit()


class BatchDeleteRequest(BaseModel):
    entry_ids: list[int]


@router.post("/batch-delete")
async def batch_delete_error_entries(
    data: BatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """批量删除错题记录。"""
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


@router.post("/batch-status")
async def batch_update_status(
    data: BatchStatusUpdate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    批量更新错题状态。

    允许一次性将多条错题标记为 unresolved / resolved / mastered。
    """
    valid_statuses = {"unresolved", "resolved", "mastered"}
    if data.status not in valid_statuses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"无效的状态值，可选值: {', '.join(valid_statuses)}",
        )

    if not data.entry_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="entry_ids 不能为空",
        )

    updated = 0
    for entry_id in data.entry_ids:
        result = await db.execute(
            select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
        )
        entry = result.scalar_one_or_none()
        if entry is None:
            continue

        # Verify ownership
        await _verify_child_ownership(entry.child_id, user_id, db)

        entry.status = data.status
        if data.status in ("resolved", "mastered"):
            entry.resolved_at = datetime.now(timezone.utc)
        else:
            entry.resolved_at = None
        updated += 1

    await db.commit()

    return {"updated": updated}


@router.post("/export/pdf")
async def export_error_book_pdf(
    data: ExportRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    导出错题本为 PDF 文件。

    支持按学科、状态筛选，可选是否包含分析内容和图片。
    优先使用系统中文字体（Microsoft YaHei / SimSun / SimHei），
    若不可用则回退到内置 Helvetica（仅支持 Latin 字符）。
    图片会自动嵌入到 PDF 中（支持 JPG/PNG）。
    """
    from fpdf import FPDF
    import httpx
    from PIL import Image
    import tempfile

    child = await _verify_child_ownership(data.child_id, user_id, db)

    # --- Query entries ---
    stmt = select(ErrorBookEntry).where(ErrorBookEntry.child_id == data.child_id).where(
        (ErrorBookEntry.entry_type == "errorbook") |
        (ErrorBookEntry.entry_type == "both") |
        (ErrorBookEntry.entry_type.is_(None))
    )

    #优先使用 entry_ids 列表（如果提供）
    if data.entry_ids:
        stmt = stmt.where(ErrorBookEntry.id.in_(data.entry_ids))
    else:
        # 否则使用 subject/status 筛选
        if data.subject:
            stmt = stmt.where(ErrorBookEntry.subject == data.subject)
        if data.status:
            stmt = stmt.where(ErrorBookEntry.status == data.status)

    stmt = stmt.order_by(ErrorBookEntry.subject, desc(ErrorBookEntry.created_at))

    result = await db.execute(stmt)
    entries = result.scalars().all()

    if not entries:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="没有符合条件的错题记录",
        )

    # --- Resolve knowledge point titles ---
    all_kp_ids: set[int] = set()
    for entry in entries:
        if entry.knowledge_point_ids:
            for kid in entry.knowledge_point_ids:
                if isinstance(kid, int):
                    all_kp_ids.add(kid)

    id_to_title: dict[int, str] = {}
    if all_kp_ids:
        kp_result = await db.execute(
            select(KnowledgePoint.id, KnowledgePoint.title)
            .where(KnowledgePoint.id.in_(list(all_kp_ids)))
        )
        id_to_title = {row.id: row.title for row in kp_result.all()}

    # --- Build PDF ---
    class ErrorBookPDF(FPDF):
        def __init__(self, child_name: str, child_grade: int, use_chinese_font: bool):
            super().__init__()
            self.child_name = child_name
            self.child_grade = child_grade
            self.use_chinese_font = use_chinese_font

        def header(self):
            font_family = "Chinese" if self.use_chinese_font else "Helvetica"
            self.set_font(font_family, "B", 16)
            title = "知学错题本" if self.use_chinese_font else "ZhiXue Error Book"
            self.cell(0, 10, title, align="C", new_x="LMARGIN", new_y="NEXT")
            self.set_font(font_family, "", 10)
            if self.use_chinese_font:
                subtitle = f"学生: {self.child_name} | 年级: {self.child_grade}"
            else:
                subtitle = f"Student: {self.child_name} | Grade: {self.child_grade}"
            self.cell(0, 8, subtitle, align="C", new_x="LMARGIN", new_y="NEXT")
            self.ln(5)

        def footer(self):
            self.set_y(-15)
            font_family = "Chinese" if self.use_chinese_font else "Helvetica"
            self.set_font(font_family, "I", 8)
            self.cell(0, 10, f"Page {self.page_no()}/{{nb}}", align="C")

    def add_image_to_pdf(pdf_obj: FPDF, image_url: str, max_width: float = 180):
        """
        下载图片并添加到 PDF 中。
        支持本地文件路径和 HTTP URL。
        自动调整图片大小以适应页面宽度。
        """
        try:
            # 判断是本地文件还是 URL
            if image_url.startswith("http://") or image_url.startswith("https://"):
                # 下载远程图片
                with httpx.Client(verify=False, timeout=10.0) as client:
                    response = client.get(image_url)
                    response.raise_for_status()
                    img_data = io.BytesIO(response.content)
            else:
                # 本地文件路径（去掉可能的 /uploads 前缀，使用实际路径）
                local_path = image_url
                if local_path.startswith("/uploads/"):
                    local_path = "uploads/" + local_path[9:]
                elif local_path.startswith("uploads/"):
                    pass  # 已经是正确格式

                if not os.path.isfile(local_path):
                    print(f"[PDF Export] Image file not found: {local_path}")
                    return

                with open(local_path, "rb") as f:
                    img_data = io.BytesIO(f.read())

            # 使用 PIL 打开图片以获取尺寸
            img = Image.open(img_data)
            img_width, img_height = img.size

            # 计算缩放比例以适应 PDF 页面宽度
            scale = min(max_width / img_width, 1.0)  # 不放大，只缩小
            pdf_img_width = img_width * scale
            pdf_img_height = img_height * scale

            # 检查是否需要分页
            current_y = pdf_obj.get_y()
            if current_y + pdf_img_height > pdf_obj.h - pdf_obj.b_margin:
                pdf_obj.add_page()

            # 保存图片到临时文件（FPDF 需要文件路径）
            with tempfile.NamedTemporaryFile(delete=False, suffix=".png") as tmp:
                img.save(tmp.name, format="PNG")
                tmp_path = tmp.name

            # 添加图片到 PDF
            pdf_obj.image(tmp_path, x=10, y=pdf_obj.get_y(), w=pdf_img_width)
            pdf_obj.ln(pdf_img_height + 3)

            # 删除临时文件
            try:
                os.unlink(tmp_path)
            except:
                pass

        except Exception as e:
            print(f"[PDF Export] Failed to add image {image_url}: {e}")
            # 继续处理，不中断 PDF 生成


        # --- Detect Chinese font availability ---
        font_paths = [
            "C:/Windows/Fonts/msyh.ttc",  # Microsoft YaHei
            "C:/Windows/Fonts/simsun.ttc",  # SimSun
            "C:/Windows/Fonts/simhei.ttf",  # SimHei
        ]
        chinese_font_path: str | None = None
        for fp in font_paths:
            if os.path.isfile(fp):
                chinese_font_path = fp
                break
        use_chinese = chinese_font_path is not None

        pdf = ErrorBookPDF(
            child_name=child.name,
            child_grade=child.grade,
            use_chinese_font=use_chinese,
        )

        if chinese_font_path:
            pdf.add_font("Chinese", "", chinese_font_path)
            pdf.add_font("Chinese", "B", chinese_font_path)
            pdf.add_font("Chinese", "I", chinese_font_path)

        pdf.alias_nb_pages()
        pdf.set_auto_page_break(auto=True, margin=20)
        pdf.add_page()

        font_family = "Chinese" if use_chinese else "Helvetica"

        # Status labels
        status_labels = {
            "unresolved": "未解决" if use_chinese else "Unresolved",
            "resolved": "已解决" if use_chinese else "Resolved",
            "mastered": "已掌握" if use_chinese else "Mastered",
        }

        for idx, entry in enumerate(entries, start=1):
            # Section header
            subject_display = SUBJECTS_MAP.get(entry.subject or "", entry.subject or "N/A")
            if not use_chinese:
                subject_display = entry.subject or "N/A"

            pdf.set_font(font_family, "B", 13)
            header_text = f"#{idx}  [{subject_display}]"
            status_text = status_labels.get(entry.status, entry.status)
            header_text += f"  ({status_text})"
            pdf.cell(0, 10, header_text, new_x="LMARGIN", new_y="NEXT")

            # Knowledge points
            if entry.knowledge_point_ids:
                titles = []
                for kid in entry.knowledge_point_ids:
                    if isinstance(kid, int) and kid in id_to_title:
                        titles.append(id_to_title[kid])
                    else:
                        titles.append(str(kid))
            if titles:
                pdf.set_font(font_family, "I", 9)
                kp_label = "知识点: " if use_chinese else "Knowledge Points: "
                pdf.cell(0, 7, kp_label + ", ".join(titles), new_x="LMARGIN", new_y="NEXT")

            # Problem content
            if entry.problem_content:
                pdf.set_font(font_family, "B", 11)
                problem_label = "题目:" if use_chinese else "Problem:"
                pdf.cell(0, 8, problem_label, new_x="LMARGIN", new_y="NEXT")
                pdf.set_font(font_family, "", 10)
                pdf.multi_cell(0, 6, entry.problem_content)
                pdf.ln(2)

            # Problem image
            if entry.problem_image_url:
                add_image_to_pdf(pdf, entry.problem_image_url)

            # Child attempt
            if entry.child_attempt:
                pdf.set_font(font_family, "B", 11)
                attempt_label = "学生解答:" if use_chinese else "Student Attempt:"
                pdf.cell(0, 8, attempt_label, new_x="LMARGIN", new_y="NEXT")
                pdf.set_font(font_family, "", 10)
                pdf.multi_cell(0, 6, entry.child_attempt)
                pdf.ln(2)

            # Child attempt image
            if entry.child_attempt_image_url:
                add_image_to_pdf(pdf, entry.child_attempt_image_url)

            # Analysis (optional)
            if data.include_analysis and entry.analysis:
                analysis_text = entry.analysis
                # Strip hints if not requested
                if not data.include_hints and "--- 提示" in analysis_text:
                    analysis_text = analysis_text.split("--- 提示")[0].strip()
                if analysis_text:
                    pdf.set_font(font_family, "B", 11)
                    analysis_label = "分析:" if use_chinese else "Analysis:"
                    pdf.cell(0, 8, analysis_label, new_x="LMARGIN", new_y="NEXT")
                    pdf.set_font(font_family, "", 10)
                    pdf.multi_cell(0, 6, analysis_text)
                    pdf.ln(2)

            # Correct solution
            if entry.correct_solution:
                pdf.set_font(font_family, "B", 11)
                solution_label = "正确解答:" if use_chinese else "Correct Solution:"
                pdf.cell(0, 8, solution_label, new_x="LMARGIN", new_y="NEXT")
                pdf.set_font(font_family, "", 10)
                pdf.multi_cell(0, 6, entry.correct_solution)
                pdf.ln(2)

            # Separator line
            pdf.set_draw_color(200, 200, 200)
            pdf.line(10, pdf.get_y(), 200, pdf.get_y())
            pdf.ln(6)

    # --- Output PDF ---
    pdf_bytes = pdf.output()
    buffer = io.BytesIO(pdf_bytes)
    buffer.seek(0)

    filename = f"errorbook_{child.id}"
    if data.subject:
        filename += f"_{data.subject}"
    filename += ".pdf"

    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/knowledge-summary", response_model=List[KnowledgeSummaryItem])
async def get_knowledge_summary(
    child_id: int = Query(..., description="子女ID"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    汇总错题本中的薄弱知识点。

    统计未解决错题中各知识点出现的频率，按出错次数降序排列。
    """
    await _verify_child_ownership(child_id, user_id, db)

    # Get all unresolved entries with knowledge_point_ids
    stmt = select(
        ErrorBookEntry.knowledge_point_ids,
    ).where(
        ErrorBookEntry.child_id == child_id,
        ErrorBookEntry.status == "unresolved",
        ErrorBookEntry.knowledge_point_ids.is_not(None),
    ).where(
        (ErrorBookEntry.entry_type == "errorbook") |
        (ErrorBookEntry.entry_type == "both") |
        (ErrorBookEntry.entry_type.is_(None))
    )

    result = await db.execute(stmt)
    rows = result.all()

    # Count frequency of each knowledge point ID
    kp_counter: dict[int, int] = {}
    for (kp_ids,) in rows:
        if not kp_ids or not isinstance(kp_ids, list):
            continue
        for kid in kp_ids:
            if isinstance(kid, int):
                kp_counter[kid] = kp_counter.get(kid, 0) + 1

    if not kp_counter:
        return []

    # Resolve knowledge point details
    kp_result = await db.execute(
        select(KnowledgePoint.id, KnowledgePoint.title, KnowledgePoint.subject)
        .where(KnowledgePoint.id.in_(list(kp_counter.keys())))
    )
    kp_rows = kp_result.all()
    kp_info: dict[int, dict] = {
        row.id: {"title": row.title, "subject": row.subject}
        for row in kp_rows
    }

    # Build sorted result
    summary = []
    for kp_id, count in kp_counter.items():
        info = kp_info.get(kp_id)
        if info:
            summary.append(
                KnowledgeSummaryItem(
                    knowledge_point_id=kp_id,
                    title=info["title"],
                    error_count=count,
                    subject=info["subject"],
                )
            )

    # Sort by error_count descending
    summary.sort(key=lambda x: x.error_count, reverse=True)

    return summary


@router.get("/{entry_id}", response_model=ErrorBookItemResponse)
async def get_error_entry(
    entry_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取单条错题详情"""
    result = await db.execute(
        select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="错题不存在")

    await _verify_child_ownership(entry.child_id, user_id, db)

    titles = await _resolve_knowledge_point_titles(entry.knowledge_point_ids, db)
    return ErrorBookItemResponse(
        id=entry.id,
        child_id=entry.child_id,
        problem_content=entry.problem_content,
        problem_image_url=entry.problem_image_url,
        subject=entry.subject,
        knowledge_point_ids=entry.knowledge_point_ids,
        child_attempt=entry.child_attempt,
        child_attempt_image_url=entry.child_attempt_image_url,
        stuck_points=entry.stuck_points,
        analysis=entry.analysis,
        correct_solution=entry.correct_solution,
        status=entry.status,
        entry_type=entry.entry_type,
        created_at=entry.created_at,
        resolved_at=entry.resolved_at,
        knowledge_point_titles=titles,
    )
