from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.security import get_current_user_id, require_writable
from app.models.models import KnowledgePoint, KnowledgeRelation, KnowledgeMastery, ChildProfile, ErrorBookEntry
from app.schemas.schemas import (
    KnowledgePointCreate,
    KnowledgePointUpdate,
    KnowledgePointResponse,
    KnowledgePointDetail,
    KnowledgeRelationCreate,
    KnowledgeRelationUpdate,
    KnowledgeRelationResponse,
    GraphNode,
    GraphEdge,
    KnowledgeGraphResponse,
    MasteryUpdate,
    MasteryResponse,
    MasteryWithKnowledge,
)

router = APIRouter()


# ====================== Knowledge Points ======================


@router.get("/points", response_model=List[KnowledgePointResponse])
async def list_knowledge_points(
    subject: Optional[str] = Query(None, description="学科筛选"),
    grade: Optional[int] = Query(None, description="年级筛选"),
    chapter: Optional[str] = Query(None, description="章节筛选"),
    db: AsyncSession = Depends(get_db),
):
    """获取知识点列表, 支持按学科、年级、章节筛选"""
    stmt = select(KnowledgePoint)

    if subject:
        stmt = stmt.where(KnowledgePoint.subject == subject)
    if grade is not None:
        stmt = stmt.where(KnowledgePoint.grade == grade)
    if chapter:
        stmt = stmt.where(KnowledgePoint.chapter == chapter)

    result = await db.execute(stmt)
    return result.scalars().all()


@router.post("/points", response_model=KnowledgePointResponse, status_code=status.HTTP_201_CREATED)
async def create_knowledge_point(
    point_data: KnowledgePointCreate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """创建知识点"""
    # 如果指定了 parent_id, 验证其存在
    if point_data.parent_id:
        result = await db.execute(
            select(KnowledgePoint).where(KnowledgePoint.id == point_data.parent_id)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="父知识点不存在",
            )

    point = KnowledgePoint(**point_data.model_dump())
    db.add(point)
    await db.commit()
    await db.refresh(point)
    return point


class QuickCreateRequest(BaseModel):
    title: str
    subject: Optional[str] = None
    grade: Optional[int] = None
    chapter: Optional[str] = None


@router.post("/points/quick", response_model=KnowledgePointResponse, status_code=status.HTTP_201_CREATED)
async def quick_create_knowledge_point(
    data: QuickCreateRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """快速创建知识点 (仅需标题, 其余字段可省略)。供错题本等模块快速关联使用。"""
    point = KnowledgePoint(
        title=data.title,
        subject=data.subject or "other",
        grade=data.grade or 7,
        chapter=data.chapter,
        difficulty=1,
        source="manual",
        tags=[],
    )
    db.add(point)
    await db.commit()
    await db.refresh(point)
    return point


@router.get("/points/{point_id}", response_model=KnowledgePointDetail)
async def get_knowledge_point(
    point_id: int,
    db: AsyncSession = Depends(get_db),
):
    """获取知识点详情, 包含子知识点"""
    result = await db.execute(
        select(KnowledgePoint)
        .options(selectinload(KnowledgePoint.children_points))
        .where(KnowledgePoint.id == point_id)
    )
    point = result.scalar_one_or_none()

    if not point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="知识点不存在",
        )

    return point


@router.put("/points/{point_id}", response_model=KnowledgePointResponse)
async def update_knowledge_point(
    point_id: int,
    point_data: KnowledgePointUpdate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """更新知识点"""
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == point_id)
    )
    point = result.scalar_one_or_none()

    if not point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="知识点不存在",
        )

    update_fields = point_data.model_dump(exclude_unset=True)
    for field, value in update_fields.items():
        setattr(point, field, value)

    await db.commit()
    await db.refresh(point)
    return point


@router.delete("/points/{point_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_knowledge_point(
    point_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """删除知识点"""
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == point_id)
    )
    point = result.scalar_one_or_none()

    if not point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="知识点不存在",
        )

    # 先删除关联的 relations
    from sqlalchemy import delete as sql_delete
    await db.execute(
        sql_delete(KnowledgeRelation).where(
            or_(
                KnowledgeRelation.from_point_id == point_id,
                KnowledgeRelation.to_point_id == point_id,
            )
        )
    )

    await db.delete(point)
    await db.commit()


class ErrorBrief(BaseModel):
    id: int
    problem_content: Optional[str] = None
    subject: Optional[str] = None
    status: str = "unresolved"


@router.get("/points/{point_id}/errors", response_model=List[ErrorBrief])
async def get_knowledge_point_errors(
    point_id: int,
    child_id: int = Query(..., description="子女ID"),
    db: AsyncSession = Depends(get_db),
):
    """获取知识点关联的错题简要列表"""
    result = await db.execute(
        select(ErrorBookEntry).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.knowledge_point_ids.contains([point_id]),
        )
    )
    entries = result.scalars().all()
    return [
        ErrorBrief(
            id=e.id,
            problem_content=(e.problem_content[:80] + "...") if e.problem_content and len(e.problem_content) > 80 else e.problem_content,
            subject=e.subject,
            status=e.status,
        )
        for e in entries
    ]


class MergePointsRequest(BaseModel):
    source_id: int = Field(..., description="要合并的源知识点ID (将被删除)")
    target_id: int = Field(..., description="目标知识点ID (保留)")


@router.post("/points/merge", status_code=status.HTTP_200_OK)
async def merge_knowledge_points(
    data: MergePointsRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """
    合并两个知识点: 将 source 的所有关联转移到 target, 然后删除 source。

    转移内容包括:
    - 知识点关系 (relations)
    - 掌握度记录 (mastery)
    - 错题本关联 (error_book knowledge_point_ids)
    - 学习记录关联 (learning_records extracted_knowledge_ids)
    """
    if data.source_id == data.target_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="源知识点和目标知识点不能相同",
        )

    # 验证两个知识点都存在
    source_result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == data.source_id)
    )
    source = source_result.scalar_one_or_none()
    if not source:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"源知识点 {data.source_id} 不存在",
        )

    target_result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == data.target_id)
    )
    target = target_result.scalar_one_or_none()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"目标知识点 {data.target_id} 不存在",
        )

    # 1. 转移知识点关系 (relations)
    # 更新所有 from_point_id = source_id 的关系
    from_relations = await db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.from_point_id == data.source_id)
    )
    for rel in from_relations.scalars().all():
        # 检查是否已存在相同的关系
        existing = await db.execute(
            select(KnowledgeRelation).where(
                KnowledgeRelation.from_point_id == data.target_id,
                KnowledgeRelation.to_point_id == rel.to_point_id,
                KnowledgeRelation.relation_type == rel.relation_type,
            )
        )
        if not existing.scalar_one_or_none():
            rel.from_point_id = data.target_id
        else:
            await db.delete(rel)

    # 更新所有 to_point_id = source_id 的关系
    to_relations = await db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.to_point_id == data.source_id)
    )
    for rel in to_relations.scalars().all():
        existing = await db.execute(
            select(KnowledgeRelation).where(
                KnowledgeRelation.from_point_id == rel.from_point_id,
                KnowledgeRelation.to_point_id == data.target_id,
                KnowledgeRelation.relation_type == rel.relation_type,
            )
        )
        if not existing.scalar_one_or_none():
            rel.to_point_id = data.target_id
        else:
            await db.delete(rel)

    # 2. 转移掌握度记录 (mastery)
    mastery_records = await db.execute(
        select(KnowledgeMastery).where(KnowledgeMastery.knowledge_point_id == data.source_id)
    )
    for mastery in mastery_records.scalars().all():
        # 检查目标是否已有该孩子的掌握度记录
        existing = await db.execute(
            select(KnowledgeMastery).where(
                KnowledgeMastery.child_id == mastery.child_id,
                KnowledgeMastery.knowledge_point_id == data.target_id,
            )
        )
        existing_mastery = existing.scalar_one_or_none()
        if existing_mastery:
            # 保留更高的掌握度
            if mastery.mastery_level > existing_mastery.mastery_level:
                existing_mastery.mastery_level = mastery.mastery_level
                existing_mastery.last_practice_at = mastery.last_practice_at
            await db.delete(mastery)
        else:
            mastery.knowledge_point_id = data.target_id

    # 3. 更新错题本中的 knowledge_point_ids (JSON 数组)
    from app.models.models import ErrorBookEntry
    error_entries = await db.execute(select(ErrorBookEntry))
    for entry in error_entries.scalars().all():
        if entry.knowledge_point_ids and data.source_id in entry.knowledge_point_ids:
            kp_ids = list(entry.knowledge_point_ids)
            kp_ids.remove(data.source_id)
            if data.target_id not in kp_ids:
                kp_ids.append(data.target_id)
            entry.knowledge_point_ids = kp_ids

    # 4. 更新学习记录中的 extracted_knowledge_ids (JSON 数组)
    from app.models.models import LearningRecord
    learning_records = await db.execute(select(LearningRecord))
    for record in learning_records.scalars().all():
        if record.extracted_knowledge_ids and data.source_id in record.extracted_knowledge_ids:
            kp_ids = list(record.extracted_knowledge_ids)
            kp_ids.remove(data.source_id)
            if data.target_id not in kp_ids:
                kp_ids.append(data.target_id)
            record.extracted_knowledge_ids = kp_ids

    # 5. 删除源知识点
    await db.delete(source)
    await db.commit()

    return {
        "message": f"已将知识点「{source.title}」合并到「{target.title}」",
        "source_id": data.source_id,
        "target_id": data.target_id,
    }


class MovePointRequest(BaseModel):
    point_id: int = Field(..., description="要移动的知识点ID")
    new_parent_id: Optional[int] = Field(None, description="新的父知识点ID (None表示移到顶层)")


@router.post("/points/move", status_code=status.HTTP_200_OK)
async def move_knowledge_point(
    data: MovePointRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """
    移动知识点到另一个父知识点下, 或移到顶层 (独立出来)。

    - 如果 new_parent_id 为 None, 则将知识点移到顶层 (parent_id = None)
    - 如果 new_parent_id 有值, 则将知识点移到该父知识点下
    - 不允许将知识点移到自己或自己的子孙节点下 (避免循环)
    """
    # 验证要移动的知识点存在
    point_result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == data.point_id)
    )
    point = point_result.scalar_one_or_none()
    if not point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"知识点 {data.point_id} 不存在",
        )

    # 如果指定了新父节点, 验证其存在
    if data.new_parent_id is not None:
        # 不能移到自己下面
        if data.new_parent_id == data.point_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="不能将知识点移到自己下面",
            )

        parent_result = await db.execute(
            select(KnowledgePoint).where(KnowledgePoint.id == data.new_parent_id)
        )
        parent = parent_result.scalar_one_or_none()
        if not parent:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"父知识点 {data.new_parent_id} 不存在",
            )

        # 检查是否会形成循环 (新父节点是否是当前节点的子孙)
        async def is_descendant(ancestor_id: int, descendant_id: int) -> bool:
            """检查 descendant_id 是否是 ancestor_id 的子孙"""
            children_result = await db.execute(
                select(KnowledgePoint).where(KnowledgePoint.parent_id == ancestor_id)
            )
            children = children_result.scalars().all()
            for child in children:
                if child.id == descendant_id:
                    return True
                if await is_descendant(child.id, descendant_id):
                    return True
            return False

        if await is_descendant(data.point_id, data.new_parent_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="不能将知识点移到自己的子孙节点下 (会形成循环)",
            )

    # 执行移动
    old_parent_id = point.parent_id
    point.parent_id = data.new_parent_id
    await db.commit()
    await db.refresh(point)

    # 构造返回消息
    if data.new_parent_id is None:
        message_text = f"已将知识点「{point.title}」独立为顶层知识点"
    else:
        parent_result = await db.execute(
            select(KnowledgePoint).where(KnowledgePoint.id == data.new_parent_id)
        )
        parent = parent_result.scalar_one()
        message_text = f"已将知识点「{point.title}」移动到「{parent.title}」下"

    return {
        "message": message_text,
        "point_id": data.point_id,
        "old_parent_id": old_parent_id,
        "new_parent_id": data.new_parent_id,
    }


# ====================== Knowledge Relations ======================


@router.post("/relations", response_model=KnowledgeRelationResponse, status_code=status.HTTP_201_CREATED)
async def create_relation(
    relation_data: KnowledgeRelationCreate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """创建知识点之间的关联"""
    # 验证两个知识点是否存在
    for pid in [relation_data.from_point_id, relation_data.to_point_id]:
        result = await db.execute(
            select(KnowledgePoint).where(KnowledgePoint.id == pid)
        )
        if not result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"知识点 {pid} 不存在",
            )

    # 检查是否已存在相同关联
    result = await db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.from_point_id == relation_data.from_point_id,
            KnowledgeRelation.to_point_id == relation_data.to_point_id,
        )
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="该关联已存在",
        )

    relation = KnowledgeRelation(**relation_data.model_dump())
    db.add(relation)
    await db.commit()
    await db.refresh(relation)
    return relation


@router.get("/relations", response_model=List[KnowledgeRelationResponse])
async def list_relations(
    point_id: Optional[int] = Query(None, description="按知识点ID筛选关联"),
    db: AsyncSession = Depends(get_db),
):
    """获取知识点关联列表"""
    stmt = select(KnowledgeRelation)

    if point_id is not None:
        stmt = stmt.where(
            or_(
                KnowledgeRelation.from_point_id == point_id,
                KnowledgeRelation.to_point_id == point_id,
            )
        )

    result = await db.execute(stmt)
    return result.scalars().all()


@router.delete("/relations/{relation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_relation(
    relation_id: int,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """删除知识点关联"""
    result = await db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.id == relation_id)
    )
    relation = result.scalar_one_or_none()

    if not relation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="关联不存在",
        )

    await db.delete(relation)
    await db.commit()


@router.put("/relations/{relation_id}", response_model=KnowledgeRelationResponse)
async def update_relation(
    relation_id: int,
    relation_data: KnowledgeRelationUpdate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """更新知识点关联 (描述、链接等)"""
    result = await db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.id == relation_id)
    )
    relation = result.scalar_one_or_none()

    if not relation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="关联不存在",
        )

    update_fields = relation_data.model_dump(exclude_unset=True)
    for field, value in update_fields.items():
        setattr(relation, field, value)

    await db.commit()
    await db.refresh(relation)
    return relation


# ====================== Knowledge Graph ======================


@router.get("/graph/{child_id}", response_model=KnowledgeGraphResponse)
async def get_knowledge_graph(
    child_id: int,
    subject: Optional[str] = Query(None, description="学科筛选"),
    grade: Optional[int] = Query(None, description="年级筛选"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取子女的知识图谱 (节点含掌握度 + 边)"""
    # 验证子女归属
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

    # 查询知识点
    points_stmt = select(KnowledgePoint)
    if subject:
        points_stmt = points_stmt.where(KnowledgePoint.subject == subject)
    if grade is not None:
        points_stmt = points_stmt.where(KnowledgePoint.grade == grade)

    points_result = await db.execute(points_stmt)
    points = points_result.scalars().all()
    point_ids = [p.id for p in points]

    if not point_ids:
        return KnowledgeGraphResponse(nodes=[], edges=[])

    # 查询该子女对这些知识点的掌握度
    mastery_stmt = select(KnowledgeMastery).where(
        KnowledgeMastery.child_id == child_id,
        KnowledgeMastery.knowledge_point_id.in_(point_ids),
    )
    mastery_result = await db.execute(mastery_stmt)
    mastery_map = {
        m.knowledge_point_id: m.mastery_level
        for m in mastery_result.scalars().all()
    }

    # 计算每个知识点的子知识点数量
    children_count_map: dict[int, int] = {}
    for p in points:
        if p.parent_id and p.parent_id in {pp.id for pp in points}:
            children_count_map[p.parent_id] = children_count_map.get(p.parent_id, 0) + 1

    # 查询每个知识点关联的错题数量
    all_node_ids = set(point_ids)
    error_count_map: dict[int, int] = {}
    if all_node_ids:
        error_entries_result = await db.execute(
            select(ErrorBookEntry).where(
                ErrorBookEntry.child_id == child_id,
                ErrorBookEntry.knowledge_point_ids.is_not(None),
            )
        )
        for entry in error_entries_result.scalars().all():
            if entry.knowledge_point_ids:
                for kid in entry.knowledge_point_ids:
                    if isinstance(kid, int) and kid in all_node_ids:
                        error_count_map[kid] = error_count_map.get(kid, 0) + 1

    # 构建节点
    nodes = [
        GraphNode(
            id=str(p.id),
            label=p.title,
            subject=p.subject,
            grade=p.grade,
            difficulty=p.difficulty,
            mastery_level=mastery_map.get(p.id, 0),
            chapter=p.chapter,
            parent_id=p.parent_id,
            children_count=children_count_map.get(p.id, 0),
            error_count=error_count_map.get(p.id, 0),
            content=p.content,
        )
        for p in points
    ]

    # 查询关联边: 包括跨年级、跨学科的连接
    # 只要边的任意一端在当前筛选范围内, 就包含这条边
    edges_stmt = select(KnowledgeRelation).where(
        or_(
            KnowledgeRelation.from_point_id.in_(point_ids),
            KnowledgeRelation.to_point_id.in_(point_ids),
        )
    )
    edges_result = await db.execute(edges_stmt)
    relations = edges_result.scalars().all()

    # 收集所有边涉及到的外部节点 (不在当前筛选范围内的节点)
    external_point_ids = set()
    for r in relations:
        if r.from_point_id not in point_ids:
            external_point_ids.add(r.from_point_id)
        if r.to_point_id not in point_ids:
            external_point_ids.add(r.to_point_id)

    # 查询外部节点的详细信息
    if external_point_ids:
        external_points_stmt = select(KnowledgePoint).where(
            KnowledgePoint.id.in_(external_point_ids)
        )
        external_points_result = await db.execute(external_points_stmt)
        external_points = external_points_result.scalars().all()

        # 查询外部节点的掌握度
        external_mastery_stmt = select(KnowledgeMastery).where(
            KnowledgeMastery.child_id == child_id,
            KnowledgeMastery.knowledge_point_id.in_(external_point_ids),
        )
        external_mastery_result = await db.execute(external_mastery_stmt)
        for m in external_mastery_result.scalars().all():
            mastery_map[m.knowledge_point_id] = m.mastery_level

        # 计算外部节点的子节点数量 (只计算在外部节点集合内的子节点)
        for p in external_points:
            if p.parent_id and p.parent_id in external_point_ids:
                children_count_map[p.parent_id] = children_count_map.get(p.parent_id, 0) + 1

        # 将外部节点添加到节点列表
        for p in external_points:
            nodes.append(
                GraphNode(
                    id=str(p.id),
                    label=p.title,
                    subject=p.subject,
                    grade=p.grade,
                    difficulty=p.difficulty,
                    mastery_level=mastery_map.get(p.id, 0),
                    chapter=p.chapter,
                    parent_id=p.parent_id,
                    children_count=children_count_map.get(p.id, 0),
                    error_count=error_count_map.get(p.id, 0),
                    content=p.content,
                )
            )

    # 构建边列表
    edges = [
        GraphEdge(
            id=str(r.id),
            source=str(r.from_point_id),
            target=str(r.to_point_id),
            relation_type=r.relation_type,
            weight=r.weight,
            description=r.description,
            linked_error_book_ids=r.linked_error_book_ids,
            external_links=r.external_links,
        )
        for r in relations
    ]

    return KnowledgeGraphResponse(nodes=nodes, edges=edges)


# ====================== Knowledge Mastery ======================


@router.put("/mastery", response_model=MasteryResponse)
async def update_mastery(
    mastery_data: MasteryUpdate,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """更新子女对知识点的掌握度"""
    # 验证子女归属
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == mastery_data.child_id)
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
            detail="无权操作该子女档案",
        )

    # 验证知识点存在
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == mastery_data.knowledge_point_id)
    )
    if not result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="知识点不存在",
        )

    # 查找或创建掌握度记录
    result = await db.execute(
        select(KnowledgeMastery).where(
            KnowledgeMastery.child_id == mastery_data.child_id,
            KnowledgeMastery.knowledge_point_id == mastery_data.knowledge_point_id,
        )
    )
    mastery = result.scalar_one_or_none()

    if mastery:
        mastery.mastery_level = mastery_data.mastery_level
    else:
        mastery = KnowledgeMastery(
            child_id=mastery_data.child_id,
            knowledge_point_id=mastery_data.knowledge_point_id,
            mastery_level=mastery_data.mastery_level,
        )
        db.add(mastery)

    await db.commit()
    await db.refresh(mastery)
    return mastery


@router.get("/mastery/{child_id}", response_model=List[MasteryWithKnowledge])
async def list_mastery(
    child_id: int,
    subject: Optional[str] = Query(None, description="按学科筛选"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取子女的所有掌握度记录"""
    # 验证子女归属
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

    stmt = (
        select(KnowledgeMastery)
        .options(selectinload(KnowledgeMastery.knowledge_point))
        .where(KnowledgeMastery.child_id == child_id)
    )

    if subject:
        stmt = stmt.join(KnowledgePoint).where(KnowledgePoint.subject == subject)

    result = await db.execute(stmt)
    return result.scalars().all()


# ====================== Image Recognition ======================


class RecognizeImageRequest(BaseModel):
    image_url: str = Field(..., description="图片URL (本地上传路径或外部URL)")
    subject: Optional[str] = Field(None, description="科目提示, 帮助AI更精确识别")
    model_id: Optional[str] = Field(None, description="指定AI模型ID")


class RecognizedPoint(BaseModel):
    title: str
    matched_point_id: Optional[int] = None
    confidence: float = 0.0
    is_new: bool = False


class RecognizeImageResponse(BaseModel):
    recognized: List[RecognizedPoint]
    raw_text: Optional[str] = None


@router.post("/recognize-image", response_model=RecognizeImageResponse)
async def recognize_image_knowledge(
    data: RecognizeImageRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """通过图片识别知识点, 匹配已有知识点或发现新知识点"""
    import json as json_mod
    import os
    import base64

    from app.services.llm_provider import call_llm_multimodal

    # 解析图片URL为base64 (本地文件) 或保持原URL
    image_urls = [data.image_url]
    resolved_urls = []
    for url in image_urls:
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
                resolved_urls.append(f"data:image/{mime};base64,{b64}")
            else:
                resolved_urls.append(url)
        else:
            resolved_urls.append(url)

    subject_hint = f" (科目: {data.subject})" if data.subject else ""
    prompt = f"""请仔细分析这张图片{subject_hint}, 识别其中涉及的所有知识点。

请以JSON数组格式返回, 每个元素包含:
- "title": 知识点名称 (简洁准确)
- "confidence": 置信度 (0-1)

只返回JSON数组, 不要其他文字。示例:
[{{"title": "二次方程求解", "confidence": 0.9}}, {{"title": "因式分解", "confidence": 0.7}}]"""

    try:
        ai_response = await call_llm_multimodal(
            system_prompt="你是一个K-12教育知识点识别专家。请从图片中识别涉及的知识点。",
            text_content=prompt,
            image_urls=resolved_urls,
            model_full_id=data.model_id,
        )
    except Exception:
        return RecognizeImageResponse(recognized=[], raw_text="AI服务暂不可用")

    # 解析AI返回的JSON
    raw_text = ai_response or ""
    recognized_names: list[dict] = []
    try:
        # 尝试提取JSON数组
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

    # 查询数据库中已有的知识点进行匹配
    existing_stmt = select(KnowledgePoint.id, KnowledgePoint.title, KnowledgePoint.subject)
    if data.subject:
        existing_stmt = existing_stmt.where(KnowledgePoint.subject == data.subject)
    existing_result = await db.execute(existing_stmt)
    existing_points = existing_result.all()

    # 简单模糊匹配
    recognized: list[RecognizedPoint] = []
    for item in recognized_names:
        title = item.get("title", "")
        confidence = item.get("confidence", 0.5)
        if not title:
            continue

        # 尝试精确匹配或包含匹配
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

    return RecognizeImageResponse(recognized=recognized, raw_text=raw_text)


# ====================== XMind Export ======================


SUBJECTS_MAP = {
    "math": "数学", "chinese": "语文", "english": "英语",
    "physics": "物理", "chemistry": "化学", "biology": "生物",
    "history": "历史", "geography": "地理", "politics": "政治",
}


@router.get("/export/xmind/{child_id}")
async def export_xmind(
    child_id: int,
    subject: Optional[str] = Query(None, description="学科筛选"),
    grade: Optional[int] = Query(None, description="年级筛选"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """导出知识图谱为XMind思维导图格式"""
    import json as json_mod
    import zipfile
    import io

    # 验证子女归属
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = result.scalar_one_or_none()
    if not child:
        raise HTTPException(status_code=404, detail="子女档案不存在")
    if child.user_id != user_id:
        raise HTTPException(status_code=403, detail="无权访问该子女档案")

    # 查询符合筛选条件的核心知识点
    core_points_stmt = select(KnowledgePoint)
    if subject:
        core_points_stmt = core_points_stmt.where(KnowledgePoint.subject == subject)
    if grade:
        core_points_stmt = core_points_stmt.where(KnowledgePoint.grade == grade)
    core_points_result = await db.execute(core_points_stmt)
    core_points = core_points_result.scalars().all()

    if not core_points:
        raise HTTPException(status_code=404, detail="没有知识点数据可导出")

    core_point_ids = [p.id for p in core_points]

    # 查询与核心知识点有关联的所有关系
    relations_stmt = select(KnowledgeRelation).where(
        or_(
            KnowledgeRelation.from_point_id.in_(core_point_ids),
            KnowledgeRelation.to_point_id.in_(core_point_ids),
        )
    )
    relations_result = await db.execute(relations_stmt)
    relations = relations_result.scalars().all()

    # 收集所有需要包含的知识点ID (核心知识点 + 关联的知识点)
    all_point_ids = set(core_point_ids)
    for r in relations:
        all_point_ids.add(r.from_point_id)
        all_point_ids.add(r.to_point_id)

    # 查询所有需要包含的知识点
    all_points_stmt = select(KnowledgePoint).where(KnowledgePoint.id.in_(list(all_point_ids)))
    all_points_result = await db.execute(all_points_stmt)
    points = all_points_result.scalars().all()
    point_ids = [p.id for p in points]

    # 查询掌握度
    mastery_stmt = select(KnowledgeMastery).where(
        KnowledgeMastery.child_id == child_id,
        KnowledgeMastery.knowledge_point_id.in_(point_ids),
    )
    mastery_result = await db.execute(mastery_stmt)
    mastery_map = {m.knowledge_point_id: m.mastery_level for m in mastery_result.scalars().all()}

    # 查询每个知识点关联的错题数量
    from app.models.models import ErrorBookEntry
    error_count_map = {}
    for point_id in point_ids:
        error_stmt = select(ErrorBookEntry).where(
            ErrorBookEntry.child_id == child_id,
            ErrorBookEntry.knowledge_point_ids.contains([point_id])
        )
        error_result = await db.execute(error_stmt)
        error_count = len(error_result.scalars().all())
        if error_count > 0:
            error_count_map[point_id] = error_count

    # 构建ID->知识点映射
    point_map = {p.id: p for p in points}

    # 标记核心知识点 (用于后续区分)
    core_point_ids_set = set(core_point_ids)

    # 按章节分组 (星系) - 只包含核心知识点
    chapter_groups: dict[str, list] = {}
    for p in points:
        if p.parent_id is not None:
            continue  # 子知识点跟随父节点

        # 只处理核心知识点
        if p.id in core_point_ids_set:
            chapter = p.chapter or "其他"
            if chapter not in chapter_groups:
                chapter_groups[chapter] = []
            chapter_groups[chapter].append(p)

    # 构建关联映射: 核心知识点 -> 与其直接关联的非核心知识点
    # 这些非核心知识点将作为子节点添加到核心知识点下
    related_children_map: dict[int, list] = {}  # point_id -> list of related points

    for r in relations:
        # 如果 from 是核心知识点, to 不是核心知识点, 则 to 作为 from 的关联子节点
        if r.from_point_id in core_point_ids_set and r.to_point_id not in core_point_ids_set:
            if r.from_point_id not in related_children_map:
                related_children_map[r.from_point_id] = []
            if r.to_point_id in point_map:
                related_children_map[r.from_point_id].append(point_map[r.to_point_id])

        # 如果 to 是核心知识点, from 不是核心知识点, 则 from 作为 to 的关联子节点
        if r.to_point_id in core_point_ids_set and r.from_point_id not in core_point_ids_set:
            if r.to_point_id not in related_children_map:
                related_children_map[r.to_point_id] = []
            if r.from_point_id in point_map:
                related_children_map[r.to_point_id].append(point_map[r.from_point_id])

    # 构建关联描述映射 (from_point_id -> list of descriptions)
    relation_notes: dict[int, list[str]] = {}
    relation_type_labels = {"prerequisite": "前置", "extension": "扩展", "parallel": "平行"}
    for r in relations:
        to_name = point_map[r.to_point_id].title if r.to_point_id in point_map else str(r.to_point_id)
        rel_label = relation_type_labels.get(r.relation_type, r.relation_type)

        note_parts = [f"→ {to_name} ({rel_label})"]
        if r.description:
            note_parts.append(f" 描述: {r.description}")
        if r.linked_error_book_ids:
            note_parts.append(f" 关联错题: #{', '.join(str(eid) for eid in r.linked_error_book_ids)}")
        if r.external_links:
            for link in r.external_links or []:
                link_title = link.get("title", link.get("url", ""))
                note_parts.append(f" 链接: {link_title}")

        note_text = "\n".join(note_parts)
        if r.from_point_id not in relation_notes:
            relation_notes[r.from_point_id] = []
        relation_notes[r.from_point_id].append(note_text)

    def build_xmind_topic(point, children_points, related_points=None):
        """构建单个知识点的XMind topic

        Args:
            point: 当前知识点
            children_points: 原有的子知识点 (parent_id 关系)
            related_points: 通过关联关系连接的知识点 (跨年级/跨章节)
        """
        mastery = mastery_map.get(point.id, 0)
        error_count = error_count_map.get(point.id, 0)
        is_related = point.id not in core_point_ids_set  # 是否为关联知识点

        # 构建标题: 知识点名称 + 年级/科目标记 (如果是关联知识点) + 掌握度 + 错题标记
        title_parts = [point.title]

        # 如果是关联知识点, 添加年级/科目标记
        if is_related:
            grade_labels = {
                1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
                7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
            }
            if point.grade and point.grade != grade:
                grade_label = grade_labels.get(point.grade, f"{point.grade}年级")
                title_parts.append(f"({grade_label})")
            if point.subject and point.subject != subject:
                subject_label = SUBJECTS_MAP.get(point.subject, point.subject)
                title_parts.append(f"({subject_label})")

        mastery_label = f" [{mastery}%]" if mastery > 0 else ""
        error_label = f" ⚠️{error_count}题" if error_count > 0 else ""

        topic = {
            "id": f"kp_{point.id}",
            "title": "".join(title_parts) + mastery_label + error_label,
            "children": {"attached": []},
        }

        # 添加备注 (知识点内容 + 错题信息 + 关联信息)
        notes_parts = []

        # 如果是关联知识点, 在备注开头说明
        if is_related:
            info_parts = []
            if point.grade:
                grade_labels = {
                    1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
                    7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
                }
                grade_label = grade_labels.get(point.grade, f"{point.grade}年级")
                info_parts.append(f"年级: {grade_label}")
            if point.subject:
                subject_label = SUBJECTS_MAP.get(point.subject, point.subject)
                info_parts.append(f"科目: {subject_label}")
            if point.chapter:
                info_parts.append(f"章节: {point.chapter}")
            if info_parts:
                notes_parts.append(f"ℹ️ 关联知识点信息:\n  + " + " | ".join(info_parts))

        if point.content:
            notes_parts.append(f"\n📖 知识点内容:\n{point.content}")

        if error_count > 0:
            notes_parts.append(f"\n⚠️ 错题关联: {error_count} 道错题")

        if point.id in relation_notes:
            notes_parts.append("\n🔗 知识点关联:")
            notes_parts.extend(relation_notes[point.id])

        if notes_parts:
            topic["note"] = "\n".join(notes_parts)

        # 添加原有的子知识点 (parent_id 关系)
        for cp in children_points:
            cp_mastery = mastery_map.get(cp.id, 0)
            cp_error_count = error_count_map.get(cp.id, 0)

            cp_mastery_label = f" [{cp_mastery}%]" if cp_mastery > 0 else ""
            cp_error_label = f" ⚠️{cp_error_count}题" if cp_error_count > 0 else ""

            child_topic = {
                "id": f"kp_{cp.id}",
                "title": f"{cp.title}{cp_mastery_label}{cp_error_label}",
            }

            cp_notes = []
            if cp.content:
                cp_notes.append(f"📖 知识点内容:\n{cp.content}")
            if cp_error_count > 0:
                cp_notes.append(f"\n⚠️ 错题关联: {cp_error_count} 道错题")
            if cp.id in relation_notes:
                cp_notes.append("\n🔗 知识点关联:")
                cp_notes.extend(relation_notes[cp.id])

            if cp_notes:
                child_topic["note"] = "\n".join(cp_notes)

            topic["children"]["attached"].append(child_topic)

        # 添加关联的知识点 (跨年级/跨章节) 作为子节点
        if related_points:
            for rp in related_points:
                rp_mastery = mastery_map.get(rp.id, 0)
                rp_error_count = error_count_map.get(rp.id, 0)

                # 构建标题, 添加年级/科目标记
                rp_title_parts = [rp.title]
                grade_labels = {
                    1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
                    7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
                }
                if rp.grade and rp.grade != grade:
                    grade_label = grade_labels.get(rp.grade, f"{rp.grade}年级")
                    rp_title_parts.append(f"({grade_label})")
                if rp.subject and rp.subject != subject:
                    subject_label = SUBJECTS_MAP.get(rp.subject, rp.subject)
                    rp_title_parts.append(f"({subject_label})")

                rp_mastery_label = f" [{rp_mastery}%]" if rp_mastery > 0 else ""
                rp_error_label = f" ⚠️{rp_error_count}题" if rp_error_count > 0 else ""

                related_topic = {
                    "id": f"kp_{rp.id}",
                    "title": "".join(rp_title_parts) + rp_mastery_label + rp_error_label,
                }

                # 添加备注
                rp_notes = []

                # 添加关联知识点信息
                info_parts = []
                if rp.grade:
                    grade_label = grade_labels.get(rp.grade, f"{rp.grade}年级")
                    info_parts.append(f"年级: {grade_label}")
                if rp.subject:
                    subject_label = SUBJECTS_MAP.get(rp.subject, rp.subject)
                    info_parts.append(f"科目: {subject_label}")
                if rp.chapter:
                    info_parts.append(f"章节: {rp.chapter}")
                if info_parts:
                    rp_notes.append(f"ℹ️ 关联知识点信息:\n  + " + " | ".join(info_parts))

                if rp.content:
                    rp_notes.append(f"\n📖 知识点内容:\n{rp.content}")

                if rp_error_count > 0:
                    rp_notes.append(f"\n⚠️ 错题关联: {rp_error_count} 道错题")

                if rp.id in relation_notes:
                    rp_notes.append("\n🔗 知识点关联:")
                    rp_notes.extend(relation_notes[rp.id])
        
                if rp_notes:
                    related_topic["note"] = "\n".join(rp_notes)
        
                topic["children"]["attached"].append(related_topic)

        return topic

    # 构建XMind JSON结构
    subject_name = SUBJECTS_MAP.get(subject, subject) if subject else "全部科目"
    grade_labels = {
        1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
        7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
    }
    grade_name = grade_labels.get(grade, f"{grade}年级") if grade else ""

    title_parts = [f"{child.name}的知识宇宙", subject_name]
    if grade_name:
        title_parts.append(grade_name)

    root_topic = {
        "id": "root",
        "title": " - ".join(title_parts),
        "children": {"attached": []},
    }

    for chapter_name, chapter_points in chapter_groups.items():
        chapter_topic = {
            "id": f"chapter_{hash(chapter_name) & 0xFFFFFF:06x}",
            "title": f"星系: {chapter_name}",
            "children": {"attached": []},
        }

        for p in chapter_points:
            children_pts = [cp for cp in points if cp.parent_id == p.id]
            # 获取与该知识点关联的非核心知识点
            related_pts = related_children_map.get(p.id, [])
            point_topic = build_xmind_topic(p, children_pts, related_pts)
            chapter_topic["children"]["attached"].append(point_topic)

        root_topic["children"]["attached"].append(chapter_topic)

    # 生成 XMind 8 兼容格式的 ZIP 文件
    xmind_content = [{
        "id": "sheet1",
        "title": "知识宇宙",
        "rootTopic": root_topic,
    }]

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("content.json", json_mod.dumps(xmind_content, ensure_ascii=False, indent=2))
        zf.writestr("metadata.json", json_mod.dumps({
            "creator": {"name": "ZhiXue", "version": "1.0.0"},
        }, ensure_ascii=False))
        zf.writestr("manifest.json", json_mod.dumps({
            "file-entries": {
                "content.json": {},
                "metadata.json": {},
            }
        }))

    buffer.seek(0)
    filename = f"knowledge_universe_{child.id}"
    if subject:
        filename += f"_{subject}"
    if grade:
        filename += f"_grade{grade}"
    filename += ".xmind"

    return StreamingResponse(
        buffer,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
