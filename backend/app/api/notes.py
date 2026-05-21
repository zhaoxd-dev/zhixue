"""
心得体会 API 路由

提供学习心得的增删改查，支持按知识点或错题关联查询。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import StudyNote, ChildProfile, KnowledgePoint, ErrorBookEntry
from app.schemas.schemas import (
    StudyNoteCreate,
    StudyNoteUpdate,
    StudyNoteResponse,
    StudyNoteWithContext,
)

router = APIRouter()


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


# —— CRUD ——


@router.post("/", response_model=StudyNoteResponse, status_code=status.HTTP_201_CREATED)
async def create_note(
    data: StudyNoteCreate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """创建心得体会"""
    await _verify_child_ownership(data.child_id, user_id, db)

    # 验证关联的知识点存在
    if data.knowledge_point_id:
        result = await db.execute(
            select(KnowledgePoint).where(KnowledgePoint.id == data.knowledge_point_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="知识点不存在",
            )

    # 验证关联的错题存在
    if data.error_book_id:
        result = await db.execute(
            select(ErrorBookEntry).where(ErrorBookEntry.id == data.error_book_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="错题不存在",
            )

    note = StudyNote(**data.model_dump())
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return note


@router.get("/", response_model=List[StudyNoteWithContext])
async def list_notes(
    child_id: int = Query(..., description="子女ID"),
    knowledge_point_id: Optional[int] = Query(None, description="按知识点筛选"),
    error_book_id: Optional[int] = Query(None, description="按错题筛选"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取心得体会列表，支持按知识点或错题筛选"""
    await _verify_child_ownership(child_id, user_id, db)

    stmt = (
        select(
            StudyNote,
            KnowledgePoint.title.label("kp_title"),
        )
        .outerjoin(KnowledgePoint, StudyNote.knowledge_point_id == KnowledgePoint.id)
        .where(StudyNote.child_id == child_id)
    )

    if knowledge_point_id is not None:
        stmt = stmt.where(StudyNote.knowledge_point_id == knowledge_point_id)
    if error_book_id is not None:
        stmt = stmt.where(StudyNote.error_book_id == error_book_id)

    stmt = stmt.order_by(desc(StudyNote.updated_at)).offset(offset).limit(limit)
    result = await db.execute(stmt)
    rows = result.all()

    return [
        StudyNoteWithContext(
            **StudyNoteResponse.model_validate(note).model_dump(),
            knowledge_point_title=kp_title,
        )
        for note, kp_title in rows
    ]


@router.get("/{note_id}", response_model=StudyNoteWithContext)
async def get_note(
    note_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取单条心得体会"""
    stmt = (
        select(
            StudyNote,
            KnowledgePoint.title.label("kp_title"),
        )
        .outerjoin(KnowledgePoint, StudyNote.knowledge_point_id == KnowledgePoint.id)
        .where(StudyNote.id == note_id)
    )
    result = await db.execute(stmt)
    row = result.one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="心得不存在",
        )
    note, kp_title = row
    await _verify_child_ownership(note.child_id, user_id, db)
    return StudyNoteWithContext(
        **StudyNoteResponse.model_validate(note).model_dump(),
        knowledge_point_title=kp_title,
    )


@router.put("/{note_id}", response_model=StudyNoteResponse)
async def update_note(
    note_id: int,
    data: StudyNoteUpdate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """更新心得体会"""
    result = await db.execute(
        select(StudyNote).where(StudyNote.id == note_id)
    )
    note = result.scalar_one_or_none()
    if note is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="心得不存在",
        )
    await _verify_child_ownership(note.child_id, user_id, db)

    update_fields = data.model_dump(exclude_unset=True)
    for field, value in update_fields.items():
        setattr(note, field, value)
    await db.commit()
    await db.refresh(note)
    return note


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    note_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """删除心得体会"""
    result = await db.execute(
        select(StudyNote).where(StudyNote.id == note_id)
    )
    note = result.scalar_one_or_none()
    if note is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="心得不存在",
        )
    await _verify_child_ownership(note.child_id, user_id, db)
    await db.delete(note)
    await db.commit()
