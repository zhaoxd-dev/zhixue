"""
种子数据导入脚本: 将 JSON 格式的课纲知识点导入数据库。

使用方法:
    cd backend
    python -m app.scripts.seed_knowledge              # 导入所有科目
    python -m app.scripts.seed_knowledge math         # 只导入数学
    python -m app.scripts.seed_knowledge physics      # 只导入物理
    python -m app.scripts.seed_knowledge math,physics # 导入多个科目
"""

import asyncio
import json
import os
import sys

# 让脚本能从 backend/ 目录运行
backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, backend_dir)

# ========== 必须在导入任何应用模块之前加载 .env ==========
# 这样 pydantic-settings 才能读取到正确的 DATABASE_URL
env_path = os.path.join(backend_dir, ".env")
if os.path.exists(env_path):
    # 手动加载 .env 文件到环境变量（在导入 config 之前）
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip()
                # 移除可能的引号
                if (value.startswith('"') and value.endswith('"')) or \
                   (value.startswith("'") and value.endswith("'")):
                    value = value[1:-1]
                # 处理 DATABASE_URL 中的相对路径
                if key == "DATABASE_URL" and value.startswith("sqlite"):
                    # 将相对路径转换为绝对路径（相对于 backend 目录）
                    if "/./" in value:
                        db_path = value.split("/")[-1]  # 获取文件名
                        abs_db_path = os.path.join(backend_dir, db_path)
                        value = f"sqlite+aiosqlite:///{abs_db_path}"
                os.environ[key] = value  # 直接设置，不使用 setdefault

# 现在导入应用模块（此时环境变量已设置）
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import engine, AsyncSessionLocal, Base
from app.models.models import KnowledgePoint, KnowledgeRelation

import app.models.models  # noqa: F401


# 数据目录在项目根目录下 (zx/code/data/curriculum)
# backend_dir 是 backend/ 目录，项目根目录是它的父目录
PROJECT_ROOT = os.path.dirname(backend_dir)
DATA_DIR = os.path.join(PROJECT_ROOT, "data", "curriculum")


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
    # 同时记录 subject，用于传递
    subject_from_data = knowledge_points[0].get("subject", "math") if knowledge_points else "math"

    # 第一遍: 插入所有顶层知识点和子知识点
    for kp in knowledge_points:
        parent = await _insert_point(db, kp, parent_id=None, subject=subject_from_data)
        title_to_id[kp["title"]] = parent.id

        # 插入子知识点
        for child in kp.get("children", []):
            # 子知识点继承父级 subject 和 grade（如果没有指定）
            if "subject" not in child:
                child["subject"] = kp.get("subject", subject_from_data)
            if "grade" not in child:
                child["grade"] = kp.get("grade", 1)
            child_point = await _insert_point(db, child, parent_id=parent.id, subject=subject_from_data)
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
            # Handle case where rel might be a string (legacy format) or dict
            if isinstance(rel, str):
                # If rel is just a string, treat it as the title with default type
                to_title = rel
                rel_type = "prerequisite"
                rel_weight = 1.0
                rel_description = None
            else:
                to_title = rel.get("to_title", "")
                rel_type = rel.get("type", "prerequisite")
                rel_weight = rel.get("weight", 1.0)
                rel_description = rel.get("description")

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
                relation_type=rel_type,
                weight=rel_weight,
                description=rel_description,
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
                # Handle case where rel might be a string (legacy format) or dict
                if isinstance(rel, str):
                    to_title = rel
                    rel_type = "prerequisite"
                    rel_weight = 1.0
                    rel_description = None
                else:
                    to_title = rel.get("to_title", "")
                    rel_type = rel.get("type", "prerequisite")
                    rel_weight = rel.get("weight", 1.0)
                    rel_description = rel.get("description")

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
                    relation_type=rel_type,
                    weight=rel_weight,
                    description=rel_description,
                )
                db.add(relation)
                relation_count += 1

    await db.commit()
    print(f"已创建 {relation_count} 个知识点关系")


async def _insert_point(db: AsyncSession, data: dict, parent_id: int | None, subject: str | None = None) -> KnowledgePoint:
    """插入单个知识点, 如果已存在 (相同 title+grade+subject+chapter) 则跳过"""
    # 使用更精确的判断条件，增加 chapter 字段
    existing = await db.execute(
        select(KnowledgePoint).where(
            KnowledgePoint.title == data["title"],
            KnowledgePoint.grade == data.get("grade", 1),
            KnowledgePoint.subject == data.get("subject", subject or "math"),
            KnowledgePoint.chapter == data.get("chapter"),
        )
    )
    point = existing.scalar_one_or_none()
    if point:
        return point

    point = KnowledgePoint(
        subject=data.get("subject", subject or "math"),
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
    # 显示帮助信息
    if len(sys.argv) > 1 and sys.argv[1] in ('-h', '--help', 'help'):
        print("""
知学 - 课纲知识点种子数据导入工具

用法:
    cd backend
    python -m app.scripts.seed_knowledge              # 导入所有科目
    python -m app.scripts.seed_knowledge math         # 只导入数学
    python -m app.scripts.seed_knowledge physics      # 只导入物理
    python -m app.scripts.seed_knowledge math,physics # 导入多个科目
    python -m app.scripts.seed_knowledge -h, --help   # 显示此帮助信息

支持的科目:
    math       数学
    physics    物理
    chinese    语文
    english    英语
    chemistry  化学
    biology    生物

数据目录: data/curriculum/<subject>/
""")
        return

    # 获取命令行参数
    target_subjects = None
    if len(sys.argv) > 1:
        # 支持逗号分隔或多个参数
        target_subjects = []
        for arg in sys.argv[1:]:
            target_subjects.extend([s.strip() for s in arg.split(',')])
        target_subjects = [s for s in target_subjects if s]  # 过滤空字符串

    print("=" * 50)
    print("知学 - 课纲知识点种子数据导入")
    if target_subjects:
        print(f"目标科目: {', '.join(target_subjects)}")
    else:
        print("目标科目: 所有科目")
    print("=" * 50)

    # 创建表
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # 扫描数据目录
    imported_count = 0
    for subject_dir in os.listdir(DATA_DIR):
        subject_path = os.path.join(DATA_DIR, subject_dir)
        if not os.path.isdir(subject_path):
            continue

        # 如果指定了科目，跳过不匹配的
        if target_subjects and subject_dir not in target_subjects:
            continue

        print(f"\n处理学科: {subject_dir}")
        for filename in os.listdir(subject_path):
            if filename.endswith(".json"):
                filepath = os.path.join(subject_path, filename)
                print(f"  导入文件: {filename}")
                async with AsyncSessionLocal() as db:
                    await load_seed_file(db, filepath)
                imported_count += 1

    print(f"\n导入完成! 共处理 {imported_count} 个文件")


if __name__ == "__main__":
    asyncio.run(main())
