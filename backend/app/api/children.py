from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import ChildProfile
from app.schemas.schemas import ChildCreate, ChildUpdate, ChildResponse

router = APIRouter()


async def _get_child_or_404(
    child_id: int, user_id: int, db: AsyncSession
) -> ChildProfile:
    """获取子女档案，若不存在或不属于当前用户则抛出异常"""
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = result.scalar_one_or_none()

    if not child:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="子女档案不存在",
        )

    if child.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权访问该子女档案",
        )

    return child


@router.post("/", response_model=ChildResponse, status_code=status.HTTP_201_CREATED)
async def create_child(
    child_data: ChildCreate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """创建子女档案"""
    child = ChildProfile(
        user_id=user_id,
        name=child_data.name,
        grade=child_data.grade,
        subjects=child_data.subjects,
    )
    db.add(child)
    await db.commit()
    await db.refresh(child)
    return child


@router.get("/", response_model=List[ChildResponse])
async def list_children(
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的所有子女档案"""
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.user_id == user_id)
    )
    return result.scalars().all()


@router.get("/{child_id}", response_model=ChildResponse)
async def get_child(
    child_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取单个子女档案"""
    return await _get_child_or_404(child_id, user_id, db)


@router.put("/{child_id}", response_model=ChildResponse)
async def update_child(
    child_id: int,
    child_data: ChildUpdate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """更新子女档案"""
    child = await _get_child_or_404(child_id, user_id, db)

    update_fields = child_data.model_dump(exclude_unset=True)
    for field, value in update_fields.items():
        setattr(child, field, value)

    await db.commit()
    await db.refresh(child)
    return child


@router.delete("/{child_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_child(
    child_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """删除子女档案"""
    child = await _get_child_or_404(child_id, user_id, db)
    await db.delete(child)
    await db.commit()