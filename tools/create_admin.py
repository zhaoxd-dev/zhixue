"""
创建管理员账号脚本

用法:
    python tools/create_admin.py [username] [password]

默认创建: admin / admin123456
"""
import sys
import os
import asyncio
from pathlib import Path

# 添加 backend 到路径
project_root = Path(__file__).parent.parent
backend_dir = str(project_root / "backend")
sys.path.insert(0, backend_dir)

# 设置环境变量，指向 backend/.env
os.environ.setdefault("ENV_FILE", str(project_root / "backend" / ".env"))

from sqlalchemy import select
from app.core.database import AsyncSessionLocal, engine, Base
from app.core.security import get_password_hash
from app.models.models import User
import app.models.models  # noqa: F401


async def create_admin(username: str = "admin", password: str = "admin123456"):
    # 确保表存在
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        # 检查是否已存在
        result = await db.execute(select(User).where(User.username == username))
        existing = result.scalar_one_or_none()

        if existing:
            if existing.role == "admin":
                print(f"管理员 '{username}' 已存在, 无需创建")
                return
            # 升级为管理员
            existing.role = "admin"
            existing.is_active = True
            await db.commit()
            print(f"用户 '{username}' 已升级为管理员")
            return

        # 创建新管理员
        admin_user = User(
            username=username,
            password_hash=get_password_hash(password),
            role="admin",
            is_active=True,
        )
        db.add(admin_user)
        await db.commit()
        print(f"管理员账号创建成功: {username} / {password}")
        print("请及时修改默认密码!")


if __name__ == "__main__":
    args = sys.argv[1:]
    username = args[0] if len(args) > 0 else "admin"
    password = args[1] if len(args) > 1 else "admin123456"
    asyncio.run(create_admin(username, password))
