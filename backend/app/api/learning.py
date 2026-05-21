from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from pydantic import BaseModel, Field
from datetime import datetime

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import LearningRecord, ChildProfile, KnowledgePoint
from app.services import ai_service

router = APIRouter()


# —— Pydantic Schemas ——


class LearningRecordCreate(BaseModel):
    child_id: int
    record_type: str = Field(..., pattern="^(note|photo|video|class_note)$")
    title: Optional[str] = None
    content: Optional[str] = None
    media_urls: list[str] = Field(default_factory=list)


class LearningRecordUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    media_urls: Optional[list[str]] = None
    extracted_knowledge_ids: Optional[list[int]] = None


class LearningRecordResponse(BaseModel):
    id: int
    child_id: int
    record_type: str
    title: Optional[str] = None
    content: Optional[str] = None
    media_urls: Optional[list] = None
    extracted_knowledge_ids: Optional[list[int]] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ExtractRequest(BaseModel):
    record_id: int


class ExtractedKnowledge(BaseModel):
    title: str
    matched_point_id: Optional[int] = None
    confidence: float = 0.0


class ExtractResponse(BaseModel):
    record_id: int
    extracted: list[ExtractedKnowledge]


# —— Helper ——


async def _verify_child_ownership(
    child_id: int,
    user_id: int,
    db: AsyncSession,
) -> ChildProfile:
    """Verify that the child belongs to the current user. Returns the ChildProfile or raises 403/404."""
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


@router.post("/", response_model=LearningRecordResponse, status_code=status.HTTP_201_CREATED)
async def create_learning_record(
    data: LearningRecordCreate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """创建学习记录"""
    await _verify_child_ownership(data.child_id, user_id, db)

    record = LearningRecord(
        child_id=data.child_id,
        record_type=data.record_type,
        title=data.title,
        content=data.content,
        media_urls=data.media_urls,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record


@router.get("/", response_model=list[LearningRecordResponse])
async def list_learning_records(
    child_id: int = Query(..., description="子女ID"),
    record_type: Optional[str] = Query(None, description="记录类型筛选"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """查询学习记录列表"""
    await _verify_child_ownership(child_id, user_id, db)

    stmt = (
        select(LearningRecord)
        .where(LearningRecord.child_id == child_id)
        .order_by(desc(LearningRecord.created_at))
    )

    if record_type is not None:
        stmt = stmt.where(LearningRecord.record_type == record_type)

    stmt = stmt.limit(limit).offset(offset)

    result = await db.execute(stmt)
    records = result.scalars().all()
    return records


@router.get("/{record_id}", response_model=LearningRecordResponse)
async def get_learning_record(
    record_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取单条学习记录"""
    result = await db.execute(
        select(LearningRecord).where(LearningRecord.id == record_id)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该学习记录",
        )

    await _verify_child_ownership(record.child_id, user_id, db)
    return record


@router.put("/{record_id}", response_model=LearningRecordResponse)
async def update_learning_record(
    record_id: int,
    data: LearningRecordUpdate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """更新学习记录（部分更新）"""
    result = await db.execute(
        select(LearningRecord).where(LearningRecord.id == record_id)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该学习记录",
        )

    await _verify_child_ownership(record.child_id, user_id, db)

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(record, field, value)

    await db.commit()
    await db.refresh(record)
    return record


@router.delete("/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_learning_record(
    record_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """删除学习记录"""
    result = await db.execute(
        select(LearningRecord).where(LearningRecord.id == record_id)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该学习记录",
        )

    await _verify_child_ownership(record.child_id, user_id, db)

    await db.delete(record)
    await db.commit()


@router.post("/extract-knowledge", response_model=ExtractResponse)
async def extract_knowledge(
    data: ExtractRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """从学习记录中提取知识点【AI分析】"""
    # 1. Load the learning record
    result = await db.execute(
        select(LearningRecord).where(LearningRecord.id == data.record_id)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该学习记录",
        )

    await _verify_child_ownership(record.child_id, user_id, db)

    # 2. Call AI service to extract knowledge points
    extracted_items = await ai_service.extract_knowledge_from_record(record)

    # 3. Fuzzy-match extracted titles against existing KnowledgePoint titles
    matched_ids: list[int] = []
    results_list: list[ExtractedKnowledge] = []

    for item in extracted_items:
        title = item.get("title", "")
        confidence = item.get("confidence", 0.0)

        # Fuzzy match using ILIKE with %
        stmt = select(KnowledgePoint).where(
            KnowledgePoint.title.ilike(f"%{title}%")
        )
        match_result = await db.execute(stmt)
        matched_point = match_result.scalar_one_or_none()

        matched_id = matched_point.id if matched_point else None
        if matched_id is not None:
            matched_ids.append(matched_id)

        results_list.append(
            ExtractedKnowledge(
                title=title,
                matched_point_id=matched_id,
                confidence=confidence,
            )
        )

    # 4. Update record's extracted_knowledge_ids with matched IDs
    if matched_ids:
        existing_ids = record.extracted_knowledge_ids or []
        merged_ids = list(set(existing_ids) | set(matched_ids))
        record.extracted_knowledge_ids = merged_ids
        await db.commit()
        await db.refresh(record)

    # 5. Return the results
    return ExtractResponse(
        record_id=record.id,
        extracted=results_list,
    )
