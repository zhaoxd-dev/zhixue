"""
种子数据导入脚本: 将 JSON 格式的课纲知识点导入数据库。

使用方法:
    cd backend
    python -m app.scripts.seed_knowledge
"""

import asyncio
import json
import os
import sys

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

# 让脚本能从 backend/ 目录运行
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from app.core.database import engine, AsyncSessionLocal, Base
from app.models.models import KnowledgePoint, KnowledgeRelation

import app.models.models  # noqa: F401


DATA_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "data", "curriculum",
)


async def load_seed_file(db: AsyncSession, filepath: str):
    """加载并导入单个 JSON 种子文件"""
    with open(filepath, "r", encoding="utf-8") as f:
        data = json.load(f)

    knowledge_points = data.get("knowledge_points", [])
    if not knowledge_points:
        print(f"跳过 {filepath}: 没有找到 knowledge_points")
        return

    # title -> id 映射, 用于后续创建关系
    title_to_id: dict[str, int] = {}

    # 第一遍: 插入所有顶层知识点和子知识点
    for kp in knowledge_points:
        parent = await _insert_point(db, kp, parent_id=None)
        title_to_id[kp["title"]] = parent.id

        # 插入子知识点
        for child in kp.get("children", []):
            child_point = await _insert_point(db, child, parent_id=parent.id)
            title_to_id[child["title"]] = child_point.id

    await db.commit()
    print(f"已导入 {len(title_to_id)} 个知识点")

    # 第二遍: 创建关系
    relation_count = 0
    for kp in knowledge_points:
        relations = kp.get("relations", [])
        from_title = kp["title"]
        from_id = title_to_id.get(from_title)
        if not from_id:
            continue

        for rel in relations:
            to_title = rel.get("to_title", "")
            to_id = title_to_id.get(to_title)
            if not to_id:
                continue

            # 检查是否已存在
            existing = await db.execute(
                select(KnowledgeRelation).where(
                    KnowledgeRelation.from_point_id == from_id,
                    KnowledgeRelation.to_point_id == to_id,
                )
            )
            if existing.scalar_one_or_none():
                continue

            relation = KnowledgeRelation(
                from_point_id=from_id,
                to_point_id=to_id,
                relation_type=rel.get("type", "prerequisite"),
                weight=rel.get("weight", 1.0),
            )
            db.add(relation)
            relation_count += 1

        # 也处理子知识点的关系
        for child in kp.get("children", []):
            child_relations = child.get("relations", [])
            child_from_id = title_to_id.get(child["title"])
            if not child_from_id:
                continue
            for rel in child_relations:
                to_title = rel.get("to_title", "")
                to_id = title_to_id.get(to_title)
                if not to_id:
                    continue
                existing = await db.execute(
                    select(KnowledgeRelation).where(
                        KnowledgeRelation.from_point_id == child_from_id,
                        KnowledgeRelation.to_point_id == to_id,
                    )
                )
                if existing.scalar_one_or_none():
                    continue
                relation = KnowledgeRelation(
                    from_point_id=child_from_id,
                    to_point_id=to_id,
                    relation_type=rel.get("type", "prerequisite"),
                    weight=rel.get("weight", 1.0),
                )
                db.add(relation)
                relation_count += 1

    await db.commit()
    print(f"已创建 {relation_count} 个知识点关系")


async def _insert_point(db: AsyncSession, data: dict, parent_id: int | None) -> KnowledgePoint:
    """插入单个知识点, 如果已存在 (相同 title+grade+subject) 则跳过"""
    existing = await db.execute(
        select(KnowledgePoint).where(
            KnowledgePoint.title == data["title"],
            KnowledgePoint.grade == data.get("grade", 1),
            KnowledgePoint.subject == data.get("subject", "math"),
        )
    )
    point = existing.scalar_one_or_none()
    if point:
        return point

    point = KnowledgePoint(
        subject=data.get("subject", "math"),
        grade=data.get("grade", 1),
        chapter=data.get("chapter"),
        title=data["title"],
        content=data.get("content"),
        difficulty=data.get("difficulty", 1),
        source="curriculum",
        tags=data.get("tags", []),
        parent_id=parent_id,
    )
    db.add(point)
    await db.flush()
    return point


async def main():
    print("=" * 50)
    print("知学 - 课纲知识点种子数据导入")
    print("=" * 50)

    # 创建表
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # 扫描数据目录
    for subject_dir in os.listdir(DATA_DIR):
        subject_path = os.path.join(DATA_DIR, subject_dir)
        if not os.path.isdir(subject_path):
            continue

        print(f"\n处理学科: {subject_dir}")
        for filename in os.listdir(subject_path):
            if filename.endswith(".json"):
                filepath = os.path.join(subject_path, filename)
                print(f"  导入文件: {filename}")
                async with AsyncSessionLocal() as db:
                    await load_seed_file(db, filepath)

    print("\n导入完成!")


if __name__ == "__main__":
    asyncio.run(main())
