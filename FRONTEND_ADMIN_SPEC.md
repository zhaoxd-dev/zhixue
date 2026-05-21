# 知学 ZhiXue - Frontend & Admin 完整功能与设计规格文档

> 本文档详细描述了 frontend（家长端Web）和 admin（管理后台）的完整功能、设计细节、组件结构、API调用、状态管理、样式系统等，目的是让 AI Agent 可以根据本文档完整重写出这两个前端项目的所有代码。

---

## 目录

- [Part A: Frontend（家长端Web）](#part-a-frontend家长端web)
  - [A1. 项目配置与技术栈](#a1-项目配置与技术栈)
  - [A2. 全局样式与主题](#a2-全局样式与主题)
  - [A3. 路由与布局](#a3-路由与布局)
  - [A4. TypeScript 类型定义](#a4-typescript-类型定义)
  - [A5. 服务层 (API)](#a5-服务层-api)
  - [A6. 状态管理 (Zustand)](#a6-状态管理-zustand)
  - [A7. 共享组件](#a7-共享组件)
  - [A8. 页面组件详细规格](#a8-页面组件详细规格)
- [Part B: Admin（管理后台）](#part-b-admin管理后台)
  - [B1. 项目配置与技术栈](#b1-项目配置与技术栈)
  - [B2. 路由与布局](#b2-路由与布局)
  - [B3. TypeScript 类型定义](#b3-typescript-类型定义)
  - [B4. 服务层 (API)](#b4-服务层-api)
  - [B5. 状态管理](#b5-状态管理)
  - [B6. 页面组件详细规格](#b6-页面组件详细规格)
- [Part C: 跨功能集成](#part-c-跨功能集成)

---

# Part A: Frontend（家长端Web）

## A1. 项目配置与技术栈

### 依赖清单 (package.json)

```json
{
  "name": "frontend",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "eslint .",
    "preview": "vite preview"
  },
  "dependencies": {
    "@ant-design/charts": "^2.6.7",
    "@ant-design/icons": "^6.2.2",
    "@tanstack/react-query": "^5.100.9",
    "antd": "^6.3.7",
    "axios": "^1.16.0",
    "dayjs": "^1.11.20",
    "react": "^19.2.5",
    "react-dom": "^19.2.5",
    "react-router-dom": "^7.15.0",
    "reactflow": "^11.11.4",
    "zustand": "^5.0.13"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@types/node": "^24.12.2",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@vitejs/plugin-react": "^6.0.1",
    "eslint": "^10.2.1",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.2",
    "globals": "^17.5.0",
    "typescript": "~6.0.2",
    "typescript-eslint": "^8.58.2",
    "vite": "^8.0.10"
  }
}
```

### Vite 配置 (vite.config.ts)

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        timeout: 120000,  // 2分钟超时，用于PDF导出等耗时操作
      },
      '/uploads': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
```

### TypeScript 配置

**tsconfig.json** - 引用两个子配置:
```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

**tsconfig.app.json**:
- target: es2023, lib: ES2023 + DOM
- module: esnext, moduleResolution: bundler
- jsx: react-jsx, strict 隐式启用
- noUnusedLocals: true, noUnusedParameters: true
- verbatimModuleSyntax: true, erasableSyntaxOnly: true
- include: ["src"]

**tsconfig.node.json**:
- 同上配置，但无DOM lib，include: ["vite.config.ts"]

### 项目文件结构

```
frontend/
├── index.html                          # HTML入口 (lang="en", title="frontend")
├── package.json
├── vite.config.ts
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── eslint.config.js
└── src/
    ├── main.tsx                         # React入口 (StrictMode + createRoot)
    ├── App.tsx                          # 路由配置 + ConfigProvider
    ├── App.css                          # 空文件（Ant Design处理样式）
    ├── index.css                        # 全局CSS重置
    ├── layouts/
    │   └── AppLayout.tsx                # 主布局（侧边栏+顶栏+内容区）
    ├── pages/
    │   ├── Login/index.tsx              # 登录/注册页 (149行)
    │   ├── Dashboard/index.tsx          # 学习概览 (196行)
    │   ├── Knowledge/                   # 知识图谱（最复杂的页面）
    │   │   ├── index.tsx                # 主页面，控制器 (987行)
    │   │   ├── UniverseCanvas.tsx       # Canvas绘制引擎 (1624行)
    │   │   ├── PointDetailPanel.tsx     # 右侧详情面板
    │   │   ├── PointEditModal.tsx       # 创建/编辑知识点 (212行)
    │   │   ├── RelationModal.tsx        # 创建/编辑关系
    │   │   └── ImageRecognizeModal.tsx  # 图片AI识别
    │   ├── Learning/index.tsx           # 学习记录 (500行)
    │   ├── Tutor/index.tsx              # AI辅导聊天 (834行)
    │   ├── Homework/index.tsx           # 作业解析 (674行)
    │   ├── ErrorBook/index.tsx          # 错题本 (1052行)
    │   ├── Practice/index.tsx           # 举一反三 (637行)
    │   ├── Report/index.tsx             # 学习报告 (515行)
    │   └── Profile/index.tsx            # 孩子档案 (206行)
    ├── components/
    │   └── PhotoUploader/index.tsx      # 照片/视频上传组件
    ├── stores/
    │   └── index.ts                     # Zustand状态管理 (98行)
    ├── services/
    │   ├── api.ts                       # Axios实例配置 (28行)
    │   └── index.ts                     # 12个API服务模块 (618行)
    └── types/
        └── index.ts                     # 完整TypeScript类型 (542行)
```

---

## A2. 全局样式与主题

### Ant Design 主题配置 (App.tsx ConfigProvider)

```typescript
theme={{
  token: {
    colorPrimary: '#6366f1',     // Indigo主色
    borderRadius: 8,              // 圆角8px
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
  },
}}
locale={zhCN}  // 中文locale
```

### 全局CSS (index.css)

- 全局 `* { margin:0; padding:0; box-sizing:border-box; }`
- body字体：系统字体 + PingFang SC + Microsoft YaHei
- 字体抗锯齿：-webkit-font-smoothing: antialiased
- #root: width 100%, min-height 100vh
- 自定义滚动条：6px宽，#c1c1c1 thumb，transparent track

### 色彩体系

| 用途 | 颜色 | 说明 |
|------|------|------|
| 主色 | `#6366f1` | Indigo，用于主按钮、高亮等 |
| 成功/已掌握 | `#52c41a` | 绿色 |
| 警告/学习中 | `#faad14` | 橙色 |
| 危险/需加强 | `#ff4d4f` | 红色 |
| 未学习 | `#4a4a6a` | 深灰紫 |
| 信息/链接 | `#1890ff` | 蓝色 |
| 知识宇宙背景 | `#0a0e27` | 深蓝黑 |
| 知识宇宙文字 | `#e0e0ff` | 浅蓝白 |
| 前置航路 | `#ff6b6b` | 红色虚线 |
| 扩展航路 | `#4ecdc4` | 青色 |
| 平行航路 | `#45b7d1` | 天蓝 |

---

## A3. 路由与布局

### 路由结构 (App.tsx)

```
/login              → LoginPage (公开)
/                   → PrivateRoute > AppLayout
  /                 → DashboardPage (学习概览)
  /knowledge        → KnowledgePage (知识体系)
  /learning         → LearningPage (学习记录)
  /tutor            → TutorPage (AI辅导)
  /homework         → HomeworkPage (作业解析)
  /errorbook        → ErrorBookPage (错题本)
  /practice         → PracticePage (举一反三)
  /report           → ReportPage (学习报告)
  /profile          → ProfilePage (孩子档案)
*                   → Navigate to /
```

### PrivateRoute 逻辑

从 `useAuthStore` 获取 token，无 token 则 `<Navigate to="/login" replace />`。

### AppLayout 布局 (layouts/AppLayout.tsx)

**结构**: Ant Design `<Layout>` + `<Sider>` + `<Header>` + `<Content>`

**Sider（侧边栏）**:
- 可折叠 (`collapsible`)
- 背景色使用主题 `colorBgContainer`
- 顶部Logo区: 64px高，居中显示
  - 展开: "知学 ZhiXue"（fontSize 20, colorPrimary）
  - 折叠: "知"（fontSize 16）
  - 底部border: `1px solid colorBorderSecondary`
- Menu: mode="inline", 无右边border (`borderRight: 0`)

**菜单项**（9项，key为路由路径）:

| 路由 | 图标 | 标签 |
|------|------|------|
| `/` | DashboardOutlined | 学习概览 |
| `/knowledge` | ApartmentOutlined | 知识体系 |
| `/learning` | BookOutlined | 学习记录 |
| `/tutor` | RobotOutlined | AI 辅导 |
| `/homework` | FormOutlined | 作业解析 |
| `/errorbook` | FileExclamationOutlined | 错题本 |
| `/practice` | ThunderboltOutlined | 举一反三 |
| `/report` | BarChartOutlined | 学习报告 |
| `/profile` | UserOutlined | 孩子档案 |

**Header（顶栏）**:
- 背景: colorBgContainer, padding: 0 24px
- 底部border: `1px solid colorBorderSecondary`
- 左侧: 孩子选择器 `<Select>` (width 160)
  - 显示 `{name} ({grade}年级)`
  - 来自 `useChildStore().children`
  - onChange → `setActiveChild(child)`
- 右侧: 用户Dropdown
  - Avatar (UserOutlined图标) + username文字
  - 下拉菜单: "退出登录" → `logout()` + `navigate('/login')`

**Content**: margin 24px, minHeight 280

**初始化**: useEffect 调用 `fetchUser()` 和 `fetchChildren()`

---

## A4. TypeScript 类型定义

### 完整类型文件 (types/index.ts - 542行)

#### 用户与认证

```typescript
interface User { id: number; username: string; email?: string; role: string; created_at: string; }
interface LoginRequest { username: string; password: string; }
interface RegisterRequest { username: string; password: string; email?: string; }
interface TokenResponse { access_token: string; token_type: string; }
```

#### 孩子档案

```typescript
interface Child { id: number; user_id: number; name: string; grade: number; subjects: string[]; avatar_url?: string; created_at: string; updated_at: string; }
interface ChildCreate { name: string; grade: number; subjects: string[]; }
interface ChildUpdate { name?: string; grade?: number; subjects?: string[]; avatar_url?: string; }
```

#### 知识点

```typescript
interface KnowledgePoint { id: number; subject: string; grade: number; chapter?: string; title: string; content?: string; difficulty: number; source: string; tags: string[]; parent_id?: number; created_at: string; }
interface KnowledgePointDetail extends KnowledgePoint { children_points: KnowledgePoint[]; mastery_level?: number; }
interface KnowledgeRelation { id: number; from_point_id: number; to_point_id: number; relation_type: 'prerequisite' | 'extension' | 'parallel'; weight: number; description?: string; linked_error_book_ids?: number[]; external_links?: Array<{ url: string; title: string }>; }
interface KnowledgeRelationCreate { from_point_id: number; to_point_id: number; relation_type: 'prerequisite' | 'extension' | 'parallel'; weight?: number; description?: string; linked_error_book_ids?: number[]; external_links?: Array<{ url: string; title: string }>; }
interface KnowledgeRelationUpdate { relation_type?: ...; weight?: number; description?: string; linked_error_book_ids?: number[]; external_links?: ...; }
interface KnowledgeQuickCreate { title: string; subject?: string; grade?: number; chapter?: string; }
```

#### 知识图谱

```typescript
interface GraphNode { id: string; label: string; subject: string; grade: number; difficulty: number; mastery_level: number; chapter?: string; parent_id?: number; children_count: number; }
interface GraphEdge { id: string; source: string; target: string; relation_type: string; weight: number; description?: string; linked_error_book_ids?: number[]; external_links?: Array<{ url: string; title: string }>; }
interface KnowledgeGraph { nodes: GraphNode[]; edges: GraphEdge[]; }
```

#### 掌握度

```typescript
interface Mastery { id: number; child_id: number; knowledge_point_id: number; mastery_level: number; last_tested_at?: string; updated_at: string; }
interface MasteryWithKnowledge extends Mastery { knowledge_point: KnowledgePoint; }
```

#### 学习记录

```typescript
type RecordType = 'note' | 'photo' | 'video' | 'class_note';
const RECORD_TYPE_LABELS: Record<RecordType, string> = { note: '文字笔记', photo: '照片笔记', video: '视频笔记', class_note: '课堂笔记' };
interface LearningRecord { id: number; child_id: number; record_type: RecordType; title?: string; content?: string; media_urls: string[]; extracted_knowledge_ids: number[]; created_at: string; }
interface LearningRecordCreate { child_id: number; record_type: RecordType; title?: string; content?: string; media_urls: string[]; }
interface ExtractedKnowledge { title: string; matched_point_id?: number; confidence: number; }
interface ExtractResponse { record_id: number; extracted: ExtractedKnowledge[]; }
interface UploadResponse { url: string; filename: string; }
```

#### 学科与年级常量

```typescript
const SUBJECTS: Record<string, string> = { math: '数学', chinese: '语文', english: '英语', physics: '物理', chemistry: '化学', biology: '生物', history: '历史', geography: '地理', politics: '政治' };
const GRADE_LABELS: Record<number, string> = { 1-6: '一年级'~'六年级', 7-9: '七年级'~'九年级', 10: '高一', 11: '高二', 12: '高三' };
const GRADE_GROUPS = { primary: { label: '小学', grades: [1-6] }, middle: { label: '初中', grades: [7-9] }, high: { label: '高中', grades: [10-12] } };
```

#### AI辅导/聊天

```typescript
interface ChatSession { id: number; child_id: number; title?: string; context_knowledge_ids?: number[]; created_at: string; updated_at: string; message_count: number; }
interface ChatMessage { id: number; session_id: number; role: 'user' | 'assistant'; content: string; media_urls?: string[]; created_at: string; }
interface ChatSessionDetail extends ChatSession { messages: ChatMessage[]; }
interface SessionCreateRequest { child_id: number; title?: string; subject?: string; }
interface ChatRequest { session_id: number; content: string; media_urls?: string[]; }
interface StreamChunk { content: string; done: boolean; message_id?: number; }
```

#### LLM模型

```typescript
interface LLMModel { id: string; model_id: string; provider_id: string; provider_name: string; name: string; is_multimodal: boolean; description: string; }
interface LLMProvider { id: string; name: string; }
interface ModelsResponse { models: LLMModel[]; default_model_id: string; providers: LLMProvider[]; }
```

#### 作业

```typescript
type HomeworkStatus = 'unresolved' | 'resolved' | 'mastered';
const HOMEWORK_STATUS_LABELS: Record<HomeworkStatus, string> = { unresolved: '未解决', resolved: '已解决', mastered: '已掌握' };
interface HomeworkEntry { id: number; child_id: number; problem_content?: string; problem_image_url?: string; subject?: string; knowledge_point_ids?: number[]; child_attempt?: string; child_attempt_image_url?: string; stuck_points?: string; analysis?: string; correct_solution?: string; status: HomeworkStatus; created_at: string; resolved_at?: string; }
interface HomeworkCreate { child_id: number; problem_image_url?: string; problem_content?: string; subject?: string; knowledge_point_ids?: number[]; child_attempt?: string; child_attempt_image_url?: string; model_id?: string; }
interface HintResponse { hint_number: number; hint: string; has_more: boolean; }
```

#### 错题本

```typescript
interface ErrorBookStats { total: number; unresolved: number; resolved: number; mastered: number; by_subject: Record<string, { total: number; unresolved: number }>; resolution_rate: number; }
interface ErrorBookItem extends HomeworkEntry { knowledge_point_titles: string[]; }
interface KnowledgeSummaryItem { knowledge_point_id: number; title: string; error_count: number; subject: string; }
```

#### 练习

```typescript
interface PracticeItem { id: number; error_book_id: number; knowledge_point_ids?: number[]; problem_content: string; answer?: string; difficulty: number; child_answer?: string; is_correct?: boolean; attempted_at?: string; }
interface GenerateRequest { error_book_id: number; count?: number; difficulty?: number; model_id?: string; }
interface GradeResult { practice_id: number; is_correct: boolean; score: number; feedback: string; correct_steps: string; }
interface PracticeStats { total_generated: number; total_attempted: number; total_correct: number; accuracy_rate: number; by_error_book: Array<{ error_book_id: number; problem_summary: string; generated: number; attempted: number; correct: number; }>; }
```

#### 学习报告

```typescript
interface ActivitySummary { learning_records_count: number; tutor_sessions_count: number; tutor_messages_count: number; homework_count: number; practice_attempted: number; practice_correct: number; }
interface SubjectMastery { subject: string; subject_name: string; count: number; avg_mastery: number; mastered: number; struggling: number; }
interface MasterySnapshot { total_knowledge_points: number; avg_mastery: number; mastered_count: number; struggling_count: number; by_subject: SubjectMastery[]; }
interface WeakPoint { knowledge_point_id: number; title: string; subject: string; error_count: number; }
interface ErrorAnalysis { new_errors: number; resolved_in_period: number; current_unresolved: number; weak_knowledge_points: WeakPoint[]; }
interface DailyActivity { date: string; learning_records: number; homework: number; practice: number; tutor_messages: number; }
interface LearningReport { child_id: number; child_name: string; grade: number; period: string; period_start: string; period_end: string; activity: ActivitySummary; mastery: MasterySnapshot; errors: ErrorAnalysis; daily_trend: DailyActivity[]; ai_assessment?: string; }
interface MasteryTrendPoint { week_start: string; avg_mastery: number; points_count: number; }
interface SubjectDetail { subject: string; subject_name: string; mastery_points: Array<{ title: string; mastery_level: number; difficulty: number; }>; error_count: number; practice_count: number; practice_accuracy: number; }
```

#### 心得体会

```typescript
interface StudyNote { id: number; child_id: number; knowledge_point_id?: number; error_book_id?: number; title: string; content: string; tags: string[]; created_at: string; updated_at: string; knowledge_point_title?: string; }
interface StudyNoteCreate { child_id: number; title: string; content: string; knowledge_point_id?: number; error_book_id?: number; tags?: string[]; }
interface StudyNoteUpdate { title?: string; content?: string; tags?: string[]; }
```

#### 图片识别

```typescript
interface RecognizedPoint { title: string; matched_point_id?: number; confidence: number; is_new: boolean; }
interface RecognizeImageResponse { recognized: RecognizedPoint[]; raw_text?: string; }
```

#### AI摘要

```typescript
interface TutorSummary { problem_content: string; stuck_points: string; subject?: string; suggested_knowledge_points: string[]; image_urls: string[]; }
```

---

## A5. 服务层 (API)

### Axios 实例配置 (services/api.ts)

- baseURL: `/api`
- timeout: 30000 (30秒)
- headers: `Content-Type: application/json`
- **请求拦截器**: 从 `localStorage.getItem('token')` 获取token，添加 `Authorization: Bearer {token}`
- **响应拦截器**: 401错误 → 清除token → `window.location.href = '/login'`

### 12个服务模块 (services/index.ts)

#### 1. authService (`/auth`)
| 方法 | HTTP | 路径 | 特殊处理 |
|------|------|------|----------|
| `register(data: RegisterRequest)` | POST | `/auth/register` | JSON body |
| `login(data: LoginRequest)` | POST | `/auth/login` | **form-urlencoded** (URLSearchParams) |
| `getMe()` | GET | `/auth/me` | |

#### 2. childrenService (`/children`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `list()` | GET | `/children/` |
| `get(id)` | GET | `/children/{id}` |
| `create(data: ChildCreate)` | POST | `/children/` |
| `update(id, data: ChildUpdate)` | PUT | `/children/{id}` |
| `remove(id)` | DELETE | `/children/{id}` |

#### 3. knowledgeService (`/knowledge`)
| 方法 | HTTP | 路径 | 参数/说明 |
|------|------|------|-----------|
| `listPoints(params?)` | GET | `/knowledge/points` | ?subject, ?grade, ?chapter |
| `getPoint(id)` | GET | `/knowledge/points/{id}` | 返回 KnowledgePointDetail |
| `createPoint(data)` | POST | `/knowledge/points` | |
| `updatePoint(id, data)` | PUT | `/knowledge/points/{id}` | |
| `deletePoint(id)` | DELETE | `/knowledge/points/{id}` | |
| `mergePoints(sourceId, targetId)` | POST | `/knowledge/points/merge` | `{source_id, target_id}` |
| `movePoint(pointId, newParentId)` | POST | `/knowledge/points/move` | `{point_id, new_parent_id}` |
| `getGraph(childId, params?)` | GET | `/knowledge/graph/{childId}` | ?subject, ?grade |
| `listRelations(pointId?)` | GET | `/knowledge/relations` | ?point_id |
| `createRelation(data)` | POST | `/knowledge/relations` | KnowledgeRelationCreate |
| `updateRelation(id, data)` | PUT | `/knowledge/relations/{id}` | |
| `deleteRelation(id)` | DELETE | `/knowledge/relations/{id}` | |
| `recognizeImage(data)` | POST | `/knowledge/recognize-image` | `{image_url, subject?, model_id?}` |
| `exportXmind(childId, subject?, grade?)` | GET | `/knowledge/export/xmind/{childId}` | **responseType: 'blob'** |
| `updateMastery(data)` | PUT | `/knowledge/mastery` | `{child_id, knowledge_point_id, mastery_level}` |
| `getMasteryList(childId, subject?)` | GET | `/knowledge/mastery/{childId}` | |
| `quickCreate(data)` | POST | `/knowledge/points/quick` | KnowledgeQuickCreate |

#### 4. uploadService (`/upload`)
| 方法 | HTTP | 路径 | 说明 |
|------|------|------|------|
| `uploadImage(file: File)` | POST | `/upload/image` | multipart/form-data |
| `uploadVideo(file: File)` | POST | `/upload/video` | multipart/form-data, **timeout: 120000** |

#### 5. learningService (`/learning`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `list(params)` | GET | `/learning/` | params: child_id, record_type?, limit?, offset? |
| `get(recordId)` | GET | `/learning/{recordId}` |
| `create(data)` | POST | `/learning/` |
| `update(recordId, data)` | PUT | `/learning/{recordId}` |
| `remove(recordId)` | DELETE | `/learning/{recordId}` |
| `extractKnowledge(recordId)` | POST | `/learning/extract-knowledge` | body: `{record_id}` |

#### 6. tutorService (`/tutor`)
| 方法 | HTTP | 路径 | 说明 |
|------|------|------|------|
| `createSession(data)` | POST | `/tutor/sessions` | SessionCreateRequest |
| `listSessions(childId, limit=20)` | GET | `/tutor/sessions` | |
| `getSession(sessionId)` | GET | `/tutor/sessions/{sessionId}` | |
| `deleteSession(sessionId)` | DELETE | `/tutor/sessions/{sessionId}` | |
| `chat(data)` | POST | `/tutor/chat` | 非流式 |
| `chatStream(data, onChunk, onError?)` | POST | `/tutor/chat/stream` | **SSE流式**，使用 fetch API + ReadableStream |
| `summarize(sessionId, modelId?)` | POST | `/tutor/sessions/{sessionId}/summarize` | 返回 TutorSummary |

**chatStream SSE 实现细节**:
- 使用原生 `fetch` (非axios)，URL: `/api/tutor/chat/stream`
- 手动添加 Authorization header
- 使用 `response.body.getReader()` + `TextDecoder`
- 按行解析 `data: ` 前缀的 JSON
- 缓冲区处理不完整行

#### 7. modelsService (`/models`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `list()` | GET | `/models/` | 返回 ModelsResponse |

#### 8. homeworkService (`/homework`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `create(data)` | POST | `/homework/` |
| `list(params)` | GET | `/homework/` | params: child_id, status?, subject?, limit?, offset? |
| `get(entryId)` | GET | `/homework/{entryId}` |
| `remove(entryId)` | DELETE | `/homework/{entryId}` |
| `analyze(entryId, modelId?)` | POST | `/homework/{entryId}/analyze` |
| `getHint(entryId, modelId?)` | POST | `/homework/{entryId}/hint` |
| `submitAttempt(entryId, data)` | POST | `/homework/{entryId}/attempt` | `{child_attempt?, child_attempt_image_url?, model_id?}` |
| `updateStatus(entryId, status)` | PUT | `/homework/{entryId}/status` |
| `updateKnowledgePoints(entryId, kpIds)` | PUT | `/homework/{entryId}/knowledge-points` | `{knowledge_point_ids: [...]}` |

#### 9. errorBookService (`/errorbook`)
| 方法 | HTTP | 路径 | 说明 |
|------|------|------|------|
| `getStats(childId)` | GET | `/errorbook/stats` | |
| `list(params)` | GET | `/errorbook/` | child_id, status?, subject?, limit?, offset? |
| `batchUpdateStatus(entryIds, status)` | POST | `/errorbook/batch-status` | `{entry_ids, status}` |
| `exportPdf(params)` | POST | `/errorbook/export/pdf` | **responseType: 'blob', timeout: 120000** |
| `getKnowledgeSummary(childId)` | GET | `/errorbook/knowledge-summary` | |

#### 10. practiceService (`/practice`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `generate(data)` | POST | `/practice/generate` | GenerateRequest |
| `list(params)` | GET | `/practice/` | child_id, error_book_id?, attempted?, limit?, offset? |
| `get(practiceId)` | GET | `/practice/{practiceId}` |
| `submitAnswer(practiceId, data)` | POST | `/practice/{practiceId}/answer` | `{child_answer, model_id?}` |
| `getStats(childId)` | GET | `/practice/stats` | |
| `remove(practiceId)` | DELETE | `/practice/{practiceId}` |

#### 11. reportService (`/report`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `getReport(params)` | GET | `/report/` | child_id, period?, model_id? |
| `getTrend(params)` | GET | `/report/trend` | child_id, subject?, days? |
| `getSubjectDetail(params)` | GET | `/report/subject-detail` | child_id, subject, period? |

#### 12. notesService (`/notes`)
| 方法 | HTTP | 路径 |
|------|------|------|
| `list(params)` | GET | `/notes/` | child_id, knowledge_point_id?, error_book_id?, limit?, offset? |
| `get(noteId)` | GET | `/notes/{noteId}` |
| `create(data)` | POST | `/notes/` | StudyNoteCreate |
| `update(noteId, data)` | PUT | `/notes/{noteId}` | StudyNoteUpdate |
| `remove(noteId)` | DELETE | `/notes/{noteId}` |

---

## A6. 状态管理 (Zustand)

### useAuthStore

```typescript
interface AuthState {
  user: User | null;
  token: string | null;        // 初始化从 localStorage.getItem('token')
  isLoading: boolean;
  login(username, password): Promise<void>;   // 调用 authService.login → 存token → getMe
  register(username, password, email?): Promise<void>;
  logout(): void;              // 清除 localStorage + reset state
  fetchUser(): Promise<void>;  // 调用 getMe，失败则清除token
}
```

### useChildStore

```typescript
interface ChildState {
  children: Child[];
  activeChild: Child | null;   // 当前选中的孩子
  isLoading: boolean;
  fetchChildren(): Promise<void>;   // 加载列表，自动选择第一个
  setActiveChild(child: Child): void;
  createChild(name, grade, subjects): Promise<void>;
  updateChild(id, data): Promise<void>;
  deleteChild(id): Promise<void>;  // 如果删除的是activeChild则重置
}
```

**关键行为**: `fetchChildren` 完成后，如果 `activeChild` 为 null，自动选择 `children[0]`。

---

## A7. 共享组件

### PhotoUploader (components/PhotoUploader/index.tsx)

**Props**:
```typescript
interface PhotoUploaderProps {
  value?: string[];           // 受控值 - URL数组
  onChange?: (urls: string[]) => void;
  maxCount?: number;          // 默认 9
  acceptVideo?: boolean;      // 默认 false
}
```

**功能**:
- Ant Design `<Upload listType="picture-card">`
- 支持图片和视频上传（通过 `acceptVideo` prop）
- 自定义上传 (`customRequest`) → 调用 `uploadService.uploadImage/uploadVideo`
- 上传状态指示 (LoadingOutlined / PlusOutlined)
- 预览功能: 点击图片 → `<Image>` preview
- 删除功能: 从 value 数组中移除
- accept: 图片模式 `image/jpeg,image/png,image/gif,image/webp`; 视频模式额外加 `video/mp4,video/quicktime,video/webm`
- 内部state: `uploading` (boolean), `previewOpen` (boolean), `previewUrl` (string)

---

## A8. 页面组件详细规格

### A8.1 LoginPage (pages/Login/index.tsx) - 149行

**功能**: 登录/注册双Tab页面

**UI布局**:
- 全屏居中，背景渐变: `linear-gradient(135deg, #667eea 0%, #764ba2 100%)`
- Card: width 420, boxShadow `0 8px 24px rgba(0,0,0,0.15)`
- 标题: "知学 ZhiXue"（Title level 2）+ "智能学习辅导系统"（Text secondary）

**登录Tab**:
- Form size="large", autoComplete="off"
- 用户名: Input + UserOutlined, required
- 密码: Input.Password + LockOutlined, required
- 按钮: type="primary", block, loading

**注册Tab**:
- 用户名: required, min 2字符
- 邮箱: 选填, MailOutlined prefix
- 密码: required, min 6字符
- 确认密码: 自定义 validator 验证两次密码一致
- 按钮: type="primary", block, loading

**行为**:
- 登录成功 → message.success('登录成功！') → navigate('/')
- 注册成功 → message.success('注册成功，请登录！') → 切换到登录Tab
- 错误: `err.response?.data?.detail || '默认错误信息'`

---

### A8.2 DashboardPage (pages/Dashboard/index.tsx) - 196行

**功能**: 学习概览仪表板

**数据**: 调用 `knowledgeService.getMasteryList(activeChild.id)` → `MasteryWithKnowledge[]`

**无孩子时**: `<Empty description="请先在「孩子档案」中添加孩子信息" />`

**UI布局**:
1. **标题**: "{name} 的学习概览" + 年级标签
2. **统计卡片** (Row gutter=[16,16], 4列 xs=24 sm=12 md=6):
   - 学习知识点数 (BookOutlined)
   - 已掌握数 (TrophyOutlined, 绿色)
   - 平均掌握度% (StarOutlined)
   - 学习科目数 (ApartmentOutlined)
3. **两列卡片** (Row gutter=[16,16], md=12):
   - 左: "各科掌握度" - 每个科目一个Progress条
     - ≥80%绿, ≥50%橙, <50%红
   - 右: "最近学习的知识点" - List显示前10个
     - 每项: 标题 + 科目Tag + 年级Tag + 圆形Progress(size=40)

**计算逻辑**:
- `avgMastery`: masteryList平均值, Math.round
- `masteredCount`: mastery_level ≥ 80 的数量
- `subjectMastery`: 按activeChild.subjects分组计算

---

### A8.3 KnowledgePage (pages/Knowledge/) - 知识宇宙（最复杂模块）

这是整个应用最复杂的页面，由6个文件组成。

#### 主控制器 (index.tsx - 987行)

**State**:
- `subject` (string, 默认 'math')
- `grade` (number | undefined, 默认 activeChild.grade)
- `graphNodes` (GNode[]), `graphEdges` (GraphEdge[])
- `allPoints` (KnowledgePoint[], 平面列表用于选择器)
- `focusedNodeId` (string | null, 当前聚焦节点)
- 多个Modal开关: pointEditOpen, relationModalOpen, imageRecognizeOpen, mergeModalOpen, moveModalOpen
- `contextMenu` (`{nodeId?, x, y, visible}`)

**URL参数**: 读取 `?focus=<id>` → 设置 focusedNodeId

**数据加载**:
- `loadGraph()`: 调用 `knowledgeService.getGraph(childId, {subject, grade})`
- `loadAllPoints()`: 调用 `knowledgeService.listPoints({subject, grade})`
- 依赖: activeChild + subject + grade 变化时重新加载

**工具栏**:
- 暗色背景 `rgba(10, 14, 39, 0.9)`, border-bottom
- 左: "知识宇宙" 标题 + 科目Select + 年级Select(allowClear)
- 右: 跨年级/跨学科图例 + "新建星球"按钮 + "图片识别"按钮 + "导出思维导图"按钮

**Canvas区域**: 占满剩余高度 (`calc(100vh - 64px)`)
- 加载中: Spin "加载知识宇宙..."
- 有数据: `<UniverseCanvas>` 组件
- 无数据: Empty "暂无知识点数据"

**图例** (position: absolute, bottom: 32, left: 12):
- 掌握度: 已掌握(绿), 学习中(橙), 需加强(红), 未学习(灰)
- 航路类型: 前置(红虚线), 扩展(青), 平行(蓝)
- 提示: "点击星球聚焦 | Shift+拖拽建立航路"

**右键菜单**:
- 节点右键: 编辑、创建子知识点、建立航路、移动到...、独立出来、合并知识点、删除
- 空白右键: 创建新星球

**详情面板**: `position: fixed`, right: 0, width: 400, zIndex: 1000
- 滑入动画 `slideInRight 0.3s ease-out`
- 深色主题 `rgba(15, 20, 50, 0.98)`, 左border `2px solid #6366f1`

**操作函数**:
- `handleDeletePoint`: Modal.confirm 确认删除
- `handleMergePoints`: 源→目标，不可同一个
- `handleMovePoint`: 移到指定父节点或顶层
- `handleMoveToIndependent`: Modal.confirm 独立为顶层
- `handleEditRelation`: 加载关系详情后打开编辑Modal
- `handleExportXmind`: 导出blob → 创建download链接
- `handleNavigateToError`: navigate(`/errorbook?entry=${errorId}`)

**可用父知识点计算**: 编辑时排除自己和所有后代（防循环引用）。使用 `getDescendantIds` BFS算法。

#### UniverseCanvas (UniverseCanvas.tsx - 1624行)

**核心**: 纯Canvas 2D渲染引擎，实现知识点星空可视化。

**Props**:
```typescript
interface Props {
  graphNodes: GraphNode[];
  graphEdges: GraphEdge[];
  focusedNodeId: string | null;
  onFocusChange: (nodeId: string | null) => void;
  onNodeRightClick?: (nodeId: string, x: number, y: number) => void;
  onConnectNodes?: (fromId: string, toId: string) => void;
  onCanvasRightClick?: (x: number, y: number) => void;
  currentSubject?: string;
  currentGrade?: number;
  onResetLayout?: () => void;
}
```

**层级概念**:
- Galaxy = 顶级知识点 (parent_id = null)
- Star = 子知识点 (parent_id != null)
- 默认视图: 只显示Galaxy，Star吸收到Galaxy光晕中
- 聚焦视图: 点击Galaxy后展开显示Star

**布局算法**: 自定义力导向布局 (`forceDirectedLayout`)
- 200次迭代
- 章节分组 → 初始位置按章节排列 (chapterSpacing=1200)
- 3种力: 斥力(Barnes-Hut简化) + 弹簧引力 + 章节内聚力
- 参数: k=180, minDistance=120, c_rep=30000, c_spring=0.2, c_chapter=0.08, damping=0.88
- 模拟退火: cooling = 1 - iter/iterations

**相机系统**:
- 当前相机 + 目标相机 → lerp动画 (TRANSITION_SPEED=0.06)
- 自动适配: 计算所有节点的边界框 → fitZoom
- 滚轮缩放: 0.08 ~ 3, 以鼠标位置为中心

**节点绘制** (`drawNode`):
- 径向渐变光晕 (glowColor)
- 径向渐变球体 (bodyGradient, 带高光)
- 选中/聚焦环: 6px indigo + 脉冲动画环
- 连接节点: 白色脉冲环
- 悬停环: 半透明白色
- 跨科目/年级节点: 橙色虚线边框
- 标签: 14字截断 + "..."
- Galaxy显示掌握度百分比
- 子节点数量badge (indigo圆形)

**边绘制** (`drawEdge`):
- 虚线 [6,4]
- 箭头端点
- 标签: 背景pill + 类型+描述文字

**渲染循环** (requestAnimationFrame):
- Pass 1: 背景边(默认模式)
- Pass 2: 背景Galaxy
- Pass 3: 聚焦模式的连接和连接节点
- Pass 4: 展开的子节点
- 拖拽连线
- HUD模式指示器

**交互**:
- 左键点击节点 → 聚焦 (onFocusChange)
- 左键点击空白 → 退出聚焦 (逐级回退)
- Shift+拖拽 → 连接模式 (显示虚线)
- Ctrl+点击 → 多选切换
- 拖拽选中节点 → 移动位置
- 右键 → 上下文菜单
- 滚轮 → 缩放

**位置持久化**: localStorage存储自定义节点位置
- key格式: `knowledge-layout-{subject}-{grade}`
- 重置按钮: 清除localStorage + 触发重新布局

**面包屑**: 聚焦时顶部显示层级路径 "🌌 概览 › 父节点 › 当前节点"

#### PointDetailPanel (PointDetailPanel.tsx)

**功能**: 知识点详情右侧面板

**Props**: pointId, edges, allPoints, 各种回调 (onClose, onEditPoint, onEditRelation, onDeleteRelation, onNavigateToPoint, onNavigateToError)

**内容**:
1. 基本信息 (Descriptions): 名称、科目、年级、章节、难度(★☆)、掌握度(Progress)
2. 知识点内容 (Card)
3. 标签 (Tag列表)
4. 子知识点列表 (可点击导航)
5. 航路连接 (分入向/出向):
   - 类型Tag + 名称 + 描述
   - 关联错题Tag (volcano色, 可点击导航)
   - 外部链接Tag (cyan色, 新窗口打开)
   - 编辑/删除按钮
6. 关联错题列表 (状态Tag + 内容预览, 可点击导航)
7. 心得体会 (CRUD): 添加/编辑/删除笔记

**暗色主题**: background `rgba(15, 20, 50, 0.95)`, 文字 `#e0e0ff`, 次要 `#8888cc`

#### PointEditModal (PointEditModal.tsx - 212行)

**功能**: 创建/编辑知识点

**3种模式** (根据 editingPoint 判断):
1. 创建新点 (editingPoint = null)
2. 编辑现有点 (editingPoint.id 存在)
3. 创建子点 (editingPoint.parent_id 存在但 id 不存在)

**表单字段**:
- title (required), subject (required Select), grade (required Select)
- chapter (可选), content (TextArea可选), difficulty (InputNumber 1-5)
- tags (逗号分隔字符串 → 数组), parent_id (Select with 层级路径显示)

**层级路径**: `buildHierarchyPath` 递归构建 "数学 > 代数 > 一元方程"

**提交**: `knowledgeService.createPoint` 或 `updatePoint`, source='custom'

#### RelationModal (RelationModal.tsx)

**功能**: 创建/编辑知识关系(航路)

**表单字段**:
- from_point_id, to_point_id (创建时显示, 编辑时显示文字)
- relation_type: prerequisite/extension/parallel
- description (TextArea, maxLength 500, showCount)
- linked_error_book_ids (多选, 从errorBookService.list加载)
- external_links (动态数组, 每项含 title + url)

#### ImageRecognizeModal (ImageRecognizeModal.tsx)

**功能**: 上传图片 → AI识别知识点

**流程**:
1. 上传图片 (uploadService.uploadImage)
2. 选择科目 (可选)
3. "开始识别" → knowledgeService.recognizeImage
4. 显示结果列表:
   - 已存在: 蓝色Tag "已存在" + 置信度Progress
   - 新发现: 橙色Tag "新发现" + "创建星球"按钮
   - 已创建: 绿色Tag "已创建"
5. "一键创建所有新星球"批量创建按钮

---

### A8.4 LearningPage (pages/Learning/index.tsx) - 500行

**功能**: 学习记录管理

**State**: records, filterType, form, extractResult, extracting, selectedRecord

**数据加载**: `learningService.list({child_id, record_type: filterType})`

**UI布局**:
1. **顶栏**: "学习记录"标题 + 类型筛选Select + "记录新内容"按钮
2. **Table** (pageSize 20):
   - 类型: Tag + 图标 (note=FileText蓝, photo=Camera绿, video=VideoCamera紫, class_note=Read橙)
   - 标题: 可点击打开详情
   - 内容摘要: ellipsis maxWidth 300
   - 附件: Badge数量 + CameraOutlined
   - 知识点: Tag显示数量或"未提取"
   - 时间: toLocaleString('zh-CN')
   - 操作: "提取"(BulbOutlined) + "删除"

**创建Modal** (width 640):
- 记录类型 Select (required)
- 标题 Input (选填)
- 文字内容 TextArea (4行)
- 上传照片/视频: `<PhotoUploader maxCount={9} acceptVideo />`

**详情Modal** (width 700):
- 类型Tag + 时间
- 标题
- 文字内容 (Card, whiteSpace: pre-wrap)
- 附件 (Card, Space wrap):
  - 视频: `<video>` 控件 (width 200)
  - 图片: 120x120 缩略图, 点击新窗口打开
- AI提取结果 (Card + List):
  - 每项: 标题 + 置信度Progress(circle, size 36) + 匹配Tag
  - 色码: ≥0.8绿, ≥0.5橙, <0.5红
- 已关联知识点 (Tag列表)
- Footer: 关闭按钮 + "AI 提取知识点"按钮 (ExperimentOutlined)

---

### A8.5 TutorPage (pages/Tutor/index.tsx) - 834行

**功能**: AI辅导聊天界面

**Layout**: `<Layout>` height `calc(100vh - 128px)`, borderRadius 12

**Sider (width 280)**:
- 服务商Select + 模型Select + 学科Select + "新对话"按钮
- 会话列表 (List): 活跃会话蓝色背景 `#e6f4ff`
  - MessageOutlined图标 + 标题 + 时间 + 消息数
  - 删除按钮 (Popconfirm)

**模型选择**:
- 先选Provider → 自动筛选该Provider的模型
- 默认选中 `default_model_id`
- 模型显示: 名称 + "多模态"标记

**聊天区域**:
- 无活跃会话: 居中显示 RobotOutlined(64px) + "AI 智能辅导" + "开始新对话"按钮
- 有活跃会话:
  1. **Header**: 会话标题 + "导入错题本"按钮
  2. **消息区**: 滚动区域
     - 空消息: "你好！我是你的 AI 学习助手..." + "我不会直接告诉你答案..."
     - 消息气泡:
       - 用户: row-reverse, Avatar紫色(UserOutlined), 背景`#6366f1`白字
       - AI: 正常排列, Avatar绿色(RobotOutlined), 背景`#f5f5f5`黑字
       - 图片: maxWidth 200, maxHeight 150, 可点击放大
       - 流式中: LoadingOutlined
     - 自动滚动到底部 (`messagesEndRef`)
  3. **图片预览栏**: 60x60缩略图 + 删除按钮
  4. **输入区**:
     - hidden file input (accept="image/*", multiple)
     - 图片上传按钮 (PictureOutlined)
     - TextArea (autoSize 1-4行, "输入你的问题... (Shift+Enter 换行)")
     - 发送按钮 (SendOutlined)
     - 底部说明: "AI 助手会引导你思考..." + 当前模型名称

**流式聊天实现**:
- 发送时创建临时 user message + 空 assistant message
- chatStream 的 onChunk 回调追加内容到最后一条消息
- chunk.done 时标记 isStreaming=false + 刷新会话列表

**导出错题本Modal** (width 560):
1. 打开时调用 `tutorService.summarize` → AI摘要
2. 显示建议知识点Tags
3. 表单: 学科Select + 题目内容TextArea(required) + 卡点分析TextArea
4. 保存 → `homeworkService.create` → navigate('/errorbook')

---

### A8.6 HomeworkPage (pages/Homework/index.tsx) - 674行

**功能**: 作业题目上传、AI分析、渐进提示、提交解答

**State**: entries, filterStatus, filterSubject, models/selectedModel, hints[], selected, analyzing等

**UI布局**:
1. **顶栏**: "作业解析" + 状态筛选 + 学科筛选 + AI模型选择 + "上传题目"按钮
2. **Table**:
   - 状态Tag (unresolved=橙, resolved=绿, mastered=蓝) + 图标
   - 题目: 文字或"图片题目"(CameraOutlined)
   - 学科Tag, 分析状态, 时间, 查看/删除操作

**创建Modal** (width 640):
- PhotoUploader (maxCount 3)
- 手动输入TextArea (可选)
- 学科Select (可选)
- 创建后自动打开详情

**详情Modal** (width 800, footer=null):
1. 题目Card: 图片(Image组件) + 文字 + 学科Tag
2. 状态+操作按钮行:
   - AI分析, 获取提示(需先分析), 提交解答, 标记已解决/已掌握
3. AI分析结果Card (RocketOutlined)
4. 卡点分析Alert (warning, 列表)
5. 渐进提示Card (BulbOutlined):
   - Steps vertical方向, 从analysis中解析已有提示
   - "需要更多提示"按钮 (最多5个)
6. 孩子解答Card: 图片+文字
7. 时间戳

**提示解析**: 正则 `/--- 提示 \d+ ---\n([\s\S]*?)(?=--- 提示|\s*$)/g`

**提交解答Modal** (width 600):
- 文字解答TextArea + PhotoUploader(maxCount 3)

---

### A8.7 ErrorBookPage (pages/ErrorBook/index.tsx) - 1052行

**功能**: 错题管理、知识点关联编辑、心得体会、PDF导出

**这是第二复杂的页面**，包含大量子功能。

**State**: stats, entries, knowledgeSummary, selectedIds(checkbox), detailOpen, selectedEntry, kp编辑状态, 心得体会状态

**URL参数**: `?entry=<id>` → 自动打开对应错题详情

**数据加载**: 并行加载 stats + entries + knowledgeSummary

**UI布局**:
1. **统计卡片** (Row 6列):
   - 总题数(BookOutlined), 未解决(橙), 已解决(绿), 已掌握(蓝), 解决率(Progress)
2. **薄弱知识点** (Card):
   - 按错题频次排序的知识点Tags (ApartmentOutlined, 红色)
   - 点击 → navigate(`/knowledge?focus=${id}`)
3. **筛选+批量操作**:
   - 状态/学科筛选
   - 已选数量 + "批量标记已解决/已掌握"
   - "导出PDF({count})"按钮 (需先选择)
4. **Table** (带Checkbox选择列):
   - 全选/半选Checkbox
   - 知识点列: 最多显示3个Tag + "+N"

**PDF导出**:
- 文件名: `errorbook_{ISO时间}_{count}items.pdf`
- 延迟100ms清理DOM确保下载开始

**详情Modal** (width 700):
1. 状态/学科/时间
2. 题目Card (图片+文字)
3. **知识点编辑区** (可切换读写模式):
   - 读模式: 可点击Tag跳转知识图谱
   - 编辑模式:
     - 多选Select搜索现有知识点
     - 快速创建: Input + "创建并关联"按钮 → `knowledgeService.quickCreate`
     - 已选Tag列表 (closable)
     - 保存/取消按钮
4. 卡点分析Card (List)
5. AI分析Card
6. 孩子解答Card
7. **心得体会区**:
   - "添加心得"按钮
   - 添加表单: 标题Input + 内容TextArea + 保存/取消
   - 心得列表 (List):
     - 读模式: 标题 + 内容(3行ellipsis expandable) + 时间
     - 编辑模式: Input + TextArea
     - 操作: 编辑/保存/取消/删除

---

### A8.8 PracticePage (pages/Practice/index.tsx) - 637行

**功能**: 从错题生成练习题、作答、AI评分

**State**: errorEntries, practices, stats, genModal状态, answerModal状态, models

**UI布局**:
1. **顶栏**: "举一反三" + AI模型选择
2. **统计卡片** (Row 4列): 已生成, 已作答, 答对(绿), 正确率(Progress)
3. **Tabs** (2个tab):
   - "练习题列表": 筛选(已作答/未作答, 来源错题) + Table
   - "从错题生成": 错题列表 + 每行"生成练习"按钮

**Table列**:
- 题目(可点击), 难度(1-5星), 状态(正确/错误/未作答), 作答时间, 操作(作答/查看/删除)

**难度星星**: `DifficultyStars` 组件, 5个 StarOutlined, 已填色 `#faad14` 未填色 `#d9d9d9`

**生成Modal**:
- 来源错题Select
- 生成数量InputNumber (1-10, 默认3)
- 难度Slider (1-5, marks: 简单/适中/困难)
- Spin "AI 正在出题..."

**作答Modal** (width 650):
- 题目Card + 难度星
- 3种状态:
  1. **评分结果**: Result组件(success/warning) + 得分 + AI点评 + 正确步骤
  2. **已作答**: 之前答案 + 正确/错误Tag + 参考答案
  3. **作答表单**: TextArea + 提交按钮

---

### A8.9 ReportPage (pages/Report/index.tsx) - 515行

**功能**: 学习报告与数据可视化

**依赖**: `@ant-design/charts` (Line, Column, Pie, Radar)

**State**: report, trend, period('week'/'month'), trendSubject, models

**UI布局**:
1. **顶栏**: "学习报告" + 孩子名/年级/周月报 + Segmented(周报/月报) + AI模型Select
2. **活动概要** (Row 6列, xs=12 sm=8 md=4):
   - 学习记录(BookOutlined), AI辅导(RobotOutlined), 辅导消息(FileTextOutlined)
   - 作业/错题(FormOutlined), 练习完成(ThunderboltOutlined), 练习正确(绿色)
3. **图表行1** (lg 16+8):
   - 每日活动趋势: **Column图** (堆叠柱状图, 4种类型)
   - 知识点学科分布: **Pie图** (环形, innerRadius 0.5)
4. **图表行2** (lg 8+16):
   - 各科掌握度: **Radar图** (面积填充0.3, 0-100%)
   - 知识掌握度概览: Table + 掌握度Progress条
5. **错题分析+趋势** (lg 12+12):
   - 错题分析: 新增/解决/未解决 + 薄弱知识点TOP5
   - 掌握度趋势: **Line图** + 学科筛选

**Chart配置**:
- dailyColumnConfig: stack=true, colorField='type', height 280
- subjectPieConfig: angleField='count', height 240, label outside
- radarConfig: area fillOpacity 0.3, scale 0-100
- trendLineConfig: point circle, height 280, lineWidth 2

6. **AI评语** (Card): Alert info, background `#f6f0ff`, border `#d3adf7`, pre-wrap

---

### A8.10 ProfilePage (pages/Profile/index.tsx) - 206行

**功能**: 孩子档案CRUD管理

**最简单的页面**, 使用 `useChildStore` 的全部方法。

**UI布局**:
1. "孩子档案管理" + "添加孩子"按钮
2. Table (pagination=false):
   - 姓名, 年级(GRADE_LABELS), 学习科目(蓝色Tags), 创建时间, 操作(编辑/删除)

**Modal** (创建/编辑共用):
- 姓名 Input (required)
- 年级 Select (required, 1-12)
- 学习科目 Select mode="multiple" (required, 默认值 ['math','chinese','english'])

---

# Part B: Admin（管理后台）

## B1. 项目配置与技术栈

### 依赖清单

```json
{
  "name": "zhixue-admin",
  "version": "1.0.0",
  "dependencies": {
    "antd": "^5.22.0",
    "@ant-design/icons": "^5.6.0",
    "axios": "^1.16.0",
    "dayjs": "^1.11.20",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.1.0",
    "zustand": "^5.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "~5.7.0",
    "vite": "^6.0.0"
  }
}
```

**注意**: Admin使用 Ant Design **5.x** (非6.x), Vite **6** (非8), TypeScript **5.7** (非6.0)

### Vite配置

- port: **3001** (区别于frontend的3000)
- proxy: `/api` → `http://localhost:8000`

### TypeScript配置

- target: ES2020, jsx: react-jsx, strict: true
- noUnusedLocals: false, noUnusedParameters: false (比frontend宽松)
- moduleResolution: bundler

### 项目结构

```
admin/
├── index.html                  # lang="zh-CN", title="知学管理后台"
├── package.json / tsconfig.json / vite.config.ts
└── src/
    ├── main.tsx                 # React.StrictMode + createRoot
    ├── App.tsx                  # 路由 + ConfigProvider
    ├── vite-env.d.ts            # /// <reference types="vite/client" />
    ├── pages/
    │   ├── AdminLayout.tsx      # 布局 (dark sider)
    │   ├── Dashboard.tsx        # 系统概览
    │   ├── Login.tsx            # 管理员登录
    │   ├── UserList.tsx         # 用户管理
    │   ├── UserDetail.tsx       # 用户详情
    │   └── Settings.tsx         # 系统设置
    ├── services/
    │   ├── api.ts               # Axios (token key: 'admin_token')
    │   └── admin.ts             # authService + adminService
    ├── stores/
    │   └── authStore.ts         # 管理员认证store
    └── types/
        └── index.ts             # 类型定义
```

---

## B2. 路由与布局

### 路由结构

```
/login              → Login (公开)
/                   → PrivateRoute > AdminLayout
  /                 → Dashboard (系统概览)
  /users            → UserList (用户管理)
  /users/:userId    → UserDetail (用户详情)
  /settings         → Settings (系统设置)
```

### 主题配置

```typescript
theme={{ token: { colorPrimary: '#6366f1', borderRadius: 8 } }}
locale={zhCN}
```

### AdminLayout

- Sider: **theme="dark"**, width 200
  - Logo: "⚙ 知学管理" (白色, 18px, fontWeight 600)
  - Menu dark:
    1. `/` → DashboardOutlined + "系统概览"
    2. `/users` → TeamOutlined + "用户管理"
    3. `/settings` → SettingOutlined + "系统设置"
  - selectedKeys: getSelectedKey() 根据pathname前缀匹配
- Header: 白色背景, 右对齐
  - username文字 + "退出"按钮 (LogoutOutlined)
- Content: margin 24, padding 24, 白色背景, borderRadius 8

**认证检查**: useEffect → `checkAuth()` → 失败则 navigate('/login')

---

## B3. TypeScript 类型定义

```typescript
interface User { id: number; username: string; email: string | null; role: 'admin' | 'parent' | 'readonly' | 'child'; is_active: boolean; created_at: string; children_count: number; }
interface Child { id: number; user_id: number; name: string; grade: number; subjects: string[] | null; avatar_url: string | null; created_at: string; updated_at: string; }
interface UserDetail extends User { children: Child[]; error_count: number; session_count: number; knowledge_point_count: number; }
interface SystemStats { total_users: number; active_users: number; readonly_users: number; admin_users: number; total_children: number; total_knowledge_points: number; total_error_entries: number; total_chat_sessions: number; total_practice_problems: number; }
interface TokenResponse { access_token: string; token_type: string; }
interface SystemSettings { registration_enabled: boolean; updated_at: string; }
```

---

## B4. 服务层 (API)

### Axios配置

- 与frontend相同，但 token key 为 **`admin_token`** (非 'token')

### authService

| 方法 | HTTP | 路径 | 说明 |
|------|------|------|------|
| `login(username, password)` | POST | `/auth/login` | form-urlencoded |
| `getMe()` | GET | `/auth/me` | |

### adminService

| 方法 | HTTP | 路径 | 参数 |
|------|------|------|------|
| `listUsers(params)` | GET | `/admin/users` | search?, role?, is_active?, limit?, offset? |
| `getUserDetail(userId)` | GET | `/admin/users/{userId}` | |
| `updateRole(userId, role)` | PUT | `/admin/users/{userId}/role` | `{role}` |
| `updateActive(userId, is_active)` | PUT | `/admin/users/{userId}/active` | `{is_active}` |
| `deleteUser(userId)` | DELETE | `/admin/users/{userId}` | |
| `getStats()` | GET | `/admin/stats` | |
| `getSettings()` | GET | `/admin/settings` | |
| `updateSettings(settings)` | PUT | `/admin/settings` | `{registration_enabled}` |

---

## B5. 状态管理

### useAuthStore

```typescript
{
  token: localStorage.getItem('admin_token'),
  username: null,
  role: null,
  isLoading: false,
  login(username, password):  // 登录后验证 role === 'admin', 非admin抛出 "需要管理员权限"
  logout():                   // 清除 'admin_token'
  checkAuth():                // 验证token + admin角色, 返回 boolean
}
```

**关键**: Admin的login会额外验证 `me.role !== 'admin'`，非管理员无法登录。

---

## B6. 页面组件详细规格

### B6.1 Login

- 居中Card (width 400), 背景 `#f0f2f5`
- 标题: "知学管理后台" + "仅限管理员登录"
- Form: 用户名 + 密码 + 错误信息(红色div) + 登录按钮
- 成功 → message.success('登录成功') + navigate('/')

### B6.2 Dashboard

- "系统概览" 标题
- **9个统计卡片** (Row gutter=[16,16], xs=24 sm=12 md=8):

| 标题 | 图标 | 颜色 |
|------|------|------|
| 注册用户 | TeamOutlined | #6366f1 |
| 活跃用户 | UserOutlined | #52c41a |
| 只读用户 | EyeOutlined | #faad14 |
| 管理员 | SafetyCertificateOutlined | #f5222d |
| 学生档案 | UserOutlined | #1890ff |
| 知识点 | BookOutlined | #722ed1 |
| 错题条目 | FileExclamationOutlined | #eb2f96 |
| AI对话 | MessageOutlined | #13c2c2 |
| 练习题 | ExperimentOutlined | #fa8c16 |

### B6.3 UserList

- "用户管理" 标题
- 搜索栏: Input(搜索用户名/邮箱, width 240) + Select(角色筛选, width 140)
- Table (pageSize 20, size="middle"):
  - ID (60px)
  - 用户名 (点击→UserDetail)
  - 邮箱 (null显示'-')
  - 角色: **可编辑Select** (admin/parent/readonly, width 120)
  - 状态: **Switch** (size small)
  - 子女数
  - 注册时间 (toLocaleDateString)
  - 操作: 删除按钮 (Popconfirm "确认删除该用户？所有数据将被清除。")

### B6.4 UserDetail

- 返回按钮 (ArrowLeftOutlined → /users)
- 基本信息Card (Descriptions column=2): ID, 用户名, 邮箱, 角色Tag, 状态Tag, 注册时间
- 统计Row (4列 span=6): 子女数, 错题数, AI对话数, 知识点总数
- 子女列表Table (如有): 姓名, 年级, 学科Tags, 创建时间

### B6.5 Settings

- "系统设置" 标题
- Card (maxWidth 800):
  - 大图标: UnlockOutlined(绿)/LockOutlined(红), fontSize 40
  - "用户注册" 标题 + 描述
  - Switch (checkedChildren="开放", unCheckedChildren="关闭", minWidth 60)
  - Alert:
    - 开放: success "注册已开放" + 描述
    - 关闭: warning "注册已关闭" + 描述
  - 最后更新时间

---

# Part C: 跨功能集成

## URL参数导航

| 路由 | 参数 | 功能 |
|------|------|------|
| `/knowledge?focus=<kp_id>` | focus | 自动聚焦指定知识点节点 |
| `/errorbook?entry=<entry_id>` | entry | 自动打开指定错题详情Modal |

## 功能间跳转

1. **ErrorBook → Knowledge**: 点击知识点Tag → `navigate('/knowledge?focus=${id}')`
2. **Knowledge → ErrorBook**: PointDetailPanel中点击关联错题 → `navigate('/errorbook?entry=${id}')`
3. **Tutor → ErrorBook**: "导入错题本"按钮 → AI摘要 → 创建HomeworkEntry → navigate('/errorbook')
4. **ErrorBook → Knowledge (快速创建)**: 编辑模式中 quickCreate 新知识点并关联

## 通用模式

1. **所有页面**: 检查 `activeChild`，无则显示 `<Empty description="请先在「孩子档案」中添加孩子信息" />`
2. **错误处理**: `err.response?.data?.detail || '默认错误信息'`
3. **中文消息**: 所有message/提示均为中文
4. **AI模型选择**: Homework/Practice/Report/Tutor 页面都支持模型选择
5. **时间格式**: `new Date(t).toLocaleString('zh-CN')` 或 `toLocaleDateString('zh-CN')`
6. **分页**: 默认 pageSize 20

---

*文档结束 - 总计约 25 个源文件，~9000+ 行代码*
