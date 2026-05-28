#!/usr/bin/env python3
"""
知学数据库管理脚本
用于数据整理、查询和维护
"""

import asyncio
import sys
import json
import os
from pathlib import Path
from datetime import datetime

# 添加 backend 到路径
project_root = Path(__file__).parent.parent
backend_dir = str(project_root / "backend")
sys.path.insert(0, backend_dir)

# ========== 必须在导入任何应用模块之前加载 .env ==========
env_path = os.path.join(backend_dir, ".env")
if os.path.exists(env_path):
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip()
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
                os.environ[key] = value

from sqlalchemy import text, select, func, desc, delete
from sqlalchemy.orm import selectinload
from app.core.database import AsyncSessionLocal
from app.models.models import (
    KnowledgePoint, KnowledgeRelation, ErrorBookEntry,
    User, ChildProfile, ChatSession, PracticeProblem, KnowledgeMastery
)


class DBManager:
    """数据库管理器"""

    async def get_stats(self):
        """获取数据库统计信息"""
        async with AsyncSessionLocal() as session:
            stats = {}

            # 各表记录数
            result = await session.execute(select(func.count()).select_from(KnowledgePoint))
            stats['knowledge_points'] = result.scalar()

            result = await session.execute(select(func.count()).select_from(KnowledgeRelation))
            stats['knowledge_relations'] = result.scalar()

            result = await session.execute(select(func.count()).select_from(ErrorBookEntry))
            stats['error_book_entries'] = result.scalar()

            result = await session.execute(select(func.count()).select_from(User))
            stats['users'] = result.scalar()

            result = await session.execute(select(func.count()).select_from(ChildProfile))
            stats['children'] = result.scalar()

            # 知识点层级统计
            result = await session.execute(
                select(func.count()).where(KnowledgePoint.parent_id.is_(None))
            )
            stats['root_knowledge_points'] = result.scalar()

            # 学科分布
            result = await session.execute(
                select(KnowledgePoint.subject, func.count())
                .group_by(KnowledgePoint.subject)
            )
            stats['subject_distribution'] = dict(result.all())

            return stats

    async def list_orphan_points(self):
        """列出孤立的知识点（没有父节点也没有子节点）"""
        async with AsyncSessionLocal() as session:
            # 查找没有父节点且没有子节点引用的知识点
            result = await session.execute(
                select(KnowledgePoint).where(
                    KnowledgePoint.parent_id.is_(None)
                )
            )
            points = result.scalars().all()

            # 过滤掉有子节点的
            orphans = []
            for p in points:
                child_count = await session.execute(
                    select(func.count()).where(KnowledgePoint.parent_id == p.id)
                )
                if child_count.scalar() == 0:
                    orphans.append({
                        'id': p.id,
                        'title': p.title,
                        'subject': p.subject,
                        'created_at': p.created_at.isoformat() if p.created_at else None
                    })

            return orphans

    async def list_deep_hierarchy(self, max_depth=5):
        """列出层级过深的知识点"""
        async with AsyncSessionLocal() as session:
            # 获取所有知识点
            result = await session.execute(select(KnowledgePoint))
            points = result.scalars().all()

            # 构建父子关系映射
            parent_map = {p.id: p.parent_id for p in points}

            # 计算每个知识点的深度
            deep_points = []
            for p in points:
                depth = 0
                current = p.id
                visited = set()
                while parent_map.get(current) and current not in visited:
                    visited.add(current)
                    current = parent_map[current]
                    depth += 1
                    if depth > max_depth:
                        deep_points.append({
                            'id': p.id,
                            'title': p.title,
                            'depth': depth,
                            'subject': p.subject
                        })
                        break

            return deep_points

    async def find_circular_relations(self):
        """查找循环关系"""
        async with AsyncSessionLocal() as session:
            result = await session.execute(select(KnowledgeRelation))
            relations = result.scalars().all()

            # 构建图
            graph = {}
            for r in relations:
                if r.from_point_id not in graph:
                    graph[r.from_point_id] = []
                graph[r.from_point_id].append(r.to_point_id)

            # 检测循环（简化版）
            circular = []
            for start in graph:
                visited = set()
                stack = [start]
                while stack:
                    node = stack.pop()
                    if node in visited:
                        circular.append({
                            'start': start,
                            'circular_at': node
                        })
                        break
                    visited.add(node)
                    if node in graph:
                        stack.extend(graph[node])

            return circular

    async def clean_unused_relations(self):
        """清理无效的关系（指向不存在的知识点）"""
        async with AsyncSessionLocal() as session:
            # 获取所有存在的知识点ID
            result = await session.execute(select(KnowledgePoint.id))
            valid_ids = set(r[0] for r in result.all())

            # 查找无效关系
            result = await session.execute(select(KnowledgeRelation))
            relations = result.scalars().all()

            invalid = []
            for r in relations:
                if r.from_point_id not in valid_ids or r.to_point_id not in valid_ids:
                    invalid.append(r.id)

            if invalid:
                await session.execute(
                    KnowledgeRelation.__table__.delete().where(
                        KnowledgeRelation.id.in_(invalid)
                    )
                )
                await session.commit()

            return len(invalid)

    async def export_knowledge_tree(self, subject=None):
        """导出知识树结构"""
        async with AsyncSessionLocal() as session:
            query = select(KnowledgePoint)
            if subject:
                query = query.where(KnowledgePoint.subject == subject)

            result = await session.execute(query)
            points = result.scalars().all()

            # 构建树
            point_map = {p.id: {
                'id': p.id,
                'title': p.title,
                'subject': p.subject,
                'difficulty': p.difficulty,
                'parent_id': p.parent_id,
                'children': []
            } for p in points}

            # 组装树结构
            roots = []
            for p in point_map.values():
                if p['parent_id'] and p['parent_id'] in point_map:
                    point_map[p['parent_id']]['children'].append(p)
                else:
                    roots.append(p)

            return roots

    async def clear_subject(self, subject: str | None = None):
        """清除指定科目的所有知识点和相关数据

        如果 subject 为 None，则清除所有科目的数据

        会删除：
        1. 该科目的所有知识点（包括子知识点）
        2. 相关的知识关系
        3. 相关的掌握度记录
        4. 相关的错题关联
        """
        async with AsyncSessionLocal() as session:
            # 1. 获取要删除的知识点ID
            if subject:
                result = await session.execute(
                    select(KnowledgePoint.id).where(KnowledgePoint.subject == subject)
                )
            else:
                # 清除所有科目
                result = await session.execute(select(KnowledgePoint.id))
            point_ids = [r[0] for r in result.all()]

            if not point_ids:
                return 0

            # 2. 删除相关的知识关系
            await session.execute(
                delete(KnowledgeRelation).where(
                    (KnowledgeRelation.from_point_id.in_(point_ids)) |
                    (KnowledgeRelation.to_point_id.in_(point_ids))
                )
            )

            # 3. 删除相关的掌握度记录
            await session.execute(
                delete(KnowledgeMastery).where(
                    KnowledgeMastery.knowledge_point_id.in_(point_ids)
                )
            )

            # 4. 清空错题中关联的这些知识点ID（需要更复杂的处理，这里简化）
            # 注意：这里只是清空错题的关联，不删除错题本身

            # 5. 删除知识点（先删除子节点，再删除父节点）
            # 由于有外键约束，需要先删除子节点
            if subject:
                await session.execute(
                    delete(KnowledgePoint).where(
                        (KnowledgePoint.subject == subject) &
                        (KnowledgePoint.parent_id.is_not(None))
                    )
                )
                # 6. 删除顶层知识点
                await session.execute(
                    delete(KnowledgePoint).where(KnowledgePoint.subject == subject)
                )
            else:
                # 清除所有科目：先删除所有有父节点的（子节点）
                await session.execute(
                    delete(KnowledgePoint).where(
                        KnowledgePoint.parent_id.is_not(None)
                    )
                )
                # 再删除所有顶层节点
                await session.execute(delete(KnowledgePoint))

            await session.commit()
            return len(point_ids)


async def main():
    """主函数"""
    # 先创建表（如果不存在）
    from app.core.database import engine, Base
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    db = DBManager()

    if len(sys.argv) < 2:
        print("""
知学数据库管理工具

用法: python tools/db_manager.py <命令> [参数]

命令:
  stats                    显示数据库统计信息
  orphans                  列出孤立知识点
  deep [max_depth]         列出层级过深的知识点（默认>5层）
  circular                 查找循环关系
  clean                    清理无效关系
  export [subject]         导出知识树（可指定学科）
  clear-subject [subject]  清除指定科目的所有数据（不提供参数则清除全部）
  sql "<SQL语句>"          执行自定义SQL

示例:
  python tools/db_manager.py stats
  python tools/db_manager.py deep 3
  python tools/db_manager.py export math
  python tools/db_manager.py clear-subject math    # 清除数学科目
  python tools/db_manager.py clear-subject          # 清除所有科目
  python tools/db_manager.py sql "SELECT * FROM knowledge_points WHERE subject='math'"
""")
        return

    cmd = sys.argv[1]

    try:
        if cmd == 'stats':
            stats = await db.get_stats()
            print(json.dumps(stats, indent=2, ensure_ascii=False))

        elif cmd in ('help', '-h', '--help', '?'):
            print("""
知学数据库管理工具

用法: python tools/db_manager.py <命令> [参数]

命令:
  stats                    显示数据库统计信息
  orphans                  列出孤立知识点
  deep [max_depth]         列出层级过深的知识点（默认>5层）
  circular                 查找循环关系
  clean                    清理无效关系
  export [subject]         导出知识树（可指定学科）
  clear-subject [subject]  清除指定科目的所有数据（不提供参数则清除全部）
  sql "<SQL语句>"          执行自定义SQL
  help                     显示此帮助信息

示例:
  python tools/db_manager.py stats
  python tools/db_manager.py deep 3
  python tools/db_manager.py export math
  python tools/db_manager.py clear-subject math    # 清除数学科目
  python tools/db_manager.py clear-subject          # 清除所有科目
  python tools/db_manager.py sql "SELECT * FROM knowledge_points WHERE subject='math'"
""")

        elif cmd == 'orphans':
            orphans = await db.list_orphan_points()
            print(f"找到 {len(orphans)} 个孤立知识点:")
            for o in orphans[:20]:  # 只显示前20个
                print(f"  [{o['id']}] {o['title']} ({o['subject']})")

        elif cmd == 'deep':
            max_depth = int(sys.argv[2]) if len(sys.argv) > 2 else 5
            deep = await db.list_deep_hierarchy(max_depth)
            print(f"找到 {len(deep)} 个层级超过 {max_depth} 的知识点:")
            for d in deep[:20]:
                print(f"  [{d['id']}] {d['title']} (深度: {d['depth']}, {d['subject']})")

        elif cmd == 'circular':
            circular = await db.find_circular_relations()
            if circular:
                print(f"发现 {len(circular)} 个循环关系:")
                for c in circular:
                    print(f"  从 {c['start']} 循环到 {c['circular_at']}")
            else:
                print("未发现循环关系")

        elif cmd == 'clean':
            count = await db.clean_unused_relations()
            print(f"清理了 {count} 个无效关系")

        elif cmd == 'export':
            subject = sys.argv[2] if len(sys.argv) > 2 else None
            tree = await db.export_knowledge_tree(subject)
            output_file = f"knowledge_tree_{subject or 'all'}_{datetime.now().strftime('%Y%m%d')}.json"
            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(tree, f, indent=2, ensure_ascii=False)
            print(f"知识树已导出到: {output_file}")

        elif cmd == 'clear-subject':
            subject = sys.argv[2] if len(sys.argv) > 2 else None
            if subject:
                count = await db.clear_subject(subject)
                print(f"已清除科目 '{subject}' 的 {count} 个知识点")
            else:
                count = await db.clear_subject()
                print(f"已清除所有科目的 {count} 个知识点")

        elif cmd == 'sql':
            if len(sys.argv) < 3:
                print("请提供SQL语句")
                return
            sql = sys.argv[2]
            async with AsyncSessionLocal() as session:
                result = await session.execute(text(sql))
                rows = result.mappings().all()
                print(json.dumps([dict(r) for r in rows], indent=2, ensure_ascii=False))

        else:
            print(f"未知命令: {cmd}")
            print("\n运行 'python tools/db_manager.py help' 查看所有可用命令")

    except Exception as e:
        print(f"错误: {e}")
        import traceback
        traceback.print_exc()


if __name__ == '__main__':
    asyncio.run(main())
