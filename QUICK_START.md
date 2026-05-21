# 知学 (ZhiXue) - 快速开始指南

## 📋 目录

1. [项目概述](#项目概述)
2. [快速启动（5分钟）](#快速启动5分钟)
3. [完整部署](#完整部署)
4. [移动端开发](#移动端开发)
5. [常用命令](#常用命令)

---

## 项目概述

**知学 (ZhiXue)** - K-12 AI 辅导学习平台

### 🎯 三端架构

| 端 | 技术栈 | 用户 | 端口 |
|---|---|---|---|
| **前端 Web** | React 19 + Vite + Ant Design | 家长 | 3000 |
| **管理后台** | React 19 + Vite + Ant Design | 管理员 | 3001 |
| **移动端 App** | React Native 0.76 + Paper | 学生 | - |
| **后端 API** | Python 3.14 + FastAPI | - | 8000 |

### ✨ 核心功能

- 🤖 **AI 辅导** - 多模型支持（Qwen/ZhiPu/DeepSeek/OpenAI/Anthropic/Volcengine）
- 📚 **知识图谱** - 力导向布局可视化，支持层级结构
- 📝 **作业解析** - OCR 识别 + AI 分析 + 渐进式提示
- 📖 **错题本** - 统计分析 + PDF 导出 + 知识点关联
- 🎯 **举一反三** - AI 生成练习题 + 自动批改
- 📊 **学习报告** - 数据聚合 + AI 评估
- 👥 **用户管理** - 三级权限（admin/parent/readonly）
- 🔒 **注册锁定** - 管理员可控制系统注册开关

---

## 快速启动（5分钟）

### 前提条件

- ✅ Python 3.14
- ✅ Node.js 18+
- ✅ Git

### 1. 克隆项目

```bash
git clone <repository-url>
cd knowledge
```

### 2. 启动后端

```bash
cd backend

# 安装依赖
pip install --only-binary :all: -r requirements.txt

# 创建管理员账号（会自动创建数据库）
python -m app.scripts.create_admin
# 默认账号：admin / admin123456

# 启动服务器
python -m uvicorn app.main:app --reload --port 8000
```

访问：http://localhost:8000/docs （API 文档）

### 3. 启动前端（新终端）

```bash
cd frontend

# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

访问：http://localhost:3000

### 4. 启动管理后台（新终端）

```bash
cd admin

# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

访问：http://localhost:3001  
登录：admin / admin123456

### 5. 测试功能

1. **注册普通用户**
   - 前端：http://localhost:3000
   - 点击"注册" → 填写信息 → 创建账号

2. **添加孩子档案**
   - 登录后 → 孩子档案 → 添加孩子

3. **体验 AI 辅导**
   - AI 辅导 → 新建会话 → 提问

4. **管理后台**
   - 访问：http://localhost:3001
   - 查看系统统计、用户管理、系统设置

---

## 完整部署

### 1. 数据库配置

#### 方式 A：SQLite（默认，开发环境）

```bash
# backend/.env
DATABASE_URL=sqlite+aiosqlite:///./zhixue_dev.db
```

自动创建，无需额外配置。

#### 方式 B：PostgreSQL（生产环境推荐）

```bash
# 启动 PostgreSQL + Redis
docker compose up -d

# backend/.env
DATABASE_URL=postgresql+asyncpg://zhixue:zhixue_dev_2024@localhost:5432/zhixue
```

### 2. AI 模型配置

编辑 `backend/.env`：

```bash
# 通义千问（默认）
QWEN_API_KEY=your_qwen_api_key
QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

# 智谱 AI
ZHIPU_API_KEY=your_zhipu_api_key

# DeepSeek
DEEPSEEK_API_KEY=your_deepseek_api_key

# OpenAI
OPENAI_API_KEY=your_openai_api_key

# Anthropic Claude
ANTHROPIC_API_KEY=your_anthropic_api_key

# 火山引擎
VOLCENGINE_API_KEY=your_volcengine_api_key
```

**模型选择：**
- 前端：模型管理 → 选择默认模型
- 支持 30+ 模型，自动多模态回退

### 3. 导入知识点数据（可选）

```bash
cd backend
python -m app.scripts.seed_knowledge
```

导入 K-12 课程知识点（数学、语文、英语等）。

### 4. 生产环境构建

#### 前端

```bash
cd frontend
npm run build
# 输出：dist/

# 部署到 Nginx/Apache
# 或使用 serve
npx serve -s dist -p 3000
```

#### 管理后台

```bash
cd admin
npm run build
# 输出：dist/

npx serve -s dist -p 3001
```

#### 后端

```bash
cd backend

# 使用 Gunicorn + Uvicorn
pip install gunicorn
gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000

# 或使用 Supervisor 守护进程
```

---

## 移动端开发

### 环境准备

**必需：**
- Node.js 18+
- JDK 17
- Android Studio + Android SDK
- Xcode（macOS，iOS 开发）

详细步骤参见：`MOBILE_APP_BUILD_GUIDE.md`

### 快速开始

```bash
cd mobile

# 安装依赖
npm install --legacy-peer-deps

# 配置 API 地址（真机测试需要）
# 编辑 src/services/api.ts
# 修改为电脑的局域网 IP：http://192.168.x.x:8000/api

# 启动 Metro
npm start

# 运行 Android（新终端）
npm run android

# 运行 iOS（macOS，新终端）
npm run ios
```

### 生成 APK

```bash
cd mobile/android

# Debug 版本
gradlew assembleDebug
# 输出：android/app/build/outputs/apk/debug/app-debug.apk

# Release 版本（需要配置签名）
gradlew assembleRelease
# 输出：android/app/build/outputs/apk/release/app-release.apk
```

---

## 常用命令

### 后端

```bash
# 启动开发服务器
python -m uvicorn app.main:app --reload --port 8000

# 创建管理员
python -m app.scripts.create_admin

# 导入知识点数据
python -m app.scripts.seed_knowledge

# 重建数据库（开发环境）
rm zhixue_dev.db && python -m app.scripts.create_admin

# 验证路由
python -c "from app.main import app; routes = [r.path for r in app.routes]; print(f'Total: {len(routes)}'); [print(r) for r in sorted(routes) if '/api/' in r]"
```

### 前端

```bash
# 开发
npm run dev

# 构建
npm run build

# 类型检查
npx tsc --noEmit

# 预览构建
npm run preview
```

### 管理后台

```bash
# 开发
npm run dev

# 构建
npm run build

# 类型检查
npx tsc --noEmit
```

### 移动端

```bash
# 安装依赖
npm install --legacy-peer-deps

# 启动 Metro
npm start

# 运行 Android
npm run android

# 运行 iOS
npm run ios

# 类型检查
npx tsc --noEmit

# 清除缓存
npm start -- --reset-cache

# 生成 APK
cd android && gradlew assembleDebug
```

### Docker

```bash
# 启动 PostgreSQL + Redis
docker compose up -d

# 停止
docker compose down

# 停止并删除数据
docker compose down -v

# 查看日志
docker compose logs -f
```

---

## 📚 文档索引

### 核心文档

- **AGENTS.md** - 项目规则和约定（必读）
- **README.md** - 项目介绍
- **QUICK_START.md** - 本文档

### 功能文档

- **SYSTEM_LOCK_FEATURE.md** - 注册锁定功能说明
- **MOBILE_APP_SUMMARY.md** - 移动端实现总结
- **MOBILE_APP_BUILD_GUIDE.md** - 移动端编译和调试指南（详细）
- **DATABASE_MIGRATION_GUIDE.md** - 数据库迁移指南

### 技术文档

- **FORCE_DIRECTED_LAYOUT.md** - 力导向布局算法
- **KNOWLEDGE_HIERARCHY.md** - 知识图谱层级管理
- **KNOWLEDGE_NAVIGATION.md** - 双向导航实现
- **LAYOUT_OPTIMIZATION.md** - 布局参数优化

### 修复记录

- **FIX_*.md** - 各种 bug 修复记录

---

## 🔧 故障排查

### 后端启动失败

**问题：** `no such column: users.is_active`

**解决：**
```bash
cd backend
rm zhixue_dev.db
python -m app.scripts.create_admin
```

参见：`DATABASE_MIGRATION_GUIDE.md`

### 前端无法连接后端

**检查：**
1. 后端是否启动？访问 http://localhost:8000/docs
2. 防火墙是否阻止？
3. 代理配置是否正确？（`vite.config.ts`）

### 移动端无法连接后端

**检查：**
1. API 地址是否正确？
   - 模拟器：`http://10.0.2.2:8000/api` (Android)
   - 真机：`http://192.168.x.x:8000/api`（电脑 IP）
2. 后端是否监听 `0.0.0.0`？
   ```bash
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
3. 手机和电脑是否在同一网络？

### 管理员无法登录

**检查：**
1. 账号是否创建？
   ```bash
   python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('SELECT username, role FROM users'); print(cursor.fetchall()); conn.close()"
   ```
2. 密码是否正确？默认 `admin123456`
3. 角色是否为 `admin`？

### TypeScript 编译错误

**解决：**
```bash
# 前端
cd frontend
npx tsc --noEmit

# 管理后台
cd admin
npx tsc --noEmit

# 移动端
cd mobile
npx tsc --noEmit
```

查看具体错误信息并修复。

---

## 🎯 开发工作流

### 日常开发

```bash
# 1. 启动后端（终端1）
cd backend
python -m uvicorn app.main:app --reload --port 8000

# 2. 启动前端（终端2）
cd frontend
npm run dev

# 3. 启动管理后台（终端3）
cd admin
npm run dev

# 4. 修改代码，自动热重载

# 5. 提交代码
git add .
git commit -m "feat: 添加新功能"
git push
```

### 功能开发流程

1. **后端 API**
   - 添加路由：`backend/app/api/xxx.py`
   - 添加模型：`backend/app/models/models.py`
   - 添加 Schema：`backend/app/schemas/schemas.py`
   - 测试：访问 http://localhost:8000/docs

2. **前端页面**
   - 添加页面：`frontend/src/pages/Xxx/`
   - 添加服务：`frontend/src/services/xxxService.ts`
   - 添加路由：`frontend/src/App.tsx`
   - 测试：访问 http://localhost:3000

3. **移动端页面**
   - 添加页面：`mobile/src/screens/Xxx/`
   - 添加服务：`mobile/src/services/xxx.ts`
   - 添加路由：`mobile/src/navigation/MainTabs.tsx`
   - 测试：`npm run android`

### 发布流程

1. **更新版本号**
   ```bash
   # frontend/package.json
   "version": "1.0.0"
   
   # admin/package.json
   "version": "1.0.0"
   
   # mobile/android/app/build.gradle
   versionCode 1
   versionName "1.0.0"
   ```

2. **构建前端**
   ```bash
   cd frontend && npm run build
   cd admin && npm run build
   ```

3. **生成移动端 APK**
   ```bash
   cd mobile/android
   gradlew assembleRelease
   ```

4. **部署后端**
   ```bash
   # 使用 Gunicorn
   gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000
   ```

5. **更新文档**
   - 更新 AGENTS.md
   - 更新 CHANGELOG.md
   - 提交 Git

---

## 🌟 最佳实践

### 代码规范

- ✅ 使用 TypeScript 严格模式
- ✅ 遵循 ESLint 规则
- ✅ 使用 Prettier 格式化
- ✅ 编写有意义的提交信息

### 安全规范

- ✅ 不要提交 `.env` 文件
- ✅ 不要提交 API 密钥
- ✅ 使用环境变量管理敏感信息
- ✅ 定期更新依赖包

### 性能优化

- ✅ 使用 React.memo 优化组件
- ✅ 使用 useMemo/useCallback 优化计算
- ✅ 懒加载路由和组件
- ✅ 优化图片大小和格式

### 测试规范

- ✅ 手动测试所有功能
- ✅ 测试不同浏览器兼容性
- ✅ 测试移动端响应式布局
- ✅ 测试 API 错误处理

---

## 📞 获取帮助

### 文档

- 查看 `AGENTS.md` 了解项目规则
- 查看 `MOBILE_APP_BUILD_GUIDE.md` 了解移动端开发
- 查看 `DATABASE_MIGRATION_GUIDE.md` 了解数据库迁移

### 常见问题

- 查看各文档的"常见问题"章节
- 搜索 GitHub Issues
- 查看 Stack Overflow

### 社区

- React Native 中文网：https://reactnative.cn/
- FastAPI 文档：https://fastapi.tiangolo.com/zh/
- Ant Design 文档：https://ant.design/

---

## ✅ 检查清单

### 首次运行

- [ ] Python 3.14 已安装
- [ ] Node.js 18+ 已安装
- [ ] 后端依赖已安装
- [ ] 前端依赖已安装
- [ ] 管理后台依赖已安装
- [ ] 管理员账号已创建
- [ ] 后端服务已启动
- [ ] 前端服务已启动
- [ ] 管理后台已启动
- [ ] 可以正常登录

### 移动端开发

- [ ] JDK 17 已安装
- [ ] Android Studio 已安装
- [ ] Android SDK 已配置
- [ ] 环境变量已设置
- [ ] 移动端依赖已安装
- [ ] API 地址已配置
- [ ] 模拟器或真机已连接
- [ ] App 可以正常运行

### 生产部署

- [ ] 数据库已配置（PostgreSQL）
- [ ] AI 模型 API Key 已配置
- [ ] 前端已构建
- [ ] 管理后台已构建
- [ ] 后端使用 Gunicorn 运行
- [ ] Nginx 反向代理已配置
- [ ] SSL 证书已配置
- [ ] 防火墙规则已设置
- [ ] 备份策略已制定

---

## 🎉 开始使用

现在你已经了解了知学平台的完整架构和开发流程，可以开始使用了！

**推荐顺序：**

1. ✅ 按照"快速启动"运行项目
2. ✅ 体验所有功能
3. ✅ 阅读 `AGENTS.md` 了解详细规则
4. ✅ 如需移动端开发，阅读 `MOBILE_APP_BUILD_GUIDE.md`
5. ✅ 开始你的开发之旅！

祝你使用愉快！🚀
