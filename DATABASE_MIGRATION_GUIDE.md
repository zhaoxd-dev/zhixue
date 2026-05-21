# 数据库迁移指南

## 问题描述

当添加新字段（如 `is_active`, `SystemSettings` 表）到数据库模型后，旧的数据库文件不包含这些字段，会导致以下错误：

```
sqlalchemy.exc.OperationalError: (sqlite3.OperationalError) no such column: users.is_active
```

## 解决方案

### 方案1：删除旧数据库（开发环境推荐）⭐

**适用场景：**
- 开发环境
- 测试数据可以丢弃
- 快速重建数据库

**步骤：**

```bash
# 1. 停止后端服务器（如果正在运行）
# Ctrl+C

# 2. 删除旧数据库
cd backend
rm zhixue_dev.db

# 3. 重新创建管理员账号（会自动创建所有表）
python -m app.scripts.create_admin

# 4. 启动后端服务器
python -m uvicorn app.main:app --reload --port 8000
```

**注意：**
- 创建管理员时可能会看到 `UnicodeEncodeError`，这是 Windows 控制台编码问题
- **不影响功能**，管理员账号已成功创建
- 默认账号：`admin / admin123456`

**验证：**
```bash
# 检查管理员账号
python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('SELECT username, role, is_active FROM users'); print(cursor.fetchall()); conn.close()"

# 输出应该是：[('admin', 'admin', 1)]
```

### 方案2：手动迁移（生产环境推荐）

**适用场景：**
- 生产环境
- 有重要数据不能丢失
- 需要保留现有用户和数据

**步骤：**

#### 2.1 使用 Alembic（推荐）

```bash
# 1. 安装 Alembic
pip install alembic

# 2. 初始化 Alembic
cd backend
alembic init alembic

# 3. 配置 alembic.ini
# 修改 sqlalchemy.url = sqlite:///./zhixue_dev.db

# 4. 生成迁移脚本
alembic revision --autogenerate -m "Add is_active and system_settings"

# 5. 应用迁移
alembic upgrade head
```

#### 2.2 手动 SQL（简单场景）

```bash
# 1. 备份数据库
cp zhixue_dev.db zhixue_dev.db.backup

# 2. 使用 SQLite 命令行
sqlite3 zhixue_dev.db

# 3. 添加缺失字段
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1;

# 4. 创建新表
CREATE TABLE system_settings (
    id INTEGER NOT NULL PRIMARY KEY,
    registration_enabled BOOLEAN NOT NULL DEFAULT 1,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);

# 5. 插入默认设置
INSERT INTO system_settings (id, registration_enabled) VALUES (1, 1);

# 6. 退出
.quit
```

### 方案3：使用迁移脚本（推荐用于团队）

创建 `backend/app/scripts/migrate_database.py`：

```python
import asyncio
from sqlalchemy import text
from app.core.database import engine, Base
from app.models.models import SystemSettings

async def migrate():
    async with engine.begin() as conn:
        # 检查 is_active 字段是否存在
        result = await conn.execute(text("PRAGMA table_info(users)"))
        columns = [row[1] for row in result]
        
        if 'is_active' not in columns:
            print("Adding is_active column to users table...")
            await conn.execute(text(
                "ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"
            ))
            print("✓ is_active column added")
        else:
            print("✓ is_active column already exists")
        
        # 检查 system_settings 表是否存在
        result = await conn.execute(text(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='system_settings'"
        ))
        if not result.fetchone():
            print("Creating system_settings table...")
            await conn.run_sync(Base.metadata.create_all)
            print("✓ system_settings table created")
        else:
            print("✓ system_settings table already exists")

if __name__ == "__main__":
    asyncio.run(migrate())
```

**使用：**
```bash
python -m app.scripts.migrate_database
```

## 验证迁移成功

### 1. 检查表结构

```bash
cd backend
python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('PRAGMA table_info(users)'); print('Users columns:', [row[1] for row in cursor.fetchall()]); cursor.execute('SELECT name FROM sqlite_master WHERE type=\"table\"'); print('Tables:', [row[0] for row in cursor.fetchall()]); conn.close()"
```

**预期输出：**
```
Users columns: ['id', 'username', 'email', 'password_hash', 'role', 'is_active', 'created_at']
Tables: ['users', 'children_profiles', 'knowledge_points', ..., 'system_settings']
```

### 2. 测试 API

```bash
# 启动服务器
python -m uvicorn app.main:app --reload --port 8000

# 测试登录
curl -X POST "http://localhost:8000/api/auth/login" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=admin&password=admin123456"

# 测试系统设置（需要替换 TOKEN）
curl -X GET "http://localhost:8000/api/admin/settings" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"
```

## 常见问题

### Q1: 创建管理员时出现 UnicodeEncodeError

**问题：**
```
UnicodeEncodeError: 'charmap' codec can't encode characters in position 0-8
```

**原因：** Windows 控制台默认使用 CP1252 编码，无法显示中文。

**解决：** 这个错误**不影响功能**，管理员账号已成功创建。可以通过以下方式验证：

```bash
python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('SELECT username, role FROM users WHERE role=\"admin\"'); print(cursor.fetchall()); conn.close()"
```

**永久解决：** 设置环境变量
```bash
# Windows PowerShell
$env:PYTHONIOENCODING="utf-8"

# Windows CMD
set PYTHONIOENCODING=utf-8

# 或在 .env 文件中添加
PYTHONIOENCODING=utf-8
```

### Q2: 如何在不丢失数据的情况下添加新字段？

使用 **方案2** 或 **方案3**，通过 `ALTER TABLE` 添加字段，并设置默认值。

### Q3: 如何回滚迁移？

**使用 Alembic：**
```bash
alembic downgrade -1  # 回滚一个版本
```

**手动回滚：**
```bash
# 恢复备份
cp zhixue_dev.db.backup zhixue_dev.db
```

### Q4: 生产环境推荐使用哪种方案？

推荐使用 **PostgreSQL + Alembic**：

1. **切换到 PostgreSQL**（更好的迁移支持）
2. **使用 Alembic** 管理所有迁移
3. **版本控制** 迁移脚本（提交到 Git）
4. **自动化部署** 时运行 `alembic upgrade head`

## 最佳实践

### 1. 开发环境

- ✅ 使用 SQLite
- ✅ 频繁删除重建数据库
- ✅ 使用种子数据脚本快速填充测试数据

### 2. 生产环境

- ✅ 使用 PostgreSQL
- ✅ 使用 Alembic 管理迁移
- ✅ 迁移前备份数据库
- ✅ 在测试环境先验证迁移
- ✅ 版本控制迁移脚本

### 3. 团队协作

- ✅ 所有数据库变更通过迁移脚本
- ✅ 迁移脚本提交到 Git
- ✅ 文档记录每次迁移的目的
- ✅ Code Review 包括迁移脚本

## 总结

**当前问题已解决：**
- ✅ 数据库已重建，包含所有新字段
- ✅ 管理员账号创建成功：`admin / admin123456`
- ✅ `system_settings` 表创建成功
- ✅ 注册锁定功能测试通过

**后续建议：**
1. 考虑引入 Alembic 进行数据库版本管理
2. 生产环境切换到 PostgreSQL
3. 创建自动化迁移脚本
4. 定期备份数据库

**快速命令参考：**
```bash
# 重建数据库（开发环境）
rm zhixue_dev.db && python -m app.scripts.create_admin

# 验证数据库
python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('SELECT username, role FROM users'); print(cursor.fetchall()); conn.close()"

# 启动服务器
python -m uvicorn app.main:app --reload --port 8000
```
