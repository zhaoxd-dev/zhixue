"""
练习题 API 路由（Phase 7)

根据错题本生成相似练习题，让孩子作答后由 AI 批改。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, desc, func as sa_func
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from pydantic import BaseModel, Field
from datetime import datetime

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import PracticeProblem, ErrorBookEntry, ChildProfile, KnowledgePoint
from app.services.practice_service import generate_practice_problems, grade_answer

router = APIRouter()


# —— Pydantic Schemas ——


class GenerateRequest(BaseModel):
    error_book_id: int
    count: int = Field(default=3, ge=1, le=10)
    difficulty: int = Field(default=3, ge=1, le=5)
    model_id: Optional[str] = None


class PracticeResponse(BaseModel):
    id: int
    error_book_id: int
    knowledge_point_ids: Optional[list] = None
    problem_content: str
    answer: Optional[str] = None
    difficulty: int = 1
    child_answer: Optional[str] = None
    is_correct: Optional[bool] = None
    attempted_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AnswerSubmit(BaseModel):
    child_answer: str
    model_id: Optional[str] = None


class GradeResult(BaseModel):
    practice_id: int
    is_correct: bool
    score: int
    feedback: str
    correct_steps: str


class PracticeStats(BaseModel):
    total_generated: int
    total_attempted: int
    total_correct: int
    accuracy_rate: float  # 0-1
    by_error_book: list[dict]  # [{"error_book_id, problem_summary, generated, attempted, correct}, ...]


# —— Helpers ——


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


async def _verify_error_entry_ownership(
    entry_id: int,
    user_id: int,
    db: AsyncSession,
) -> tuple[ErrorBookEntry, ChildProfile]:
    """验证错题归属权：error_book → child → user，返回 (entry, child)。"""
    result = await db.execute(
        select(ErrorBookEntry).where(ErrorBookEntry.id == entry_id)
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该错题",
        )

    child_result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == entry.child_id)
    )
    child = child_result.scalar_one_or_none()
    if child is None or child.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权访问该错题",
        )
    return entry, child


async def _verify_practice_ownership(
    practice_id: int,
    user_id: int,
    db: AsyncSession,
) -> tuple[PracticeProblem, ErrorBookEntry, ChildProfile]:
    """验证练习题归属权：practice → error_book → child → user。"""
    result = await db.execute(
        select(PracticeProblem).where(PracticeProblem.id == practice_id)
    )
    practice = result.scalar_one_or_none()
    if practice is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该练习题",
        )

    entry, child = await _verify_error_entry_ownership(practice.error_book_id, user_id, db)
    return practice, entry, child


async def _resolve_knowledge_point_titles(
    kp_ids: list | None,
    db: AsyncSession,
) -> list[str]:
    """将 knowledge_point_ids 列表解析为对应的知识点标题。"""
    if not kp_ids:
        return []
    int_ids = [kid for kid in kp_ids if isinstance(kid, int)]
    if not int_ids:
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


async def _match_knowledge_point_ids(
    kp_names: list[str] | None,
    db: AsyncSession,
) -> list[int]:
    """将 LLM 返回的知识点名称匹配回 KnowledgePoint ID（ILIKE 模糊匹配）。"""
    if not kp_names:
        return []
    matched_ids: list[int] = []
    for name in kp_names:
        result = await db.execute(
            select(KnowledgePoint.id)
            .where(KnowledgePoint.title.ilike(f"%{name}%"))
            .limit(1)
        )
        row = result.scalar_one_or_none()
        if row is not None:
            matched_ids.append(row)
    return matched_ids


# —— Endpoints ——


@router.post("/generate", response_model=list[PracticeResponse], status_code=status.HTTP_201_CREATED)
async def generate_problems(
    data: GenerateRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    根据错题本条目生成相似练习题。

    调用 AI 生成指定数量和难度的练习题，并持久化到数据库。
    """
    # Verify ownership
    entry, child = await _verify_error_entry_ownership(data.error_book_id, user_id, db)

    # Resolve knowledge point IDs to titles
    kp_titles = await _resolve_knowledge_point_titles(entry.knowledge_point_ids, db)

    # Call AI to generate problems
    generated = await generate_practice_problems(
        original_problem=entry.problem_content or "",
        knowledge_points=kp_titles,
        child_grade=child.grade,
        count=data.count,
        difficulty=data.difficulty,
        model_full_id=data.model_id,
    )

    # Persist each generated problem
    practice_records: list[PracticeProblem] = []
    for item in generated:
        # Match LLM-returned knowledge points names back to IDs
        gen_kp_names = item.get("knowledge_points", [])
        matched_ids = await _match_knowledge_point_ids(gen_kp_names, db)
        # Fall back to the original entry's knowledge_point_ids if no matches
        final_kp_ids = matched_ids if matched_ids else (entry.knowledge_point_ids or [])

        record = PracticeProblem(
            error_book_id=data.error_book_id,
            knowledge_point_ids=final_kp_ids,
            problem_content=item.get("problem_content", ""),
            answer=item.get("answer"),
            difficulty=item.get("difficulty", data.difficulty),
        )
        db.add(record)
        practice_records.append(record)

    await db.commit()

    # Refresh to get auto-generated IDs
    for record in practice_records:
        await db.refresh(record)

    return practice_records


@router.get("/", response_model=list[PracticeResponse])
async def list_practice_problems(
    child_id: int = Query(..., description="子女ID"),
    error_book_id: Optional[int] = Query(None, description="按错题筛选"),
    attempted: Optional[bool] = Query(None, description="是否已作答：true/false"),
    limit: int = Query(20, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取子女的练习题列表。

    支持按错题、是否已作答筛选，分页返回。
    """
    await _verify_child_ownership(child_id, user_id, db)

    # Join PracticeProblem with ErrorBookEntry to filter by child_id
    stmt = (
        select(PracticeProblem)
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(ErrorBookEntry.child_id == child_id)
    )

    if error_book_id is not None:
        stmt = stmt.where(PracticeProblem.error_book_id == error_book_id)

    if attempted is True:
        stmt = stmt.where(PracticeProblem.child_answer.is_not(None))
    elif attempted is False:
        stmt = stmt.where(PracticeProblem.child_answer.is_(None))

    stmt = stmt.order_by(desc(PracticeProblem.id)).offset(offset).limit(limit)

    result = await db.execute(stmt)
    records = result.scalars().all()
    return records


@router.get("/stats", response_model=PracticeStats)
async def get_practice_stats(
    child_id: int = Query(..., description="子女ID"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取子女的练习统计数据。

    包含总生成数、已作答数、正确数、正确率，以及按错题分组的明细。
    """
    await _verify_child_ownership(child_id, user_id, db)

    # Overall counts
    overall_stmt = (
        select(
            sa_func.count(PracticeProblem.id).label("total_generated"),
            sa_func.count(PracticeProblem.child_answer).label("total_attempted"),
            sa_func.count(
                sa_func.nullif(PracticeProblem.is_correct, False)
            ).label("total_correct"),
        )
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(ErrorBookEntry.child_id == child_id)
    )

    result = await db.execute(overall_stmt)
    row = result.one()
    total_generated = row.total_generated or 0
    total_attempted = row.total_attempted or 0
    total_correct = row.total_correct or 0
    accuracy_rate = total_correct / total_attempted if total_attempted > 0 else 0.0

    # Per-error-book breakdown
    group_stmt = (
        select(
            PracticeProblem.error_book_id,
            ErrorBookEntry.problem_content,
            sa_func.count(PracticeProblem.id).label("generated"),
            sa_func.count(PracticeProblem.child_answer).label("attempted"),
            sa_func.count(
                sa_func.nullif(PracticeProblem.is_correct, False)
            ).label("correct"),
        )
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(ErrorBookEntry.child_id == child_id)
        .group_by(PracticeProblem.error_book_id, ErrorBookEntry.problem_content)
    )

    group_result = await db.execute(group_stmt)
    by_error_book = []
    for grow in group_result.all():
        # Truncate problem content as a summary
        summary = (grow.problem_content or "")[:80]
        if grow.problem_content and len(grow.problem_content) > 80:
            summary += "..."
        by_error_book.append({
            "error_book_id": grow.error_book_id,
            "problem_summary": summary,
            "generated": grow.generated or 0,
            "attempted": grow.attempted or 0,
            "correct": grow.correct or 0,
        })

    return PracticeStats(
        total_generated=total_generated,
        total_attempted=total_attempted,
        total_correct=total_correct,
        accuracy_rate=round(accuracy_rate, 4),
        by_error_book=by_error_book,
    )


@router.get("/{practice_id}", response_model=PracticeResponse)
async def get_practice_problem(
    practice_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取单个练习题详情。
    """
    practice, _entry, _child = await _verify_practice_ownership(practice_id, user_id, db)
    return practice


@router.post("/{practice_id}/answer", response_model=GradeResult)
async def submit_answer(
    practice_id: int,
    data: AnswerSubmit,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    提交练习题答案并获取 AI 批改结果。

    AI 会判断答案是否正确，给出分数、点评和正确解题步骤。
    """
    practice, _entry, child = await _verify_practice_ownership(practice_id, user_id, db)

    # Call AI grading
    grade_result = await grade_answer(
        problem_content=practice.problem_content,
        correct_answer=practice.answer or "",
        child_answer=data.child_answer,
        child_grade=child.grade,
        model_full_id=data.model_id,
    )

    # Update the practice record
    practice.child_answer = data.child_answer
    practice.is_correct = grade_result.get("is_correct", False)
    practice.attempted_at = datetime.now()

    await db.commit()
    await db.refresh(practice)

    return GradeResult(
        practice_id=practice.id,
        is_correct=grade_result.get("is_correct", False),
        score=grade_result.get("score", 0),
        feedback=grade_result.get("feedback", ""),
        correct_steps=grade_result.get("correct_steps", ""),
    )


@router.delete("/{practice_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_practice_problem(
    practice_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    删除单个练习题。
    """
    practice, _entry, _child = await _verify_practice_ownership(practice_id, user_id, db)
    await db.delete(practice)
    await db.commit()
