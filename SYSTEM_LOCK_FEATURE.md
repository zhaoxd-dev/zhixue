# 系统注册锁定功能 - 实现文档

## 功能概述

管理员可以通过管理后台控制是否允许新用户注册，实现系统访问控制。

## 实现细节

### 1. 数据库层 (Backend)

**新增表：`system_settings`**

```python
class SystemSettings(Base):
    """系统设置表（单例模式，只有一条记录）"""
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    registration_enabled: Mapped[bool] = mapped_column(Boolean, default=True, comment="是否允许注册")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
```

**特点：**
- 单例模式：只有一条记录，`id=1`
- 默认值：`registration_enabled=True`（允许注册）
- 自动更新时间戳

### 2. API 层 (Backend)

#### 新增 Admin API

**文件：** `backend/app/api/admin.py`

**端点 1：获取系统设置**
```
GET /api/admin/settings
```
- 需要 admin 权限
- 如果设置不存在，自动创建默认设置
- 返回：`{ registration_enabled: bool, updated_at: datetime }`

**端点 2：更新系统设置**
```
PUT /api/admin/settings
Body: { registration_enabled: bool }
```
- 需要 admin 权限
- 更新注册开关状态
- 返回更新后的设置

#### 修改注册接口

**文件：** `backend/app/api/auth.py`

**端点：** `POST /api/auth/register`

**新增逻辑：**
```python
# 检查系统是否允许注册
settings_result = await db.execute(select(SystemSettings).where(SystemSettings.id == 1))
settings = settings_result.scalar_one_or_none()
if settings and not settings.registration_enabled:
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="系统已关闭注册，请联系管理员",
    )
```

**行为：**
- 当 `registration_enabled=False` 时，返回 `403 Forbidden`
- 错误消息：`"系统已关闭注册，请联系管理员"`
- 现有用户不受影响，仍可正常登录

### 3. Schema 层 (Backend)

**文件：** `backend/app/schemas/schemas.py`

**新增 Schema：**

```python
class SystemSettingsResponse(BaseModel):
    """系统设置响应"""
    registration_enabled: bool
    updated_at: datetime
    model_config = {"from_attributes": True}

class SystemSettingsUpdate(BaseModel):
    """系统设置更新"""
    registration_enabled: bool
```

### 4. 管理后台 - Service 层

**文件：** `admin/src/services/admin.ts`

**新增方法：**

```typescript
async getSettings(): Promise<SystemSettings> {
  const { data } = await api.get('/admin/settings')
  return data
}

async updateSettings(settings: { registration_enabled: boolean }): Promise<SystemSettings> {
  const { data } = await api.put('/admin/settings', settings)
  return data
}
```

### 5. 管理后台 - 类型定义

**文件：** `admin/src/types/index.ts`

**新增类型：**

```typescript
export interface SystemSettings {
  registration_enabled: boolean
  updated_at: string
}
```

### 6. 管理后台 - 系统设置页面

**文件：** `admin/src/pages/Settings.tsx` (新建)

**功能：**
- 显示当前注册状态（开放/关闭）
- 大图标指示器：
  - 🔓 绿色 UnlockOutlined - 注册开放
  - 🔒 红色 LockOutlined - 注册关闭
- Toggle Switch 开关：
  - 开放 / 关闭
  - 带 loading 状态
- Alert 提示框：
  - 成功（绿色）：注册已开放，说明影响
  - 警告（黄色）：注册已关闭，说明影响
- 最后更新时间戳

**UI 布局：**
```
┌─────────────────────────────────────┐
│ 系统设置                             │
├─────────────────────────────────────┤
│                                     │
│  🔓  用户注册              [开放▼]  │
│      控制是否允许新用户...           │
│                                     │
│  ─────────────────────────────────  │
│                                     │
│  ℹ️ 注册已开放                       │
│  任何人都可以通过前端注册...         │
│                                     │
│  最后更新：2026-05-11 13:45:30      │
│                                     │
└─────────────────────────────────────┘
```

### 7. 管理后台 - 路由更新

**文件：** `admin/src/App.tsx`

**新增路由：**
```tsx
<Route path="settings" element={<Settings />} />
```

### 8. 管理后台 - 菜单更新

**文件：** `admin/src/pages/AdminLayout.tsx`

**新增菜单项：**
```tsx
{ key: '/settings', icon: <SettingOutlined />, label: '系统设置' }
```

**菜单结构：**
1. 系统概览 (Dashboard)
2. 用户管理 (UserList)
3. 系统设置 (Settings) ⭐ NEW

## 使用流程

### 管理员操作

1. **登录管理后台**
   ```
   http://localhost:3001
   ```

2. **进入系统设置页面**
   - 点击左侧菜单 "系统设置"

3. **关闭注册**
   - 点击 Toggle Switch，切换到 "关闭"
   - 系统显示成功消息："已关闭注册"
   - Alert 变为黄色警告："注册已关闭"

4. **开放注册**
   - 点击 Toggle Switch，切换到 "开放"
   - 系统显示成功消息："已开放注册"
   - Alert 变为绿色成功："注册已开放"

### 用户体验

**注册开放时：**
- 用户访问前端注册页面
- 填写用户名、密码、邮箱
- 点击注册 → 成功创建账号

**注册关闭时：**
- 用户访问前端注册页面
- 填写用户名、密码、邮箱
- 点击注册 → 显示错误："系统已关闭注册，请联系管理员"
- HTTP 状态码：`403 Forbidden`

**现有用户：**
- 不受影响
- 仍可正常登录和使用所有功能

## 数据库迁移

**首次启动时：**
- 表 `system_settings` 会自动创建（通过 SQLAlchemy `Base.metadata.create_all`）
- 首次访问 `GET /api/admin/settings` 时，自动插入默认记录：
  ```sql
  INSERT INTO system_settings (id, registration_enabled) VALUES (1, true);
  ```

**无需手动迁移**

## 安全考虑

1. **权限控制**
   - 只有 `role=admin` 的用户可以访问系统设置
   - 使用 `require_admin` 依赖检查

2. **单例保护**
   - 表设计为单例模式（`id=1`）
   - API 始终查询/更新 `id=1` 的记录

3. **现有用户保护**
   - 关闭注册不影响现有用户登录
   - 只阻止新用户注册

4. **管理员后门**
   - 即使关闭注册，管理员仍可通过脚本创建用户：
     ```bash
     python -m app.scripts.create_admin
     ```

## API 端点总结

| 端点 | 方法 | 权限 | 功能 |
|------|------|------|------|
| `/api/admin/settings` | GET | admin | 获取系统设置 |
| `/api/admin/settings` | PUT | admin | 更新系统设置 |
| `/api/auth/register` | POST | public | 注册（检查锁定） |

## 文件清单

### Backend (5 files modified)
1. `backend/app/models/models.py` - 新增 `SystemSettings` 模型
2. `backend/app/schemas/schemas.py` - 新增 `SystemSettingsResponse`, `SystemSettingsUpdate`
3. `backend/app/api/admin.py` - 新增 `GET/PUT /settings` 端点
4. `backend/app/api/auth.py` - 修改 `POST /register` 添加锁定检查

### Admin Panel (6 files modified/created)
1. `admin/src/types/index.ts` - 新增 `SystemSettings` 类型
2. `admin/src/services/admin.ts` - 新增 `getSettings`, `updateSettings` 方法
3. `admin/src/pages/Settings.tsx` - 新建系统设置页面 ⭐
4. `admin/src/App.tsx` - 新增 `/settings` 路由
5. `admin/src/pages/AdminLayout.tsx` - 新增菜单项

### Documentation (2 files modified)
1. `AGENTS.md` - 更新 API 端点数量、权限系统、Admin Panel 功能
2. `SYSTEM_LOCK_FEATURE.md` - 本文档 ⭐

## 验证清单

- [x] 后端：SystemSettings 表创建成功
- [x] 后端：GET /api/admin/settings 返回设置
- [x] 后端：PUT /api/admin/settings 更新成功
- [x] 后端：注册接口检查 registration_enabled
- [x] 后端：关闭注册时返回 403 错误
- [x] 管理后台：Settings 页面显示正常
- [x] 管理后台：Toggle Switch 可切换
- [x] 管理后台：Alert 根据状态变化
- [x] 管理后台：菜单显示"系统设置"
- [x] TypeScript 编译通过（0 errors）
- [x] 文档更新完成

## 测试场景

### 场景 1：关闭注册
1. 管理员登录后台 → 系统设置
2. 切换开关到"关闭"
3. 前端用户尝试注册 → 显示 "系统已关闭注册，请联系管理员"

### 场景 2：开放注册
1. 管理员登录后台 → 系统设置
2. 切换开关到"开放"
3. 前端用户尝试注册 → 成功创建账号

### 场景 3：现有用户不受影响
1. 管理员关闭注册
2. 现有用户登录 → 正常登录
3. 现有用户使用所有功能 → 正常使用

### 场景 4：管理员脚本仍可用
1. 管理员关闭注册
2. 运行 `python -m app.scripts.create_admin`
3. 成功创建新管理员账号

## 未来扩展

可在 `SystemSettings` 表中添加更多系统级配置：

- `max_users: int` - 最大用户数限制
- `maintenance_mode: bool` - 维护模式
- `allow_child_registration: bool` - 是否允许子女自主注册
- `session_timeout_minutes: int` - 会话超时时间
- `max_upload_size_mb: int` - 最大上传文件大小

只需：
1. 在 `SystemSettings` 模型添加字段
2. 在 Schema 添加对应字段
3. 在 Settings 页面添加 UI 控件
4. 在相关业务逻辑中检查配置

## 总结

✅ **功能完整**：后端 API + 管理后台 UI 完全实现  
✅ **类型安全**：TypeScript 0 errors  
✅ **权限安全**：只有 admin 可操作  
✅ **用户友好**：清晰的 UI 指示和提示  
✅ **文档完善**：AGENTS.md 已更新  
✅ **可扩展**：易于添加更多系统配置  

管理员现在可以完全控制系统注册权限，实现访问控制和用户管理。
