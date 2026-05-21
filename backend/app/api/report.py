"""
学习报告 API 路由（Phase 8）

提供学习报告生成、掌握度趋势、学科详情等接口。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional
from pydantic import BaseModel

from app.core.database import get_db
from app.core.security import get_current_user_id
from app.models.models import ChildProfile
from app.services import report_service

router = APIRouter()

# —— Subject Display Names ——

SUBJECT_NAMES = {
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


# —— Pydantic Schemas ——


class ActivitySummary(BaseModel):
    learning_records_count: int = 0
    tutor_sessions_count: int = 0
    tutor_messages_count: int = 0
    homework_count: int = 0
    practice_attempted: int = 0
    practice_correct: int = 0


class SubjectMastery(BaseModel):
    subject: str
    subject_name: str  # Chinese label
    count: int
    avg_mastery: float
    mastered: int
    struggling: int


class MasterySnapshot(BaseModel):
    total_knowledge_points: int = 0
    avg_mastery: float = 0
    mastered_count: int = 0
    struggling_count: int = 0
    by_subject: list[SubjectMastery] = []


class WeakPoint(BaseModel):
    knowledge_point_id: int
    title: str
    subject: str
    error_count: int


class ErrorAnalysis(BaseModel):
    new_errors: int = 0
    resolved_in_period: int = 0
    current_unresolved: int = 0
    weak_knowledge_points: list[WeakPoint] = []


class DailyActivity(BaseModel):
    date: str  # YYYY-MM-DD
    learning_records: int = 0
    homework: int = 0
    practice: int = 0
    tutor_messages: int = 0


class LearningReport(BaseModel):
    child_id: int
    child_name: str
    grade: int
    period: str
    period_start: str  # ISO date
    period_end: str    # ISO date
    activity: ActivitySummary
    mastery: MasterySnapshot
    errors: ErrorAnalysis
    daily_trend: list[DailyActivity]
    ai_assessment: Optional[str] = None


class MasteryTrendItem(BaseModel):
    week_start: str
    avg_mastery: float
    points_count: int


class MasteryPointDetail(BaseModel):
    title: str
    mastery_level: int
    difficulty: int


class SubjectDetailResponse(BaseModel):
    subject: str
    subject_name: str
    mastery_points: list[MasteryPointDetail] = []
    error_count: int = 0
    practice_count: int = 0
    practice_accuracy: float = 0.0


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


# —— Endpoints ——


@router.get("/", response_model=LearningReport)
async def get_learning_report(
    child_id: int = Query(..., description="子女ID"),
    period: str = Query("week", description="报告周期：week / month"),
    model_id: Optional[str] = Query(None, description="AI评语使用的模型ID"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    生成综合学习报告。

    包含活动概览、知识掌握度、错题分析、每日趋势及可选的AI评语。
    """
    if period not in ("week", "month"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="period 参数仅支持 'week' 或 'month'",
        )

    await _verify_child_ownership(child_id, user_id, db)

    report_data = await report_service.generate_learning_report(
        child_id=child_id,
        period=period,
        db=db,
        model_full_id=model_id,
    )

    return LearningReport(**report_data)


@router.get("/trend", response_model=list[MasteryTrendItem])
async def get_mastery_trend(
    child_id: int = Query(..., description="子女ID"),
    subject: Optional[str] = Query(None, description="学科筛选"),
    days: int = Query(30, ge=7, le=365, description="查询天数"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取知识掌握度趋势数据。

    按周分组返回平均掌握度，供前端绘制趋势图。
    """
    await _verify_child_ownership(child_id, user_id, db)

    trend_data = await report_service.get_mastery_trend(
        child_id=child_id,
        db=db,
        subject=subject,
        days=days,
    )

    return [MasteryTrendItem(**item) for item in trend_data]


@router.get("/subject-detail", response_model=SubjectDetailResponse)
async def get_subject_detail(
    child_id: int = Query(..., description="子女ID"),
    subject: str = Query(..., description="学科：math/chinese/english/..."),
    period: str = Query("week", description="报告周期：week / month"),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """
    获取特定学科的详细学习报告。

    包含知识点掌握明细、错题数、练习数及正确率。
    """
    if period not in ("week", "month"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="period 参数仅支持 'week' 或 'month'",
        )

    if subject not in SUBJECT_NAMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"不支持的学科: {subject}，可选值: {', '.join(SUBJECT_NAMES.keys())}",
        )

    await _verify_child_ownership(child_id, user_id, db)

    detail_data = await report_service.get_subject_detail(
        child_id=child_id,
        subject=subject,
        period=period,
        db=db,
    )

    return SubjectDetailResponse(**detail_data)
