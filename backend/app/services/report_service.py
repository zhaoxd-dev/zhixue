"""
学习报告服务 (Phase 8)

聚合各模块数据生成综合学习报告:
- 活动概览 (学习记录、辅导会话、错题、练习)
- 知识掌握度快照 (按学科分组)
- 错题本分析 (新增、已解决、薄弱知识点)
- 每日活动趋势 (供前端绘制图表)
- AI 综合评语 (可选, 需 LLM 可用)
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, func as sa_func, case, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import (
    ChildProfile,
    KnowledgeMastery,
    KnowledgePoint,
    LearningRecord,
    ChatSession,
    ChatMessage,
    ErrorBookEntry,
    PracticeProblem,
)
from app.services.llm_provider import call_llm_text, get_available_models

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


# —— Helpers ——


def _period_range(period: str) -> tuple[datetime, datetime]:
    """根据周期类型计算起止时间。"""
    now = datetime.now(timezone.utc)
    if period == "week":
        start = now - timedelta(days=7)
    else:  # month
        start = now - timedelta(days=30)
    return start, now


def _date_key(dt: datetime | None) -> str:
    """提取日期字符串 YYYY-MM-DD，用于 Python 端分组。"""
    if dt is None:
        return ""
    return dt.strftime("%Y-%m-%d")


# —— Core Report Generator ——


async def generate_learning_report(
    child_id: int,
    period: str,
    db: AsyncSession,
    model_full_id: str | None = None,
) -> dict:
    """
    生成综合学习报告。

    Parameters
    ----------
    child_id : int
        子女 ID
    period : str
        "week" 或 "month"
    db : AsyncSession
        数据库会话
    model_full_id : str | None
        可选 LLM 模型 ID，用于 AI 评语

    Returns
    -------
    dict
        包含 activity, mastery, errors, daily_trend, ai_assessment 等字段
    """
    start, end = _period_range(period)

    # 获取子女信息
    child_result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = child_result.scalar_one_or_none()
    child_name = child.name if child else "未知"
    child_grade = child.grade if child else 0

    # 并行获取各项数据
    activity = await _aggregate_activity(child_id, start, end, db)
    mastery = await _aggregate_mastery(child_id, db)
    errors = await _aggregate_errors(child_id, start, end, db)
    daily_trend = await _aggregate_daily_trend(child_id, start, end, period, db)
    ai_assessment = await _generate_ai_assessment(
        child_name=child_name,
        child_grade=child_grade,
        period=period,
        activity=activity,
        mastery=mastery,
        errors=errors,
        model_full_id=model_full_id,
    )

    return {
        "child_id": child_id,
        "child_name": child_name,
        "grade": child_grade,
        "period": period,
        "period_start": start.strftime("%Y-%m-%d"),
        "period_end": end.strftime("%Y-%m-%d"),
        "activity": activity,
        "mastery": mastery,
        "errors": errors,
        "daily_trend": daily_trend,
        "ai_assessment": ai_assessment,
    }


# —— 1. Activity Summary ——


async def _aggregate_activity(
    child_id: int,
    start: datetime,
    end: datetime,
    db: AsyncSession,
) -> dict:
    """统计周期内的各项活动数量。"""

    # 学习记录数
    lr_result = await db.execute(
        select(sa_func.count(LearningRecord.id)).where(
            LearningRecord.child_id == child_id,
            LearningRecord.created_at >= start,
            LearningRecord.created_at <= end,
        )
    )
    learning_records_count = lr_result.scalar() or 0

    # 辅导会话数
    ts_result = await db.execute(
        select(sa_func.count(ChatSession.id)).where(
            ChatSession.child_id == child_id,
            ChatSession.created_at >= start,
            ChatSession.created_at <= end,
        )
    )
    tutor_sessions_count = ts_result.scalar() or 0

    # 辅导消息数 (用户发送的)
    tm_result = await db.execute(
        select(sa_func.count(ChatMessage.id))
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .where(
            ChatSession.child_id == child_id,
            ChatMessage.role == "user",
            ChatMessage.created_at >= start,
            ChatMessage.created_at <= end,
        )
    )
    tutor_messages_count = tm_result.scalar() or 0

    # 错题数
    hw_result = await db.execute(
        select(sa_func.count(ErrorBookEntry.id)).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.created_at >= start,
            ErrorBookEntry.created_at <= end,
        )
    )
    homework_count = hw_result.scalar() or 0

    # 练习题 (已作答)
    practice_stmt = (
        select(
            sa_func.count(PracticeProblem.id).label("attempted"),
            sa_func.count(
                case((PracticeProblem.is_correct == True, PracticeProblem.id))
            ).label("correct"),  # noqa: E712
        )
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(
            ErrorBookEntry.child_id == child_id,
            PracticeProblem.attempted_at.is_not(None),
            PracticeProblem.attempted_at >= start,
            PracticeProblem.attempted_at <= end,
        )
    )
    practice_result = await db.execute(practice_stmt)
    practice_row = practice_result.one()

    return {
        "learning_records_count": learning_records_count,
        "tutor_sessions_count": tutor_sessions_count,
        "tutor_messages_count": tutor_messages_count,
        "homework_count": homework_count,
        "practice_attempted": practice_row.attempted or 0,
        "practice_correct": practice_row.correct or 0,
    }


# —— 2. Knowledge Mastery Snapshot ——


async def _aggregate_mastery(child_id: int, db: AsyncSession) -> dict:
    """生成知识掌握度快照。"""
    # 总体统计
    overall_stmt = select(
        sa_func.count(KnowledgeMastery.id).label("total"),
        sa_func.avg(KnowledgeMastery.mastery_level).label("avg_mastery"),
        sa_func.count(
            case((KnowledgeMastery.mastery_level >= 80, KnowledgeMastery.id))
        ).label("mastered"),
        sa_func.count(
            case((KnowledgeMastery.mastery_level < 40, KnowledgeMastery.id))
        ).label("struggling"),
    ).where(KnowledgeMastery.child_id == child_id)

    result = await db.execute(overall_stmt)
    row = result.one()

    total = row.total or 0
    avg_mastery = round(float(row.avg_mastery or 0), 1)
    mastered_count = row.mastered or 0
    struggling_count = row.struggling or 0

    # 按学科分组
    subject_stmt = (
        select(
            KnowledgePoint.subject,
            sa_func.count(KnowledgeMastery.id).label("count"),
            sa_func.avg(KnowledgeMastery.mastery_level).label("avg_mastery"),
            sa_func.count(
                case((KnowledgeMastery.mastery_level >= 80, KnowledgeMastery.id))
            ).label("mastered"),
            sa_func.count(
                case((KnowledgeMastery.mastery_level < 40, KnowledgeMastery.id))
            ).label("struggling"),
        )
        .join(KnowledgePoint, KnowledgeMastery.knowledge_point_id == KnowledgePoint.id)
        .where(KnowledgeMastery.child_id == child_id)
        .group_by(KnowledgePoint.subject)
    )

    subj_result = await db.execute(subject_stmt)
    by_subject = []
    for srow in subj_result.all():
        by_subject.append({
            "subject": srow.subject,
            "subject_name": SUBJECT_NAMES.get(srow.subject, srow.subject),
            "count": srow.count or 0,
            "avg_mastery": round(float(srow.avg_mastery or 0), 1),
            "mastered": srow.mastered or 0,
            "struggling": srow.struggling or 0,
        })

    return {
        "total_knowledge_points": total,
        "avg_mastery": avg_mastery,
        "mastered_count": mastered_count,
        "struggling_count": struggling_count,
        "by_subject": by_subject,
    }


# —— 3. Error Book Analysis ——


async def _aggregate_errors(
    child_id: int,
    start: datetime,
    end: datetime,
    db: AsyncSession,
) -> dict:
    """统计错题本数据。"""

    # 周期内新增错题
    new_result = await db.execute(
        select(sa_func.count(ErrorBookEntry.id)).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.created_at >= start,
            ErrorBookEntry.created_at <= end,
        )
    )
    new_errors = new_result.scalar() or 0

    # 周期内已解决
    resolved_result = await db.execute(
        select(sa_func.count(ErrorBookEntry.id)).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.resolved_at >= start,
            ErrorBookEntry.resolved_at <= end,
        )
    )
    resolved_in_period = resolved_result.scalar() or 0

    # 当前未解决总数
    unresolved_result = await db.execute(
        select(sa_func.count(ErrorBookEntry.id)).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.status == "unresolved",
        )
    )
    current_unresolved = unresolved_result.scalar() or 0

    # 薄弱知识点 Top 5 (全时段, 按出错频率)
    weak_kps = await _get_weak_knowledge_points(child_id, db, limit=5)

    return {
        "new_errors": new_errors,
        "resolved_in_period": resolved_in_period,
        "current_unresolved": current_unresolved,
        "weak_knowledge_points": weak_kps,
    }


async def _get_weak_knowledge_points(
    child_id: int,
    db: AsyncSession,
    limit: int = 5,
) -> list[dict]:
    """获取出错频率最高的知识点。"""

    # 获取该子女所有错题的 knowledge_point_ids
    stmt = select(ErrorBookEntry.knowledge_point_ids).where(
        ErrorBookEntry.child_id == child_id,
        ErrorBookEntry.knowledge_point_ids.is_not(None),
    )
    result = await db.execute(stmt)
    rows = result.all()

    # 统计知识点出现频率
    kp_counter: dict[int, int] = {}
    for (kp_ids,) in rows:
        if not kp_ids or not isinstance(kp_ids, list):
            continue
        for kid in kp_ids:
            if isinstance(kid, int):
                kp_counter[kid] = kp_counter.get(kid, 0) + 1

    if not kp_counter:
        return []

    # 取 Top N
    top_ids = sorted(kp_counter, key=kp_counter.get, reverse=True)[:limit]

    # 解析知识点信息
    kp_result = await db.execute(
        select(KnowledgePoint.id, KnowledgePoint.title, KnowledgePoint.subject)
        .where(KnowledgePoint.id.in_(top_ids))
    )
    kp_info = {row.id: {"title": row.title, "subject": row.subject} for row in kp_result.all()}

    weak_points = []
    for kp_id in top_ids:
        info = kp_info.get(kp_id)
        if info:
            weak_points.append({
                "knowledge_point_id": kp_id,
                "title": info["title"],
                "subject": info["subject"] or "",
                "error_count": kp_counter[kp_id],
            })

    return weak_points


# —— 4. Daily Activity Trend ——


async def _aggregate_daily_trend(
    child_id: int,
    start: datetime,
    end: datetime,
    period: str,
    db: AsyncSession,
) -> list[dict]:
    """
    生成每日活动趋势数据。

    在 Python 端按日期分组以避免 SQL 方言差异 (兼容 PostgreSQL 和 SQLite)。
    """
    days = 7 if period == "week" else 30
    now = datetime.now(timezone.utc)

    # 初始化日期桶
    date_buckets: dict[str, dict] = {}
    for i in range(days):
        d = (now - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        date_buckets[d] = {
            "date": d,
            "learning_records": 0,
            "homework": 0,
            "practice": 0,
            "tutor_messages": 0,
        }

    # 学习记录
    lr_result = await db.execute(
        select(LearningRecord.created_at).where(
            LearningRecord.child_id == child_id,
            LearningRecord.created_at >= start,
            LearningRecord.created_at <= end,
        )
    )
    for (created_at,) in lr_result.all():
        key = _date_key(created_at)
        if key in date_buckets:
            date_buckets[key]["learning_records"] += 1

    # 错题
    hw_result = await db.execute(
        select(ErrorBookEntry.created_at).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.created_at >= start,
            ErrorBookEntry.created_at <= end,
        )
    )
    for (created_at,) in hw_result.all():
        key = _date_key(created_at)
        if key in date_buckets:
            date_buckets[key]["homework"] += 1

    # 练习题
    pp_result = await db.execute(
        select(PracticeProblem.attempted_at)
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(
            ErrorBookEntry.child_id == child_id,
            PracticeProblem.attempted_at.is_not(None),
            PracticeProblem.attempted_at >= start,
            PracticeProblem.attempted_at <= end,
        )
    )
    for (attempted_at,) in pp_result.all():
        key = _date_key(attempted_at)
        if key in date_buckets:
            date_buckets[key]["practice"] += 1

    # 辅导消息
    tm_result = await db.execute(
        select(ChatMessage.created_at)
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .where(
            ChatSession.child_id == child_id,
            ChatMessage.role == "user",
            ChatMessage.created_at >= start,
            ChatMessage.created_at <= end,
        )
    )
    for (created_at,) in tm_result.all():
        key = _date_key(created_at)
        if key in date_buckets:
            date_buckets[key]["tutor_messages"] += 1

    # 按日期排序返回
    return list(date_buckets.values())


# —— 5. AI Assessment ——


async def _generate_ai_assessment(
    child_name: str,
    child_grade: int,
    period: str,
    activity: dict,
    mastery: dict,
    errors: dict,
    model_full_id: str | None = None,
) -> str | None:
    """
    调用 LLM 生成 AI 综合评语。

    如果没有可用模型则返回 None。
    """
    # 检查是否有可用模型
    available = get_available_models()
    if not available:
        return None

    period_label = "周" if period == "week" else "月"

    # 构建数据摘要
    data_summary = (
        f"活动概览: 学习记录{activity['learning_records_count']}条, "
        f"辅导会话{activity['tutor_sessions_count']}次, "
        f"辅导消息{activity['tutor_messages_count']}条, "
        f"错题{activity['homework_count']}道, "
        f"练习{activity['practice_attempted']}道 (正确{activity['practice_correct']}道)。\n"
        f"知识掌握: 共{mastery['total_knowledge_points']}个知识点, "
        f"平均掌握度{mastery['avg_mastery']}%, "
        f"已掌握{mastery['mastered_count']}个, "
        f"薄弱{mastery['struggling_count']}个。\n"
        f"错题情况: 新增{errors['new_errors']}道, "
        f"已解决{errors['resolved_in_period']}道, "
        f"当前未解决{errors['current_unresolved']}道。"
    )

    if errors["weak_knowledge_points"]:
        weak_names = "、".join(
            wp["title"] for wp in errors["weak_knowledge_points"][:3]
        )
        data_summary += f"\n薄弱知识点: {weak_names}。"

    system_prompt = (
        f"你是一个专业的K-12教育顾问。请根据以下学习数据，"
        f"为{child_grade}年级学生{child_name}写一份{period_label}学习报告评语（200字以内）。"
        f"评语应包含：整体表现评价、学习亮点、需要改进的方面、鼓励性建议。"
        f"语气亲切专业，适合家长阅读。"
    )

    try:
        assessment = await call_llm_text(
            system_prompt=system_prompt,
            user_content=data_summary,
            model_full_id=model_full_id,
        )
        return assessment
    except Exception:
        # LLM 调用失败不应影响报告生成
        return None


# —— Mastery Trend (for trend endpoint) ——


async def get_mastery_trend(
    child_id: int,
    db: AsyncSession,
    subject: str | None = None,
    days: int = 30,
) -> list[dict]:
    """
    获取知识掌握度随时间的变化趋势。

    按周分组，返回每周的平均掌握度和知识点数。
    在 Python 端按周分组以兼容不同数据库。
    """
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=days)

    stmt = (
        select(
            KnowledgeMastery.mastery_level,
            KnowledgeMastery.updated_at,
        )
        .join(KnowledgePoint, KnowledgeMastery.knowledge_point_id == KnowledgePoint.id)
        .where(
            KnowledgeMastery.child_id == child_id,
            KnowledgeMastery.updated_at >= start,
        )
    )

    if subject:
        stmt = stmt.where(KnowledgePoint.subject == subject)

    result = await db.execute(stmt)
    rows = result.all()

    # 按周分组
    week_data: dict[str, list[int]] = defaultdict(list)
    for mastery_level, updated_at in rows:
        if updated_at is None:
            continue
        # 周一作为周起始
        week_start = (updated_at - timedelta(days=updated_at.weekday())).strftime("%Y-%m-%d")
        week_data[week_start].append(mastery_level)

    # 构建结果
    trend = []
    for week_start in sorted(week_data.keys()):
        levels = week_data[week_start]
        trend.append({
            "week_start": week_start,
            "avg_mastery": round(sum(levels) / len(levels), 1) if levels else 0,
            "points_count": len(levels),
        })

    return trend


# —— Subject Detail (for subject-detail endpoint) ——


async def get_subject_detail(
    child_id: int,
    subject: str,
    period: str,
    db: AsyncSession,
) -> dict:
    """
    获取特定学科的详细报告。
    """
    start, end = _period_range(period)

    # 该学科的知识点掌握情况
    mastery_stmt = (
        select(
            KnowledgePoint.title,
            KnowledgeMastery.mastery_level,
            KnowledgePoint.difficulty,
        )
        .join(KnowledgePoint, KnowledgeMastery.knowledge_point_id == KnowledgePoint.id)
        .where(
            KnowledgeMastery.child_id == child_id,
            KnowledgePoint.subject == subject,
        )
        .order_by(KnowledgeMastery.mastery_level.asc())
    )
    mastery_result = await db.execute(mastery_stmt)
    mastery_points = [
        {
            "title": row.title,
            "mastery_level": row.mastery_level,
            "difficulty": row.difficulty,
        }
        for row in mastery_result.all()
    ]

    # 该学科周期内错题数
    error_result = await db.execute(
        select(sa_func.count(ErrorBookEntry.id)).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.subject == subject,
            ErrorBookEntry.created_at >= start,
            ErrorBookEntry.created_at <= end,
        )
    )
    error_count = error_result.scalar() or 0

    # 该学科周期内练习数和正确率
    # 需要通过 ErrorBookEntry.subject 关联
    practice_stmt = (
        select(
            sa_func.count(PracticeProblem.id).label("total"),
            sa_func.count(
                case((PracticeProblem.is_correct == True, PracticeProblem.id))
            ).label("correct"),
        )
        .join(ErrorBookEntry, PracticeProblem.error_book_id == ErrorBookEntry.id)
        .where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.subject == subject,
            PracticeProblem.attempted_at.is_not(None),
            PracticeProblem.attempted_at >= start,
            PracticeProblem.attempted_at <= end,
        )
    )
    practice_result = await db.execute(practice_stmt)
    practice_row = practice_result.one()
    practice_count = practice_row.total or 0
    practice_correct = practice_row.correct or 0
    practice_accuracy = round(practice_correct / practice_count, 4) if practice_count > 0 else 0.0

    return {
        "subject": subject,
        "subject_name": SUBJECT_NAMES.get(subject, subject),
        "mastery_points": mastery_points,
        "error_count": error_count,
        "practice_count": practice_count,
        "practice_accuracy": practice_accuracy,
    }
