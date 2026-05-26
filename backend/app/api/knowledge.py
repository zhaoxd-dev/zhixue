from typing import List, Optional
import logging
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status, UploadFile, File, Form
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

logger = logging.getLogger(__name__)


def latex_to_unicode(text: str) -> str:
    """将 LaTeX 数学符号转换为 Unicode"""
    # 希腊字母
    greek = {
        'alpha': 'α', 'beta': 'β', 'gamma': 'γ', 'delta': 'δ', 'epsilon': 'ε',
        'zeta': 'ζ', 'eta': 'η', 'theta': 'θ', 'iota': 'ι', 'kappa': 'κ',
        'lambda': 'λ', 'mu': 'μ', 'nu': 'ν', 'xi': 'ξ', 'omicron': 'ο',
        'pi': 'π', 'rho': 'ρ', 'sigma': 'σ', 'tau': 'τ', 'upsilon': 'υ',
        'phi': 'φ', 'chi': 'χ', 'psi': 'ψ', 'omega': 'ω',
        'Alpha': 'Α', 'Beta': 'Β', 'Gamma': 'Γ', 'Delta': 'Δ', 'Epsilon': 'Ε',
        'Zeta': 'Ζ', 'Eta': 'Η', 'Theta': 'Θ', 'Iota': 'Ι', 'Kappa': 'Κ',
        'Lambda': 'Λ', 'Mu': 'Μ', 'Nu': 'Ν', 'Xi': 'Ξ', 'Omicron': 'Ο',
        'Pi': 'Π', 'Rho': 'Ρ', 'Sigma': 'Σ', 'Tau': 'Τ', 'Upsilon': 'Υ',
        'Phi': 'Φ', 'Chi': 'Χ', 'Psi': 'Ψ', 'Omega': 'Ω',
    }

    # 上标数字
    superscripts = {'0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
                    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
                    '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
                    'n': 'ⁿ', 'i': 'ⁱ'}

    # 下标数字
    subscripts = {'0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
                  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
                  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎'}

    # 常见数学符号
    symbols = {
        'sqrt': '√', 'pm': '±', 'times': '×', 'div': '÷', 'cdot': '·',
        'infty': '∞', 'neq': '≠', 'leq': '≤', 'geq': '≥', 'approx': '≈',
        'equiv': '≡', 'sim': '∼', 'propto': '∝', 'in': '∈', 'notin': '∉',
        'subset': '⊂', 'supset': '⊃', 'cup': '∪', 'cap': '∩',
        'forall': '∀', 'exists': '∃', 'nexists': '∄', 'emptyset': '∅',
        'nabla': '∇', 'partial': '∂', 'int': '∫', 'iint': '∬', 'iiint': '∭',
        'oint': '∮', 'sum': '∑', 'prod': '∏', 'coprod': '∐',
        'rightarrow': '→', 'leftarrow': '←', 'Rightarrow': '⇒', 'Leftarrow': '⇐',
        'leftrightarrow': '↔', 'Leftrightarrow': '⇔', 'mapsto': '↦',
        'angle': '∠', 'perp': '⊥', 'parallel': '∥', 'triangle': '△',
        'square': '□', 'circ': '○', 'deg': '°', 'prime': '′', 'Prime': '″',
        'hbar': 'ℏ', 'ell': 'ℓ', 'Re': 'ℜ', 'Im': 'ℑ', 'aleph': 'ℵ',
        'Delta': 'Δ',  # 三角形或判别式
    }

    result = text

    # 处理 \frac{a}{b} -> a/b
    result = re.sub(r'\\frac\{([^}]+)\}\{([^}]+)\}', r'(\1)/(\2)', result)

    # 处理 \sqrt{x} -> √x
    result = re.sub(r'\\sqrt\{([^}]+)\}', r'√(\1)', result)
    result = re.sub(r'\\sqrt(\w)', r'√\1', result)

    # 处理上标 ^n
    def replace_superscript(match):
        content = match.group(1)
        if content.startswith('{') and content.endswith('}'):
            content = content[1:-1]
        # 转换每个字符
        return ''.join(superscripts.get(c, c) for c in content)
    result = re.sub(r'\^(\w|\{[^}]+\})', replace_superscript, result)

    # 处理下标 _n
    def replace_subscript(match):
        content = match.group(1)
        if content.startswith('{') and content.endswith('}'):
            content = content[1:-1]
        return ''.join(subscripts.get(c, c) for c in content)
    result = re.sub(r'_(\w|\{[^}]+\})', replace_subscript, result)

    # 处理 \command 形式的符号
    for cmd, sym in {**greek, **symbols}.items():
        result = re.sub(r'\\' + cmd + r'(?![a-zA-Z])', sym, result)

    # 移除多余的空格和花括号
    result = result.replace('{', '').replace('}', '')
    result = re.sub(r'\s+', ' ', result).strip()

    return result


def convert_formulas_to_unicode(formulas: list[str]) -> list[str]:
    """将公式列表中的 LaTeX 转换为 Unicode"""
    return [latex_to_unicode(f) for f in formulas]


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

    # If grade is updated, recursively update all children's grade
    if 'grade' in update_fields:
        await _update_children_grade(db, point_id, update_fields['grade'])

    await db.commit()
    await db.refresh(point)
    return point


async def _update_children_grade(db: AsyncSession, parent_id: int, grade: int):
    """递归更新所有子节点的年级"""
    # Get all direct children
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.parent_id == parent_id)
    )
    children = result.scalars().all()

    for child in children:
        child.grade = grade
        # Recursively update grandchildren
        await _update_children_grade(db, child.id, grade)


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
    grade: Optional[int] = Query(None, description="精确年级筛选"),
    max_grade: Optional[int] = Query(None, description="最大年级筛选（显示该年级及以下）"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """获取子女的知识图谱 (节点含掌握度 + 边)"""
    # 调试日志
    import logging
    logger = logging.getLogger(__name__)
    logger.info(f"[get_knowledge_graph] child_id={child_id}, subject={subject}, grade={grade}, max_grade={max_grade}")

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
    elif max_grade is not None:
        # 显示该年级及以下的知识点（学习是递进过程）
        points_stmt = points_stmt.where(KnowledgePoint.grade <= max_grade)

    points_result = await db.execute(points_stmt)
    base_points = points_result.scalars().all()
    logger.info(f"[get_knowledge_graph] base_points count={len(base_points)}, grades={[p.grade for p in base_points[:5]]}")

    base_point_ids = {p.id for p in base_points}

    # 额外查询：递归获取所有基础节点的子节点（无论子节点的年级）
    # 这样才能在图谱中显示完整的父子关系，包括跨年级知识点的子知识点
    all_child_points = []
    current_parent_ids = base_point_ids.copy()
    visited_ids = base_point_ids.copy()
    max_depth = 5  # 限制递归深度防止无限循环

    for depth in range(max_depth):
        if not current_parent_ids:
            break
        child_stmt = select(KnowledgePoint).where(
            KnowledgePoint.parent_id.in_(current_parent_ids)
        )
        if subject:
            child_stmt = child_stmt.where(KnowledgePoint.subject == subject)
        # 不限制子节点的年级，这样可以显示跨年级/跨学科的子节点
        child_result = await db.execute(child_stmt)
        child_points = child_result.scalars().all()

        # 收集新的子节点
        new_parent_ids = set()
        for cp in child_points:
            if cp.id not in visited_ids:
                all_child_points.append(cp)
                visited_ids.add(cp.id)
                new_parent_ids.add(cp.id)

        current_parent_ids = new_parent_ids

    # 合并基础节点和所有子节点
    all_points_map = {p.id: p for p in base_points}
    for cp in all_child_points:
        if cp.id not in all_points_map:
            all_points_map[cp.id] = cp
    points = list(all_points_map.values())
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
            formulas=getattr(p, 'formulas', None),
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
        # 注意：外部节点不应用年级/科目筛选，因为它们是为了显示连接关系而额外查询的
        # 这样可以显示跨年级、跨学科的连接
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
                    formulas=getattr(p, 'formulas', None),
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
    children: List['RecognizedPoint'] = Field(default_factory=list)  # Hierarchical structure
    formulas: List[str] = Field(default_factory=list)  # Unicode math formulas

    class Config:
        # Allow recursive model
        arbitrary_types_allowed = True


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
                file_size = os.path.getsize(file_path)
                logger.info(f"[recognize-image] Reading image file: {file_path}, size={file_size/1024:.1f}KB")

                # 如果图片大于 1MB，压缩处理
                if file_size > 1024 * 1024:
                    try:
                        from PIL import Image
                        import io

                        img = Image.open(file_path)
                        # 转换为 RGB（去除 alpha 通道）
                        if img.mode in ('RGBA', 'P'):
                            img = img.convert('RGB')

                        # 计算缩放比例，目标大小 1MB 左右
                        # JPEG 压缩率大约 10:1，所以目标像素约为 1MB * 10 * 1024 / 3 (RGB) ≈ 300万像素
                        max_pixels = 3_000_000
                        current_pixels = img.width * img.height
                        if current_pixels > max_pixels:
                            ratio = (max_pixels / current_pixels) ** 0.5
                            new_size = (int(img.width * ratio), int(img.height * ratio))
                            img = img.resize(new_size, Image.LANCZOS)
                            logger.info(f"[recognize-image] Image resized to {new_size}")

                        # 保存为 JPEG，质量 85
                        buffer = io.BytesIO()
                        img.save(buffer, format='JPEG', quality=85, optimize=True)
                        b64 = base64.b64encode(buffer.getvalue()).decode()
                        logger.info(f"[recognize-image] Image compressed: original={file_size/1024:.1f}KB, compressed={len(buffer.getvalue())/1024:.1f}KB")
                    except Exception as e:
                        logger.warning(f"[recognize-image] Image compression failed: {e}, using original")
                        with open(file_path, "rb") as f:
                            b64 = base64.b64encode(f.read()).decode()
                else:
                    with open(file_path, "rb") as f:
                        b64 = base64.b64encode(f.read()).decode()

                resolved_urls.append(f"data:image/jpeg;base64,{b64}")
                logger.info(f"[recognize-image] Image converted to base64, data_uri_length={len(resolved_urls[-1])}")
            else:
                logger.warning(f"[recognize-image] Image file not found: {file_path}")
                resolved_urls.append(url)
        else:
            resolved_urls.append(url)

    subject_hint = f" (科目: {data.subject})" if data.subject else ""
    prompt = f"""请仔细分析这张图片{subject_hint}, 识别其中涉及的所有知识点及其层级关系。

请以JSON数组格式返回, 支持嵌套结构表示知识点层级。每个元素包含:
- "title": 知识点名称 (简洁准确)
- "confidence": 置信度 (0-1)
- "children": 子知识点数组 (可选, 表示该知识点包含的子知识点)
- "formulas": 相关公式数组 (可选, 使用Unicode数学符号, 如 "x² + y² = 1", "√2", "π" 等)

层级示例:
- 父知识点: "一元二次方程", 子知识点: ["判别式", "求根公式"]
- 父知识点: "平面几何", 子知识点: ["三角形", "四边形"], 其中"三角形"又有子知识点: ["等边三角形", "直角三角形"]

只返回JSON数组, 不要其他文字。示例:
[
  {{
    "title": "一元二次方程",
    "confidence": 0.95,
    "formulas": ["ax² + bx + c = 0", "x = (-b ± √(b²-4ac)) / 2a"],
    "children": [
      {{"title": "判别式", "confidence": 0.92, "formulas": ["Δ = b² - 4ac"]}},
      {{"title": "求根公式", "confidence": 0.88}}
    ]
  }},
  {{"title": "因式分解", "confidence": 0.85, "formulas": ["a² - b² = (a+b)(a-b)"]}}
]"""

    try:
        logger.info(f"[recognize-image] Starting AI call with model_id={data.model_id}, image_url={data.image_url[:50]}...")
        ai_response = await call_llm_multimodal(
            system_prompt="你是一个K-12教育知识点识别专家。请从图片中识别涉及的知识点。",
            text_content=prompt,
            image_urls=resolved_urls,
            model_full_id=data.model_id,
        )
        logger.info(f"[recognize-image] AI call completed, response length={len(ai_response) if ai_response else 0}")
    except Exception as e:
        logger.error(f"[recognize-image] AI call failed: {type(e).__name__}: {str(e)}", exc_info=True)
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

    # Recursive function to process recognized points with hierarchy
    def process_recognized(items: list[dict], parent_title: str = "") -> list[RecognizedPoint]:
        results: list[RecognizedPoint] = []
        for item in items:
            title = item.get("title", "")
            confidence = item.get("confidence", 0.5)
            if not title:
                continue

            # Try exact or partial match with existing points
            matched_id = None
            for ep in existing_points:
                if ep.title == title or title in ep.title or ep.title in title:
                    matched_id = ep.id
                    break

            # Process children recursively
            children_items = item.get("children", [])
            children = process_recognized(children_items, title) if isinstance(children_items, list) else []

            # Get formulas (list of unicode strings) and convert LaTeX to Unicode
            formulas = item.get("formulas", [])
            if not isinstance(formulas, list):
                formulas = []
            formulas = [latex_to_unicode(f) for f in formulas]

            results.append(RecognizedPoint(
                title=title,
                matched_point_id=matched_id,
                confidence=confidence,
                is_new=matched_id is None,
                children=children,
                formulas=formulas,
            ))
        return results

    recognized = process_recognized(recognized_names)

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

    # 递归获取所有核心节点的子节点（无论子节点的年级），确保导出的层级结构完整
    all_child_points = []
    current_parent_ids = set(core_point_ids)
    visited_ids = set(core_point_ids)
    max_depth = 5  # 限制递归深度防止无限循环

    for depth in range(max_depth):
        if not current_parent_ids:
            break
        child_stmt = select(KnowledgePoint).where(
            KnowledgePoint.parent_id.in_(current_parent_ids)
        )
        if subject:
            child_stmt = child_stmt.where(KnowledgePoint.subject == subject)
        # 不限制子节点的年级，这样可以完整导出跨年级的知识点层级
        child_result = await db.execute(child_stmt)
        child_points = child_result.scalars().all()

        # 收集新的子节点
        new_parent_ids = set()
        for cp in child_points:
            if cp.id not in visited_ids:
                all_child_points.append(cp)
                visited_ids.add(cp.id)
                new_parent_ids.add(cp.id)

        current_parent_ids = new_parent_ids

    # 将子节点加入核心节点列表，确保层级完整
    core_points.extend(all_child_points)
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
        """构建单个知识点的XMind topic (XMind Zen/2020 JSON格式)"""
        mastery = mastery_map.get(point.id, 0)
        error_count = error_count_map.get(point.id, 0)
        is_related = point.id not in core_point_ids_set

        title_parts = [point.title]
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
            "id": str(uuid.uuid4()),
            "class": "topic",
            "title": "".join(title_parts) + mastery_label + error_label,
            "children": {"attached": []},
        }

        notes_parts = []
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
            topic["notes"] = {"plain": {"content": "\n".join(notes_parts)}}

        # 添加原有的子知识点
        for cp in children_points:
            cp_mastery = mastery_map.get(cp.id, 0)
            cp_error_count = error_count_map.get(cp.id, 0)
            cp_mastery_label = f" [{cp_mastery}%]" if cp_mastery > 0 else ""
            cp_error_label = f" ⚠️{cp_error_count}题" if cp_error_count > 0 else ""

            child_topic = {
                "id": str(uuid.uuid4()),
                "class": "topic",
                "title": f"{cp.title}{cp_mastery_label}{cp_error_label}",
                "children": {"attached": []},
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
                child_topic["notes"] = {"plain": {"content": "\n".join(cp_notes)}}

            topic["children"]["attached"].append(child_topic)

        # 添加关联的知识点
        if related_points:
            for rp in related_points:
                rp_mastery = mastery_map.get(rp.id, 0)
                rp_error_count = error_count_map.get(rp.id, 0)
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
                    "id": str(uuid.uuid4()),
                    "class": "topic",
                    "title": "".join(rp_title_parts) + rp_mastery_label + rp_error_label,
                    "children": {"attached": []},
                }

                rp_notes = []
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
                    related_topic["notes"] = {"plain": {"content": "\n".join(rp_notes)}}

                topic["children"]["attached"].append(related_topic)

        return topic

    # 构建XMind Zen/2020 JSON结构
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
        "id": str(uuid.uuid4()),
        "class": "topic",
        "title": " - ".join(title_parts),
        "children": {"attached": []},
    }

    for chapter_name, chapter_points in chapter_groups.items():
        chapter_topic = {
            "id": str(uuid.uuid4()),
            "class": "topic",
            "title": f"星系: {chapter_name}",
            "children": {"attached": []},
        }

        for p in chapter_points:
            children_pts = [cp for cp in points if cp.parent_id == p.id]
            related_pts = related_children_map.get(p.id, [])
            point_topic = build_xmind_topic(p, children_pts, related_pts)
            chapter_topic["children"]["attached"].append(point_topic)

        root_topic["children"]["attached"].append(chapter_topic)

    xmind_content = [{
        "id": str(uuid.uuid4()),
        "title": "知识宇宙",
        "rootTopic": root_topic,
    }]

    # XMind Zen manifest.json
    manifest_data = {
        "file-entries": {
            "content.json": {},
            "metadata.json": {},
            "manifest.json": {},
        }
    }

    metadata = {
        "creator": {"name": "ZhiXue", "version": "1.0.0"},
    }

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("content.json", json_mod.dumps(xmind_content, ensure_ascii=False, indent=2))
        zf.writestr("metadata.json", json_mod.dumps(metadata, ensure_ascii=False, indent=2))
        zf.writestr("manifest.json", json_mod.dumps(manifest_data, ensure_ascii=False, indent=2))

    buffer.seek(0)
    file_content = buffer.getvalue()
    filename = f"knowledge_universe_{child.id}"
    if subject:
        filename += f"_{subject}"
    if grade:
        filename += f"_grade{grade}"
    filename += ".xmind"

    return StreamingResponse(
        iter([file_content]),
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{filename}",
            "Content-Length": str(len(file_content)),
            "Content-Type": "application/zip"
        },
    )


# ====================== PDF Export ======================


@router.get("/export/pdf/{child_id}")
async def export_knowledge_pdf(
    child_id: int,
    subject: Optional[str] = Query(None, description="学科筛选"),
    grade: Optional[int] = Query(None, description="年级筛选"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """导出知识图谱为PDF文件，包含层级结构和关联错题"""
    from fpdf import FPDF
    import httpx
    from PIL import Image
    import tempfile
    import os
    import io
    from datetime import datetime

    # 验证子女归属
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = result.scalar_one_or_none()
    if not child:
        raise HTTPException(status_code=404, detail="子女档案不存在")
    if child.user_id != user_id:
        raise HTTPException(status_code=403, detail="无权访问该子女档案")

    # --- 查询知识点（复用XMind导出逻辑） ---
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

    # 递归获取所有核心节点的子节点
    all_child_points = []
    current_parent_ids = set(core_point_ids)
    visited_ids = set(core_point_ids)
    max_depth = 5

    for _ in range(max_depth):
        if not current_parent_ids:
            break
        child_stmt = select(KnowledgePoint).where(
            KnowledgePoint.parent_id.in_(current_parent_ids)
        )
        if subject:
            child_stmt = child_stmt.where(KnowledgePoint.subject == subject)
        child_result = await db.execute(child_stmt)
        child_points = child_result.scalars().all()

        new_parent_ids = set()
        for cp in child_points:
            if cp.id not in visited_ids:
                all_child_points.append(cp)
                visited_ids.add(cp.id)
                new_parent_ids.add(cp.id)
        current_parent_ids = new_parent_ids

    core_points.extend(all_child_points)
    core_point_ids = [p.id for p in core_points]

    # 查询掌握度
    mastery_result = await db.execute(
        select(KnowledgeMastery).where(
            KnowledgeMastery.child_id == child_id,
            KnowledgeMastery.knowledge_point_id.in_(core_point_ids),
        )
    )
    mastery_map = {m.knowledge_point_id: m.mastery_level for m in mastery_result.scalars().all()}

    # 构建ID->知识点映射和父子关系映射
    point_map = {p.id: p for p in core_points}
    children_map: dict[int, list] = {}
    for p in core_points:
        if p.parent_id and p.parent_id in point_map:
            children_map.setdefault(p.parent_id, []).append(p)

    # 查询关联的错题本条目
    error_entries_map: dict[int, list] = {}
    all_point_ids_set = set(core_point_ids)
    if all_point_ids_set:
        # 逐个知识点查询关联错题（JSON contains查询）
        for point_id in all_point_ids_set:
            err_stmt = select(ErrorBookEntry).where(
                ErrorBookEntry.child_id == child_id,
                ErrorBookEntry.knowledge_point_ids.contains([point_id]),
            )
            err_result = await db.execute(err_stmt)
            entries = err_result.scalars().all()
            if entries:
                error_entries_map[point_id] = entries
                logger.info(f"[PDF Export] Point {point_id}: found {len(entries)} error entries")

    # 按章节分组顶层知识点
    chapter_groups: dict[str, list] = {}
    for p in core_points:
        if p.parent_id is not None:
            continue
        if p.id not in {cp.id for cp in core_points[:len(core_points) - len(all_child_points)]}:
            continue
        chapter = p.chapter or "其他"
        chapter_groups.setdefault(chapter, []).append(p)

    # --- 检测中文字体 ---
    font_paths = [
        "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/simsun.ttc",
        "C:/Windows/Fonts/simhei.ttf",
    ]
    chinese_font_path = None
    for fp in font_paths:
        if os.path.isfile(fp):
            chinese_font_path = fp
            break
    use_chinese = chinese_font_path is not None
    ff = "Chinese" if use_chinese else "Helvetica"

    # --- 构建 PDF ---
    class KnowledgePDF(FPDF):
        def __init__(self):
            super().__init__()
            self.use_chinese = use_chinese

        def header(self):
            if self.page_no() == 1:
                return
            self.set_font(ff, "I", 8)
            self.set_text_color(150, 150, 150)
            title = f"{child.name}的知识图谱"
            self.cell(0, 8, title, align="C", new_x="LMARGIN", new_y="NEXT")
            self.set_draw_color(200, 200, 200)
            self.line(10, self.get_y(), 200, self.get_y())
            self.ln(3)

        def footer(self):
            self.set_y(-15)
            self.set_font(ff, "I", 8)
            self.set_text_color(150, 150, 150)
            self.cell(0, 10, f"Page {self.page_no()}/{{nb}}", align="C")

    def add_image_to_pdf(pdf_obj: FPDF, image_url: str, max_width: float = 160, max_height: float = 120):
        try:
            if image_url.startswith("http://") or image_url.startswith("https://"):
                with httpx.Client(verify=False, timeout=10.0) as client:
                    response = client.get(image_url)
                    response.raise_for_status()
                    img_data = io.BytesIO(response.content)
            else:
                local_path = image_url
                if local_path.startswith("/uploads/"):
                    local_path = "uploads/" + local_path[9:]
                if not os.path.isfile(local_path):
                    return
                with open(local_path, "rb") as f:
                    img_data = io.BytesIO(f.read())

            img = Image.open(img_data)

            # 根据EXIF信息自动旋转图片（修复手机拍照方向问题）
            try:
                from PIL import ImageOps
                img = ImageOps.exif_transpose(img)
            except Exception:
                pass

            # 如果图片是竖向的（高>宽），旋转为横向以便PDF中文字正向可读
            if img.height > img.width * 1.2:
                img = img.rotate(-90, expand=True)

            if img.mode in ('RGBA', 'LA', 'P'):
                img = img.convert('RGB')

            img_width, img_height = img.size
            # 同时限制宽度和高度，确保图片不会占满整页
            scale_w = min(max_width / img_width, 1.0)
            scale_h = min(max_height / img_height, 1.0)
            scale = min(scale_w, scale_h)
            pdf_img_width = img_width * scale
            pdf_img_height = img_height * scale

            if pdf_obj.get_y() + pdf_img_height > pdf_obj.h - pdf_obj.b_margin:
                pdf_obj.add_page()

            with tempfile.NamedTemporaryFile(delete=False, suffix=".png") as tmp:
                img.save(tmp.name, format="PNG")
                tmp_path = tmp.name

            # 居中显示图片
            x_offset = 10 + (max_width - pdf_img_width) / 2
            pdf_obj.image(tmp_path, x=x_offset, y=pdf_obj.get_y(), w=pdf_img_width)
            pdf_obj.ln(pdf_img_height + 3)

            try:
                os.unlink(tmp_path)
            except:
                pass
        except Exception as e:
            logger.warning(f"[PDF Export] Failed to add image: {e}")

    grade_labels = {
        1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
        7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
    }

    status_labels = {
        "unresolved": "未解决", "resolved": "已解决", "mastered": "已掌握",
    }

    def write_point(pdf: FPDF, point, depth: int = 0):
        """递归写入知识点及其子节点和关联错题"""
        indent = depth * 8
        mastery = mastery_map.get(point.id, 0)
        has_errors = point.id in error_entries_map

        # 检查空间，不够则换页
        needed = 20 + (30 if has_errors else 0)
        if pdf.get_y() + needed > pdf.h - pdf.b_margin:
            pdf.add_page()

        # 知识点标题
        pdf.set_font(ff, "B", max(14 - depth * 2, 9))
        pdf.set_text_color(30, 30, 30)
        prefix = "  " * depth + ("● " if depth == 0 else "├─ ")
        title = prefix + point.title

        # 附加信息
        meta_parts = []
        if mastery > 0:
            meta_parts.append(f"掌握度:{mastery}%")
        if point.difficulty:
            meta_parts.append(f"难度:{'★' * point.difficulty}{'☆' * (5 - point.difficulty)}")
        if point.grade:
            meta_parts.append(grade_labels.get(point.grade, f"{point.grade}年级"))
        if point.subject:
            meta_parts.append(SUBJECTS_MAP.get(point.subject, point.subject))
        meta_str = f"  [{' | '.join(meta_parts)}]" if meta_parts else ""

        pdf.cell(0, 8, title + meta_str, new_x="LMARGIN", new_y="NEXT")

        # 知识点内容
        if point.content:
            pdf.set_font(ff, "", max(10 - depth, 8))
            pdf.set_text_color(80, 80, 80)
            content_indent = "  " * (depth + 1)
            pdf.multi_cell(0, 5, content_indent + point.content)
            pdf.ln(1)

        # 相关公式
        formulas = getattr(point, 'formulas', None)
        if formulas:
            pdf.set_font(ff, "", max(10 - depth, 8))
            pdf.set_text_color(50, 50, 150)
            for formula in formulas:
                pdf.cell(0, 5, "  " * (depth + 1) + f"📐 {formula}", new_x="LMARGIN", new_y="NEXT")
            pdf.ln(1)

        # 关联错题
        if has_errors:
            pdf.set_font(ff, "B", max(10 - depth, 8))
            pdf.set_text_color(200, 100, 0)
            error_count = len(error_entries_map[point.id])
            pdf.cell(0, 6, "  " * (depth + 1) + f"关联错题 ({error_count}题)", new_x="LMARGIN", new_y="NEXT")

            for entry in error_entries_map[point.id]:
                if pdf.get_y() + 30 > pdf.h - pdf.b_margin:
                    pdf.add_page()

                pdf.set_font(ff, "", max(9 - depth, 7))
                pdf.set_text_color(60, 60, 60)

                status_text = status_labels.get(entry.status, entry.status)
                pdf.cell(0, 5, "  " * (depth + 2) + f"[{status_text}]", new_x="LMARGIN", new_y="NEXT")

                if entry.problem_content:
                    pdf.multi_cell(0, 5, "  " * (depth + 2) + f"题目: {entry.problem_content}")

                if entry.problem_image_url:
                    add_image_to_pdf(pdf, entry.problem_image_url, max_width=140, max_height=100)

                if entry.child_attempt:
                    pdf.multi_cell(0, 5, "  " * (depth + 2) + f"学生解答: {entry.child_attempt}")

                if entry.child_attempt_image_url:
                    add_image_to_pdf(pdf, entry.child_attempt_image_url, max_width=140, max_height=100)

                if entry.analysis:
                    pdf.multi_cell(0, 5, "  " * (depth + 2) + f"分析: {entry.analysis}")

                if entry.correct_solution:
                    pdf.multi_cell(0, 5, "  " * (depth + 2) + f"正确答案: {entry.correct_solution}")

                pdf.ln(2)

        pdf.ln(2)

        # 递归写入子节点
        for child_point in children_map.get(point.id, []):
            write_point(pdf, child_point, depth + 1)

    # --- 生成 PDF ---
    pdf = KnowledgePDF()
    if chinese_font_path:
        pdf.add_font("Chinese", "", chinese_font_path)
        pdf.add_font("Chinese", "B", chinese_font_path)
        pdf.add_font("Chinese", "I", chinese_font_path)

    pdf.alias_nb_pages()
    pdf.set_auto_page_break(auto=True, margin=20)

    # 封面页
    pdf.add_page()
    pdf.ln(40)
    pdf.set_font(ff, "B", 28)
    pdf.set_text_color(30, 30, 30)
    pdf.cell(0, 15, f"{child.name}的知识图谱", align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(10)

    pdf.set_font(ff, "", 14)
    pdf.set_text_color(80, 80, 80)
    subtitle_parts = []
    if subject:
        subtitle_parts.append(SUBJECTS_MAP.get(subject, subject))
    if grade:
        subtitle_parts.append(grade_labels.get(grade, f"{grade}年级"))
    if subtitle_parts:
        pdf.cell(0, 10, " · ".join(subtitle_parts), align="C", new_x="LMARGIN", new_y="NEXT")

    pdf.ln(5)
    pdf.set_font(ff, "", 11)
    pdf.cell(0, 8, f"导出时间: {datetime.now().strftime('%Y-%m-%d %H:%M')}", align="C", new_x="LMARGIN", new_y="NEXT")

    total_errors = sum(len(v) for v in error_entries_map.values())
    pdf.cell(0, 8, f"知识点: {len(core_points)}个 | 关联错题: {total_errors}道", align="C", new_x="LMARGIN", new_y="NEXT")

    # 内容页：按章节分组
    for chapter_name, chapter_points in chapter_groups.items():
        pdf.add_page()

        # 章节标题
        pdf.set_font(ff, "B", 18)
        pdf.set_text_color(99, 102, 241)
        pdf.cell(0, 12, f"◆ {chapter_name}", new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(99, 102, 241)
        pdf.line(10, pdf.get_y(), 200, pdf.get_y())
        pdf.ln(5)

        for p in chapter_points:
            write_point(pdf, p, 0)

    # 输出
    pdf_bytes = pdf.output()
    buffer = io.BytesIO(pdf_bytes)
    buffer.seek(0)

    filename = f"knowledge_{child.id}"
    if subject:
        filename += f"_{subject}"
    if grade:
        filename += f"_grade{grade}"
    filename += ".pdf"

    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ====================== Recognize and Create Children ======================


class RecognizeChildrenResponse(BaseModel):
    """识别子节点响应"""
    recognized: List[RecognizedPoint]
    parent_point: Optional[KnowledgePointResponse] = None


class BatchCreateChildrenRequest(BaseModel):
    """批量创建子节点请求"""
    children: List[RecognizedPoint]


@router.post("/points/{parent_id}/recognize-children", response_model=RecognizeChildrenResponse)
async def recognize_children_from_image(
    parent_id: int,
    image: UploadFile = File(..., description="图片文件"),
    model_id: Optional[str] = Form(None, description="模型ID，如不提供则使用系统默认"),
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """识别图片中的知识点，作为指定知识点的子节点候选

    流程：
    1. 验证父知识点存在
    2. 调用AI识别图片中的知识点
    3. 返回识别结果，供用户确认
    """
    import base64
    from PIL import Image as PILImage
    import io

    # 验证父知识点存在
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == parent_id)
    )
    parent_point = result.scalar_one_or_none()
    if not parent_point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="父知识点不存在",
        )

    # 处理图片
    contents = await image.read()

    # 压缩图片
    max_size = 1920
    try:
        img = PILImage.open(io.BytesIO(contents))

        # 转换为RGB（处理PNG透明通道等）
        if img.mode in ('RGBA', 'LA', 'P'):
            img = img.convert('RGB')

        # 等比例缩放
        if max(img.size) > max_size:
            ratio = max_size / max(img.size)
            new_size = (int(img.size[0] * ratio), int(img.size[1] * ratio))
            img = img.resize(new_size, PILImage.Resampling.LANCZOS)

        # 压缩为JPEG
        buffer = io.BytesIO()
        img.save(buffer, format='JPEG', quality=85, optimize=True)
        compressed = buffer.getvalue()
    except Exception as e:
        logger.warning(f"[recognize-children] Image compression failed: {e}, using original")
        compressed = contents

    # 转换为base64
    mime_type = image.content_type or "image/jpeg"
    image_data_uri = f"data:{mime_type};base64," + base64.b64encode(compressed).decode()

    # 调用AI识别
    from app.services.llm_provider import call_llm_multimodal

    # 构建提示词 - 支持层级结构识别
    prompt = f"""分析图片中的学习内容，提取其中的知识点层级结构。

重要提示：
1. 图片可能包含多个父知识点，每个父知识点下可能有多个子知识点
2. 识别出完整的层级结构，不要扁平化
3. 所有识别出的知识点都将作为"{parent_point.title}"的子节点或其孙节点

要求：
1. 识别图片中的关键概念、公式、定理、方法等
2. 保持层级关系：父知识点包含 children 字段，里面是它的子知识点
3. 每个知识点包含：title（标题）、formulas（数学公式数组，可选）、children（子知识点数组，可选）
4. 使用Unicode数学符号（如 ∑, ∫, π, ², ³, α, β, θ 等）

返回格式示例：
[
  {{
    "title": "二次函数",
    "formulas": ["y = ax² + bx + c"],
    "children": [
      {{
        "title": "开口方向",
        "formulas": ["a > 0 时向上", "a < 0 时向下"]
      }},
      {{
        "title": "顶点坐标",
        "formulas": ["(-b/2a, (4ac-b²)/4a)"]
      }}
    ]
  }},
  {{
    "title": "一元二次方程",
    "formulas": ["ax² + bx + c = 0"],
    "children": [
      {{
        "title": "求根公式",
        "formulas": ["x = (-b ± √(b²-4ac)) / 2a"]
      }}
    ]
  }}
]

只返回JSON数组，不要有其他文字说明。"""

    try:
        ai_response = await call_llm_multimodal(
            system_prompt="你是一个教育内容分析专家，擅长从图片中提取和结构化知识点。",
            text_content=prompt,
            image_urls=[image_data_uri],
            model_full_id=model_id,
            auto_switch_multimodal=True,
        )
    except Exception as e:
        logger.error(f"[recognize-children] AI call failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI服务暂不可用",
        )

    # 解析AI响应 - 支持层级结构
    import json as json_mod

    text = ai_response

    # 提取JSON
    json_match = re.search(r'\[[\s\S]*\]', text)
    if json_match:
        text = json_match.group(0)

    # 递归处理识别出的知识点，构建层级结构
    def process_recognized_hierarchy(items: list[dict], depth: int = 0) -> list[RecognizedPoint]:
        """递归处理层级结构的知识点"""
        results = []
        for item in items:
            if not isinstance(item, dict) or "title" not in item:
                continue

            # 处理当前节点
            point = RecognizedPoint(
                title=item["title"],
                formulas=item.get("formulas", []),
                is_new=True,
                confidence=0.9 - depth * 0.05,  # 深度越深，置信度略降
            )

            # 递归处理子节点
            children = item.get("children", [])
            if children and isinstance(children, list):
                point.children = process_recognized_hierarchy(children, depth + 1)

            results.append(point)
        return results

    recognized_items = []
    try:
        items = json_mod.loads(text)
        if isinstance(items, list):
            recognized_items = process_recognized_hierarchy(items)
    except json_mod.JSONDecodeError:
        logger.warning(f"[recognize-children] Failed to parse JSON: {text[:200]}")

    return RecognizeChildrenResponse(
        recognized=recognized_items,
        parent_point=KnowledgePointResponse.model_validate(parent_point) if parent_point else None,
    )


@router.post("/points/{parent_id}/batch-create-children", response_model=List[KnowledgePointResponse])
async def batch_create_children(
    parent_id: int,
    data: BatchCreateChildrenRequest,
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
    _user=Depends(require_writable),
):
    """批量创建子知识点（支持层级结构）

    将识别出的知识点批量创建为指定父知识点的子节点，递归创建所有层级。
    """
    # 验证父知识点存在
    result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.id == parent_id)
    )
    parent_point = result.scalar_one_or_none()
    if not parent_point:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="父知识点不存在",
        )

    created_points = []

    # 递归创建知识点及其子节点
    async def create_point_recursive(
        point_data: RecognizedPoint,
        parent_id: int,
        subject: str,
        grade: int,
    ) -> KnowledgePoint:
        """递归创建知识点及其子节点"""
        # 创建当前知识点
        point = KnowledgePoint(
            title=point_data.title,
            subject=subject,
            grade=grade,
            parent_id=parent_id,
            source="extracted",  # AI提取
            formulas=point_data.formulas or [],
            difficulty=1,  # 默认难度
        )
        db.add(point)
        await db.flush()  # 获取ID
        created_points.append(point)

        # 递归创建子节点
        if point_data.children:
            for child_data in point_data.children:
                await create_point_recursive(child_data, point.id, subject, grade)

        return point

    # 创建所有顶层子节点
    for child_data in data.children:
        await create_point_recursive(child_data, parent_id, parent_point.subject, parent_point.grade)

    await db.commit()

    # 刷新所有创建的点
    for point in created_points:
        await db.refresh(point)

    return [KnowledgePointResponse.model_validate(p) for p in created_points]
