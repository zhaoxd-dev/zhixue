# ZhiXue (知学) - 智能学习辅导系统

一个面向 K-12 学生的智能学习辅导 App，通过知识图谱和 AI 大模型辅助孩子建立系统的知识体系。

## 核心功能

- **知识体系管理** - 根据年级自动构建课纲知识图谱，可视化展示知识点和关联关系
- **学习记录** - 支持文字、照片、视频记录课堂笔记和学习内容
- **AI 智能辅导** - 基于知识框架的引导式问答，支持多模型切换，SSE 流式输出
- **作业解析** - 拍照识别题目，OCR + AI 分析解题步骤，渐进式提示（最多5步）
- **错题本** - 自动收录错题，薄弱知识点统计，批量操作，PDF 导出
- **举一反三** - 基于错题 AI 生成相似练习题，孩子作答后 AI 批改评分
- **学习报告** - 周/月报告，活动趋势图表，各科掌握度雷达图，AI 综合评语
- **心得体会** - 针对知识点或错题记录学习心得，知识图谱中可展开查看

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 19 + TypeScript 6 + Vite 8 + Ant Design 6.x + Ant Design Charts + React Flow |
| 后端 | Python 3.14 + FastAPI + SQLAlchemy 2.0 (async) |
| 数据库 | SQLite (本地开发) / PostgreSQL 16 + Redis 7 (Docker) |
| AI | 多模型架构：通义千问 Qwen / 智谱 ZhiPu / DeepSeek / OpenAI / Anthropic / 火山方舟 (6 家供应商, 30+ 模型, 支持自定义) |
| PDF | fpdf2 (错题本导出) |

## 快速启动

### 1. 配置数据库

**方式 A：SQLite（推荐本地开发，无需 Docker）**

默认已配置，`backend/.env` 中：
```env
DATABASE_URL=sqlite+aiosqlite:///./zhixue_dev.db
```
首次启动后端时自动创建表。如需额外安装：`pip install --only-binary :all: aiosqlite`

**方式 B：PostgreSQL + Redis（via Docker）**
```bash
docker compose up -d
```
更新 `backend/.env`：
```env
DATABASE_URL=postgresql+asyncpg://zhixue:zhixue_dev_2024@localhost:5432/zhixue
```

### 2. 配置 AI 模型

在 `backend/.env` 中配置至少一个 AI 服务的 API Key：

```env
DASHSCOPE_API_KEY=sk-xxx        # 通义千问
ZHIPU_API_KEY=xxx               # 智谱 GLM
DEEPSEEK_API_KEY=sk-xxx         # DeepSeek
OPENAI_API_KEY=sk-xxx           # OpenAI
OPENAI_API_BASE=https://...     # OpenAI 自定义 base URL (可选)
ANTHROPIC_API_KEY=sk-ant-xxx    # Anthropic
VOLCENGINE_API_KEY=xxx          # 火山方舟 / 豆包
DEFAULT_MODEL_ID=volcengine:glm-5.1  # 可选，默认模型
```

> **火山方舟 Coding Plan 端点兼容性：** `/api/coding/v3/` 端点仅支持部分模型（glm-5.1、Claude 等），不支持 doubao/deepseek/qwen/gpt 系列。详见 [火山方舟文档](https://www.volcengine.com/docs/82379/1925114)。

**自定义模型列表（可选）：** 每个 provider 有内置默认模型，设置 `{PROVIDER}_MODELS` 可覆盖：
```env
# 逗号分隔的模型 ID，多模态模型加 * 后缀
VOLCENGINE_MODELS=doubao-1.5-pro-32k,doubao-vision-pro-32k*
DEEPSEEK_MODELS=deepseek-chat,deepseek-reasoner,deepseek-coder
```

> 如果不配置 API Key，AI 功能（辅导、作业分析等）会返回 mock 数据，其他功能（注册、登录、知识图谱等）正常使用。

### 3. 启动后端

```bash
cd backend
pip install --only-binary :all: -r requirements.txt

# Windows 需要设置编码（否则中文输出报错）
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge    # 导入课纲知识点 (首次)
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000
```

后端 API 文档: http://localhost:8000/docs

### 4. 启动前端

```bash
cd frontend
npm install
npm run dev
```

前端访问: http://localhost:3000（端口被占用时自动递增到 3001+）

## 项目结构

```
knowledge/
├── frontend/                        # React 前端
│   ├── src/
│   │   ├── pages/                   # 页面组件 (10 个)
│   │   │   ├── Dashboard/           # 学习概览
│   │   │   ├── Knowledge/           # 知识体系 (图谱可视化)
│   │   │   ├── Learning/            # 学习记录
│   │   │   ├── Tutor/               # AI 辅导 (聊天界面)
│   │   │   ├── Homework/            # 作业解析
│   │   │   ├── ErrorBook/           # 错题本
│   │   │   ├── Practice/            # 举一反三 (练习题)
│   │   │   ├── Report/              # 学习报告 (图表)
│   │   │   ├── Profile/             # 孩子档案
│   │   │   └── Login/               # 登录注册
│   │   ├── layouts/                 # 布局组件 (侧边栏菜单)
│   │   ├── components/              # 通用组件
│   │   ├── services/                # API 调用层 (12 个 service)
│   │   ├── stores/                  # Zustand 状态管理
│   │   └── types/                   # TypeScript 类型定义 (55+ types)
│   └── package.json
├── backend/                         # Python 后端
│   ├── app/
│   │   ├── api/                     # API 路由 (12 个 router)
│   │   │   ├── auth.py              # 认证 (注册/登录/JWT)
│   │   │   ├── children.py          # 子女档案 CRUD
│   │   │   ├── knowledge.py         # 知识图谱
│   │   │   ├── upload.py            # 文件上传
│   │   │   ├── learning.py          # 学习记录
│   │   │   ├── tutor.py             # AI 辅导 (SSE 流式)
│   │   │   ├── models.py            # 模型列表
│   │   │   ├── homework.py          # 作业解析
│   │   │   ├── errorbook.py         # 错题本
│   │   │   ├── practice.py          # 练习题 (举一反三)
│   │   │   ├── report.py            # 学习报告
│   │   │   └── notes.py             # 心得体会
│   │   ├── models/models.py         # SQLAlchemy 数据模型 (12 个)
│   │   ├── services/                # 业务逻辑 (6 个 service)
│   │   │   ├── ai_service.py        # AI 服务 (兼容层)
│   │   │   ├── llm_provider.py      # 多模型抽象层 (6 家供应商, 30+ 模型, 支持自定义)
│   │   │   ├── rag_service.py       # RAG 检索增强
│   │   │   ├── homework_service.py  # OCR + 作业分析
│   │   │   ├── practice_service.py  # 练习题生成 + AI 批改
│   │   │   └── report_service.py    # 学习报告数据聚合
│   │   ├── core/                    # 配置、数据库、安全
│   │   │   ├── config.py            # Pydantic Settings
│   │   │   ├── database.py          # SQLAlchemy async engine
│   │   │   └── security.py          # JWT + bcrypt
│   │   └── scripts/                 # 脚本
│   │       └── seed_knowledge.py    # 课纲种子数据导入
│   └── requirements.txt
├── data/curriculum/                 # 课纲知识点种子数据
│   └── math/seed_data.json          # 数学 K-12 (94 个知识点, 187 个关系)
├── docker-compose.yml               # PostgreSQL + Redis (可选)
├── AGENTS.md                        # 项目规则 + 排错指南
└── README.md
```

## API 概览 (12 routers, 62 API endpoints)

### 认证 (`/api/auth`) - 3 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/auth/register` | 注册 |
| POST | `/api/auth/login` | 登录 (返回 JWT) |
| GET | `/api/auth/me` | 当前用户信息 |

### 子女档案 (`/api/children`) - 5 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/children/` | 创建子女档案 |
| GET | `/api/children/` | 列表 |
| GET | `/api/children/{id}` | 详情 |
| PUT | `/api/children/{id}` | 更新 |
| DELETE | `/api/children/{id}` | 删除 |

### 知识图谱 (`/api/knowledge`) - 11 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/knowledge/points` | 创建知识点 |
| GET | `/api/knowledge/points` | 知识点列表 (支持 subject/grade/chapter 过滤) |
| GET | `/api/knowledge/points/{id}` | 知识点详情 (含子节点) |
| PUT | `/api/knowledge/points/{id}` | 更新知识点 |
| DELETE | `/api/knowledge/points/{id}` | 删除知识点 |
| GET | `/api/knowledge/graph/{child_id}` | 知识图谱数据 (含掌握度渲染) |
| GET | `/api/knowledge/relations` | 知识点关系列表 |
| POST | `/api/knowledge/relations` | 创建知识点关系 |
| DELETE | `/api/knowledge/relations/{id}` | 删除知识点关系 |
| PUT | `/api/knowledge/mastery` | 更新掌握度 |
| GET | `/api/knowledge/mastery/{child_id}` | 掌握度列表 |

### 文件上传 (`/api/upload`) - 2 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/upload/image` | 上传图片 |
| POST | `/api/upload/video` | 上传视频 |

### 学习记录 (`/api/learning`) - 6 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/learning/` | 创建学习记录 |
| GET | `/api/learning/` | 列表 (支持 record_type 过滤) |
| GET | `/api/learning/{id}` | 详情 |
| PUT | `/api/learning/{id}` | 更新 |
| DELETE | `/api/learning/{id}` | 删除 |
| POST | `/api/learning/extract-knowledge` | AI 提取知识点 |

### AI 辅导 (`/api/tutor`) - 6 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/tutor/sessions` | 创建聊天会话 |
| GET | `/api/tutor/sessions` | 会话列表 |
| GET | `/api/tutor/sessions/{id}` | 会话详情 (含消息) |
| DELETE | `/api/tutor/sessions/{id}` | 删除会话 |
| POST | `/api/tutor/chat` | 发送消息 (非流式) |
| POST | `/api/tutor/chat/stream` | SSE 流式对话 |

### 模型管理 (`/api/models`) - 1 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/api/models/` | 获取可用 AI 模型列表 |

### 作业解析 (`/api/homework`) - 8 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/homework/` | 创建作业条目 (拍照上传) |
| GET | `/api/homework/` | 列表 (支持 status/subject 过滤) |
| GET | `/api/homework/{id}` | 详情 |
| DELETE | `/api/homework/{id}` | 删除 |
| POST | `/api/homework/{id}/analyze` | AI 分析题目 (OCR + 解析) |
| POST | `/api/homework/{id}/hint` | 获取渐进提示 (最多5步) |
| POST | `/api/homework/{id}/attempt` | 提交解答 |
| PUT | `/api/homework/{id}/status` | 更新状态 |

### 错题本 (`/api/errorbook`) - 5 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/api/errorbook/stats` | 错题统计 (总数/状态/学科/解决率) |
| GET | `/api/errorbook/` | 错题列表 (含知识点标题) |
| POST | `/api/errorbook/batch-status` | 批量更新状态 |
| POST | `/api/errorbook/export/pdf` | 导出 PDF |
| GET | `/api/errorbook/knowledge-summary` | 薄弱知识点汇总 |

### 练习题 (`/api/practice`) - 6 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/practice/generate` | 根据错题 AI 生成相似练习题 |
| GET | `/api/practice/` | 练习题列表 (支持 error_book_id/attempted 过滤) |
| GET | `/api/practice/stats` | 练习统计 (生成/作答/正确率) |
| GET | `/api/practice/{id}` | 练习题详情 |
| POST | `/api/practice/{id}/answer` | 提交答案 + AI 批改 |
| DELETE | `/api/practice/{id}` | 删除练习题 |

### 学习报告 (`/api/report`) - 3 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/api/report/` | 综合学习报告 (活动/掌握度/错题/趋势/AI评语) |
| GET | `/api/report/trend` | 掌握度趋势 (按周分组) |
| GET | `/api/report/subject-detail` | 学科详细报告 |

### 其他 - 1 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |

### 心得体会 (`/api/notes`) - 5 端点
| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/api/notes/` | 创建心得 (可关联知识点/错题) |
| GET | `/api/notes/` | 心得列表 (支持 knowledge_point_id/error_book_id 筛选) |
| GET | `/api/notes/{id}` | 心得详情 |
| PUT | `/api/notes/{id}` | 更新心得 |
| DELETE | `/api/notes/{id}` | 删除心得 |

> 注：FastAPI 总路由数为 67，包含 OpenAPI 文档、静态文件等自动生成的路由。

## 侧边栏菜单 (9 项)

| 图标 | 菜单项 | 路由 | 说明 |
|------|--------|------|------|
| DashboardOutlined | 学习概览 | `/` | 首页仪表盘 |
| ApartmentOutlined | 知识体系 | `/knowledge` | 知识图谱可视化 |
| BookOutlined | 学习记录 | `/learning` | 笔记与记录 |
| RobotOutlined | AI 辅导 | `/tutor` | 智能问答 |
| FormOutlined | 作业解析 | `/homework` | 拍照解题 |
| FileExclamationOutlined | 错题本 | `/errorbook` | 错题管理 |
| ThunderboltOutlined | 举一反三 | `/practice` | 练习题生成 |
| BarChartOutlined | 学习报告 | `/report` | 周/月报告 + 图表 |
| UserOutlined | 孩子档案 | `/profile` | 孩子信息管理 |

## 数据模型

```
User ──1:N── ChildProfile ──1:N── ErrorBookEntry ──1:N── PracticeProblem
                │                       │
                ├──1:N── LearningRecord  ├── knowledge_point_ids (JSON)
                ├──1:N── ChatSession     │
                │          └──1:N── ChatMessage
                ├──1:N── StudyNote ──FK── KnowledgePoint (可选)
                │              └──FK── ErrorBookEntry (可选)
                └──1:N── KnowledgeMastery
                           └── knowledge_point_id → KnowledgePoint
                                                      └── KnowledgeRelation
```

| 模型 | 表名 | 说明 |
|------|------|------|
| User | `users` | 用户 (家长) |
| ChildProfile | `children_profiles` | 子女档案 |
| KnowledgePoint | `knowledge_points` | 知识点 (自引用 parent_id) |
| KnowledgeRelation | `knowledge_relations` | 知识点关系 (前置/拓展/并行) |
| KnowledgeMastery | `knowledge_mastery` | 掌握度记录 |
| LearningRecord | `learning_records` | 学习记录 |
| ChatSession | `chat_sessions` | 聊天会话 |
| ChatMessage | `chat_messages` | 聊天消息 |
| ErrorBookEntry | `error_book` | 错题条目 |
| PracticeProblem | `practice_problems` | 练习题 |
| StudyNote | `study_notes` | 心得体会 (可关联知识点/错题) |

## 常见问题排错

### 注册/登录返回 500 错误

**原因:** SQLite 数据库被多个进程同时占用导致锁定。

**解决:**
```bash
# 1. 杀掉所有 Python 进程
taskkill //F //IM python.exe          # Windows
# pkill -f python                     # Linux/Mac

# 2. 删除旧数据库，重启后端（自动重建表）
cd backend
rm -f zhixue_dev.db
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000

# 3. 重新导入课纲数据（可选）
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge
```

### Windows 中文报错 (UnicodeEncodeError: charmap)

**原因:** Windows 默认控制台编码 cp1252 不支持中文。

**解决:** 所有 Python 命令前加 `PYTHONIOENCODING=utf-8`：
```bash
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000
```

### SSL 证书错误（公司代理环境）

```bash
# pip 安装
pip install --trusted-host pypi.org --trusted-host files.pythonhosted.org --only-binary :all: -r requirements.txt

# npm 安装
NODE_TLS_REJECT_UNAUTHORIZED=0 npm install

# 后端 AI 调用：llm_provider.py 已全部使用 verify=False
```

### AI 功能返回 mock 数据

**原因:** 未配置 API Key。编辑 `backend/.env` 添加至少一个：
```env
DEEPSEEK_API_KEY=sk-xxx
DEFAULT_MODEL_ID=deepseek:deepseek-chat
```
保存后重启后端。

### 端口 3000 被占用

Vite 自动尝试下一个端口（3001、3002...），查看终端输出的实际地址即可。API 代理在任何端口都正常工作。

### 查看完整错误日志

```bash
# 使用 debug 级别启动，输出完整 traceback
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --port 8000 --log-level debug
```

### ModuleNotFoundError: aiosqlite / bcrypt

```bash
pip install --only-binary :all: aiosqlite bcrypt
```

### 后端启动但前端无法访问 API

```bash
# 1. 确认后端正在运行
curl http://localhost:8000/api/health
# 应返回: {"status":"ok","message":"知学API运行正常"}

# 2. 确认前端实际端口 (查看 Vite 输出的 Local: http://localhost:XXXX/)
# 3. 通过前端端口测试代理
curl http://localhost:3000/api/health
```

常见原因：后端未启动、后端已崩溃（检查终端报错）、前端端口不是 3000（Vite 自动递增）。

### 数据库 schema 不同步

开发环境直接删库重建：
```bash
cd backend && rm -f zhixue_dev.db
# 重启 uvicorn 自动建表，再 seed
```

## 开发进度

- [x] Phase 1: 基础框架 (用户认证、档案管理、基础 UI)
- [x] Phase 2: 知识体系 (知识图谱、课纲数据、可视化)
- [x] Phase 3: 学习记录 (照片/视频上传、AI 提取知识点)
- [x] Phase 4: AI 智能辅导 (RAG 检索增强 + SSE 流式聊天)
- [x] 多模型架构重构 (6 家供应商, 30+ 模型, 级联选择UI, 跨 provider 多模态降级)
- [x] Phase 5: 作业解析 (OCR 识别、AI 分析、渐进提示、解答提交)
- [x] Phase 6: 错题本 (统计、薄弱知识点、批量操作、PDF 导出)
- [x] Phase 7: 举一反三 (AI 生成相似练习题、作答、AI 批改评分)
- [x] Phase 8: 学习报告 (周/月报告、活动趋势、掌握度雷达图、AI 评语)
- [x] 心得体会 (知识点/错题笔记、CRUD、关联查询)
