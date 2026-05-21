from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import require_admin
from app.models.models import (
    User, ChildProfile, KnowledgePoint, ErrorBookEntry,
    ChatSession, PracticeProblem, SystemSettings,
)
from app.schemas.schemas import (
    AdminUserResponse, AdminUserDetail, RoleUpdate, ActiveUpdate,
    SystemStats, ChildResponse, SystemSettingsResponse, SystemSettingsUpdate,
)

router = APIRouter()


@router.get("/users", response_model=list[AdminUserResponse])
async def list_users(
    search: Optional[str] = Query(None, description="搜索用户名或邮箱"),
    role: Optional[str] = Query(None, description="按角色筛选"),
    is_active: Optional[bool] = Query(None, description="按启用状态筛选"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """获取用户列表（管理员）"""
    query = select(User)

    if search:
        query = query.where(
            or_(
                User.username.ilike(f"%{search}%"),
                User.email.ilike(f"%{search}%"),
            )
        )
    if role:
        query = query.where(User.role == role)
    if is_active is not None:
        query = query.where(User.is_active == is_active)

    query = query.order_by(User.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    users = result.scalars().all()

    # 批量查询每个用户的子女数量
    user_ids = [u.id for u in users]
    children_counts = {}
    if user_ids:
        count_query = (
            select(ChildProfile.user_id, func.count(ChildProfile.id))
            .where(ChildProfile.user_id.in_(user_ids))
            .group_by(ChildProfile.user_id)
        )
        count_result = await db.execute(count_query)
        children_counts = dict(count_result.all())

    return [
        AdminUserResponse(
            id=u.id,
            username=u.username,
            email=u.email,
            role=u.role,
            is_active=u.is_active,
            created_at=u.created_at,
            children_count=children_counts.get(u.id, 0),
        )
        for u in users
    ]


@router.get("/users/{user_id}", response_model=AdminUserDetail)
async def get_user_detail(
    user_id: int,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """获取用户详情（管理员）"""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")

    # 查子女列表
    children_result = await db.execute(
        select(ChildProfile).where(ChildProfile.user_id == user_id)
    )
    children = children_result.scalars().all()
    child_ids = [c.id for c in children]

    # 统计数据
    error_count = 0
    session_count = 0
    if child_ids:
        err_result = await db.execute(
            select(func.count(ErrorBookEntry.id)).where(ErrorBookEntry.child_id.in_(child_ids))
        )
        error_count = err_result.scalar() or 0

        sess_result = await db.execute(
            select(func.count(ChatSession.id)).where(ChatSession.child_id.in_(child_ids))
        )
        session_count = sess_result.scalar() or 0

    # 知识点总数（全局，不按用户）
    kp_result = await db.execute(select(func.count(KnowledgePoint.id)))
    knowledge_point_count = kp_result.scalar() or 0

    return AdminUserDetail(
        id=user_id,
        username=user.username,
        email=user.email,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        children_count=len(children),
        children=[
            ChildResponse(
                id=c.id, user_id=c.user_id, name=c.name, grade=c.grade,
                subjects=c.subjects, avatar_url=c.avatar_url,
                created_at=c.created_at, updated_at=c.updated_at,
            )
            for c in children
        ],
        error_count=error_count,
        session_count=session_count,
        knowledge_point_count=knowledge_point_count,
    )


@router.put("/users/{user_id}/role")
async def update_user_role(
    user_id: int,
    data: RoleUpdate,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """修改用户角色（管理员）"""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")

    # 不允许修改自己的角色
    if user_id == _admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能修改自己的角色")

    user.role = data.role
    await db.commit()
    return {"message": f"用户 {user.username} 角色已更新为 {data.role}"}


@router.put("/users/{user_id}/active")
async def update_user_active(
    user_id: int,
    data: ActiveUpdate,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """启用/禁用用户（管理员）"""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")

    # 不允许禁用自己
    if user_id == _admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能禁用自己的账号")

    user.is_active = data.is_active
    await db.commit()
    status_text = "启用" if data.is_active else "禁用"
    return {"message": f"用户 {user.username} 已{status_text}"}


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """删除用户（管理员，级联删除所有数据）"""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")

    # 不允许删除自己
    if user_id == _admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能删除自己的账号")

    await db.delete(user)
    await db.commit()


@router.get("/stats", response_model=SystemStats)
async def get_system_stats(
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """获取系统统计（管理员）"""
    total = (await db.execute(select(func.count(User.id)))).scalar() or 0
    active = (await db.execute(
        select(func.count(User.id)).where(User.is_active == True)  # noqa: E712
    )).scalar() or 0
    readonly = (await db.execute(
        select(func.count(User.id)).where(User.role == "readonly")
    )).scalar() or 0
    admins = (await db.execute(
        select(func.count(User.id)).where(User.role == "admin")
    )).scalar() or 0
    children = (await db.execute(select(func.count(ChildProfile.id)))).scalar() or 0
    kps = (await db.execute(select(func.count(KnowledgePoint.id)))).scalar() or 0
    errors = (await db.execute(select(func.count(ErrorBookEntry.id)))).scalar() or 0
    sessions = (await db.execute(select(func.count(ChatSession.id)))).scalar() or 0
    practices = (await db.execute(select(func.count(PracticeProblem.id)))).scalar() or 0

    return SystemStats(
        total_users=total,
        active_users=active,
        readonly_users=readonly,
        admin_users=admins,
        total_children=children,
        total_knowledge_points=kps,
        total_error_entries=errors,
        total_chat_sessions=sessions,
        total_practice_problems=practices,
    )


@router.get("/settings", response_model=SystemSettingsResponse)
async def get_system_settings(
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """获取系统设置（管理员）"""
    result = await db.execute(select(SystemSettings).where(SystemSettings.id == 1))
    settings = result.scalar_one_or_none()

    # 如果不存在，创建默认设置
    if not settings:
        settings = SystemSettings(id=1, registration_enabled=True)
        db.add(settings)
        await db.commit()
        await db.refresh(settings)

    return settings


@router.put("/settings", response_model=SystemSettingsResponse)
async def update_system_settings(
    data: SystemSettingsUpdate,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """更新系统设置（管理员）"""
    result = await db.execute(select(SystemSettings).where(SystemSettings.id == 1))
    settings = result.scalar_one_or_none()

    # 如果不存在，创建
    if not settings:
        settings = SystemSettings(id=1, registration_enabled=data.registration_enabled)
        db.add(settings)
    else:
        settings.registration_enabled = data.registration_enabled

    await db.commit()
    await db.refresh(settings)
    return settings
