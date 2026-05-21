# ZhiXue - Project Rules

## Build & Run Commands

### Frontend
```bash
cd frontend
npm install          # Install dependencies
npm run dev          # Dev server at http://localhost:3000 (auto-increments if occupied)
npm run build        # Production build (tsc -b && vite build)
npx tsc --noEmit     # Type check only
```

### Backend
```bash
cd backend
pip install --only-binary :all: -r requirements.txt   # Install deps (Python 3.14 needs --only-binary)
# Windows: set PYTHONIOENCODING before running (see Troubleshooting)
set PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000   # Dev server
set PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge                  # Import seed data (first time)
python -m app.scripts.create_admin [username] [password]                    # Create admin account (default: admin/admin123456)
```

**Database Migration (if schema changed):**
```bash
# Quick rebuild (dev environment, data will be lost)
rm zhixue_dev.db && python -m app.scripts.create_admin

# Verify database
python -c "import sqlite3; conn = sqlite3.connect('zhixue_dev.db'); cursor = conn.cursor(); cursor.execute('SELECT username, role FROM users'); print(cursor.fetchall()); conn.close()"
```
See `DATABASE_MIGRATION_GUIDE.md` for production migration strategies.

### Admin Panel
```bash
cd admin
npm install          # Install dependencies
npm run dev          # Dev server at http://localhost:3001
npm run build        # Production build
npx tsc --noEmit     # Type check only
```

**Admin Login:**
1. Create admin account (first time):
   ```bash
   cd backend
   python -m app.scripts.create_admin
   # Prompts: username, password, email
   # Default if no input: admin / admin123456 / admin@example.com
   ```
2. Access admin panel: `http://localhost:3001`
3. Login with admin credentials
4. **Note:** Only users with `role=admin` can access the admin panel. Regular users will see "需要管理员权限" error.

### Backend Route Verification (no server needed)
```bash
cd backend
python -c "from app.main import app; routes = [r.path for r in app.routes]; print(f'Total: {len(routes)}'); [print(r) for r in sorted(routes) if '/api/' in r]"
```

### Infrastructure (two modes)

**Mode A: SQLite (local dev, no Docker needed)**
Already configured in `backend/.env`:
```
DATABASE_URL=sqlite+aiosqlite:///./zhixue_dev.db
```
Tables are auto-created on first startup via `lifespan` in `main.py`.

**Mode B: PostgreSQL + Redis (via Docker)**
```bash
docker compose up -d          # Start PostgreSQL 16 + Redis 7
docker compose down           # Stop
docker compose down -v        # Stop and remove volumes
```
Update `backend/.env`:
```
DATABASE_URL=postgresql+asyncpg://zhixue:zhixue_dev_2024@localhost:5432/zhixue
```

### Mobile App (React Native)
```bash
cd mobile
npm install --legacy-peer-deps   # Install dependencies (use --legacy-peer-deps for React 19 compat)
npm start                         # Start Metro bundler
npm run android                   # Run on Android (requires Android Studio + emulator/device)
npm run ios                       # Run on iOS (macOS only, requires Xcode)
npx tsc --noEmit                  # Type check only
```

**详细编译和调试指南：** 参见 `MOBILE_APP_BUILD_GUIDE.md`
- `环境准备（JDK、Android Studio、SDK 配置）
- 模拟器和真机测试步骤
- APK 打包（Debug 和 Release）
- 调试技巧（Chrome DevTools、日志、网络抓包）
- 常见问题解决方案

**Mobile App Features:**
- **Target users:** Students (学生端)
- **Platform:** Android (iOS support requires macOS)
- **Core features:** AI tutoring, homework analysis, knowledge graph (SVG force-directed), error book, profile
- **Tech stack:** React Native 0.76, React Navigation 7, React Native Paper 5, d3-force + react-native-svg
- **5 tabs:** AI辅导 (Tutor), 作业 (Homework), 图谱 (Knowledge Graph), 错题本 (ErrorBook), 我的 (Profile)
- **Screens:** 11 screens total (Login, SessionList, Chat, HomeworkList, HomeworkDetail, ErrorList, ErrorDetail, KnowledgeGraph, Profile)
- **Shared components:** ChatBubble, PhotoPicker, HintSteps, StatusBadge, EmptyState, ChildSelector
- **TypeScript:** 0 errors (verified with `npx tsc --noEmit`)

**Note:** Mobile app requires native dependencies (react-native-svg, react-native-vector-icons, etc.). First-time setup needs Android SDK or Xcode.

## Project Structure
- `frontend/` - React 19 + TypeScript 6 + Vite 8 + Ant Design 6.x + Ant Design Charts + React Flow (家长端Web)
- `admin/` - React 19 + Vite 6 + Ant Design 5.x (管理后台，独立项目，端口3001)
- `mobile/` - React Native 0.76 + TypeScript 5.7 + React Navigation 7 + React Native Paper 5 (学生端移动App)
- `backend/` - Python 3.14 + FastAPI + SQLAlchemy 2.0 async
- `data/curriculum/` - K-12 knowledge point seed data (JSON)
- `docker-compose.yml` - PostgreSQL 16 + Redis 7 (optional for local dev)

## Key Conventions
- Backend error messages: Chinese (e.g. "知识点不存在")
- Frontend UI: Chinese (zh_CN locale)
- API prefix: `/api/`
- Auth: JWT Bearer token (HS256, 7-day expiry)
- Database: SQLite (local dev) or PostgreSQL (docker/prod), async SQLAlchemy
- Frontend proxies `/api` and `/uploads` to backend at `http://localhost:8000`
- Frontend theme: Indigo (`#6366f1`), 8px border radius

## Backend Module Map (12 routers, 69 API endpoints)

| Router file | Prefix | Tag | Endpoints |
|-------------|--------|-----|-----------|
| `api/auth.py` | `/api/auth` | 认证 | 3 (register checks system lock) |
| `api/children.py` | `/api/children` | 子女档案 | 5 |
| `api/knowledge.py` | `/api/knowledge` | 知识图谱 | 14 (+3: quick create, merge, move) |
| `api/upload.py` | `/api/upload` | 文件上传 | 2 |
| `api/learning.py` | `/api/learning` | 学习记录 | 6 |
| `api/tutor.py` | `/api/tutor` | AI辅导 | 7 (+1: summarize) |
| `api/models.py` | `/api/models` | 模型管理 | 1 |
| `api/homework.py` | `/api/homework` | 作业解析 | 9 (+1: update KP links) |
| `api/errorbook.py` | `/api/errorbook` | 错题本 | 5 |
| `api/practice.py` | `/api/practice` | 练习题 | 6 |
| `api/report.py` | `/api/report` | 学习报告 | 3 |
| `api/notes.py` | `/api/notes` | 心得体会 | 5 |
| `api/admin.py` | `/api/admin` | 后台管理 | 8 (+2: GET/PUT settings) |

Plus `GET /api/health` on app directly. FastAPI total = 83 (includes OpenAPI/docs/static routes).

## Permission System (三级权限)

| Role | 中文 | 权限 |
|------|------|------|
| `admin` | 管理员 | 所有操作 + 用户管理 + 系统设置 |
| `parent` | 正常用户 | 完整功能（CRUD + AI） |
| `readonly` | 只读用户 | 仅浏览（GET endpoints only） |

- `User.is_active` 字段控制账号启用/禁用，禁用后无法登录
- 所有 POST/PUT/DELETE 端点都添加了 `require_writable` 权限检查
- Admin API 端点需要 `require_admin` 权限
- 权限依赖在 `core/security.py`：`get_current_user`, `require_writable`, `require_admin`
- 创建首个管理员：`python -m app.scripts.create_admin`

### System Settings (系统设置)

**Database Table:** `system_settings` (singleton pattern, only 1 record with `id=1`)

**Fields:**
- `registration_enabled` (bool): 是否允许用户注册，默认 `True`
- `updated_at` (datetime): 最后更新时间

**Admin API:**
- `GET /api/admin/settings` - 获取系统设置（自动创建默认设置如不存在）
- `PUT /api/admin/settings` - 更新系统设置（需要 `registration_enabled` 字段）

**Registration Lock:**
- When `registration_enabled=False`, `POST /api/auth/register` returns `403 Forbidden` with message "系统已关闭注册，请联系管理员"
- Admin panel has a dedicated "系统设置" page with a toggle switch to enable/disable registration
- Existing users are not affected, only new registrations are blocked
- Admins can still create users via backend script: `python -m app.scripts.create_admin`

## Backend Service Layer

| Service file | Responsibility |
|---|---|
| `services/ai_service.py` | Legacy AI wrapper (backward compat for Qwen calls) |
| `services/llm_provider.py` | Multi-model abstraction: 6 providers (Qwen/ZhiPu/DeepSeek/OpenAI/Anthropic/Volcengine), 30+ default models. Uses `"provider:model"` ID format. Supports custom model lists via `{PROVIDER}_MODELS` env vars. Cross-provider multimodal fallback + text-only degradation when no vision model available. All httpx calls use `verify=False` for corporate proxy SSL bypass. |
| `services/rag_service.py` | RAG keyword retrieval + context assembly for tutoring |
| `services/homework_service.py` | OCR recognition + AI analysis + progressive hints |
| `services/practice_service.py` | AI practice problem generation + answer grading |
| `services/report_service.py` | Learning report data aggregation + AI assessment (PostgreSQL/SQLite compatible) |

### ErrorBook PDF Export (`api/errorbook.py`)

**Endpoint:** `POST /api/errorbook/export/pdf`

**Features:**
- Exports error book entries to PDF with Chinese font support (Microsoft YaHei / SimSun / SimHei)
- **Selective export**: Supports exporting only user-selected entries via `entry_ids` parameter
  - If `entry_ids` is provided, exports only those specific entries
  - If `entry_ids` is omitted, falls back to `subject`/`status` filtering
  - Frontend uses checkboxes to select entries and passes `entry_ids` to export only selected items
- **Image embedding**: Automatically downloads and embeds images into PDF
  - Supports both local file paths (`uploads/...`) and HTTP URLs
  - Uses PIL (Pillow) to resize images to fit page width (max 180mm)
  - Auto-paginates when image height exceeds remaining page space
  - Handles both `problem_image_url` and `child_attempt_image_url`
- **Content included:**
  - Problem content (text + image)
  - Student attempt (text + image)
  - AI analysis (optional, controlled by `include_analysis` param)
  - Correct solution
  - Knowledge point tags
  - Status (unresolved/resolved/mastered)
- **Filtering:** Supports filtering by `entry_ids` (priority) or `subject`/`status` (fallback)
- **Error handling:** If image download/embedding fails, continues PDF generation (logs error but doesn't crash)

**Technical details:**
- Uses `httpx.Client` (sync) to download remote images (with `verify=False` for corporate proxy)
- Uses `tempfile.NamedTemporaryFile` to save PIL images for FPDF (FPDF requires file paths, not BytesIO)
- Cleans up temp files after embedding
- Falls back to Helvetica font if no Chinese fonts available (Latin characters only)
- **PDF output:** Uses `pdf.output()` which returns bytes directly in fpdf2 (not `pdf.output(buffer)`)

**Frontend download:**
- Uses safe ASCII filenames with ISO 8601 timestamps (e.g., `errorbook_2026-05-09T12-15-30_3items.pdf`)
- Avoids Chinese characters in filenames to prevent browser download issues
- Delays DOM cleanup (100ms) to ensure download starts before cleanup

## Frontend Page Map (10 pages, 9 menu items)

| Page | Route | Menu label | Icon |
|------|-------|------------|------|
| Dashboard | `/` | 学习概览 | DashboardOutlined |
| Knowledge | `/knowledge` | 知识体系 | ApartmentOutlined |
| Learning | `/learning` | 学习记录 | BookOutlined |
| Tutor | `/tutor` | AI 辅导 | RobotOutlined |
| Homework | `/homework` | 作业解析 | FormOutlined |
| ErrorBook | `/errorbook` | 错题本 | FileExclamationOutlined |
| Practice | `/practice` | 举一反三 | ThunderboltOutlined |
| Report | `/report` | 学习报告 | BarChartOutlined |
| Profile | `/profile` | 孩子档案 | UserOutlined |
| Login | `/login` | (no menu) | - |

**Note:** Knowledge page uses `position: fixed` for PointDetailPanel (right-side detail overlay) to avoid CSS flex layout conflicts with the canvas. The panel slides in from right with animation when a node is focused.

## Frontend Service Map

| Service | API prefix | Methods |
|---------|-----------|---------|
| `authService` | `/api/auth` | register, login, getMe |
| `childrenService` | `/api/children` | list, get, create, update, remove |
| `knowledgeService` | `/api/knowledge` | listPoints, getPoint, createPoint, updatePoint, deletePoint, getGraph, listRelations, createRelation, deleteRelation, updateMastery, getMasteryList, quickCreate, mergePoints |
| `uploadService` | `/api/upload` | uploadImage, uploadVideo |
| `learningService` | `/api/learning` | list, get, create, update, remove, extractKnowledge |
| `tutorService` | `/api/tutor` | createSession, listSessions, getSession, deleteSession, chat, chatStream (SSE), summarize |
| `modelsService` | `/api/models` | list |
| `homeworkService` | `/api/homework` | create, list, get, remove, analyze, getHint, submitAttempt, updateStatus, updateKnowledgePoints |
| `errorBookService` | `/api/errorbook` | getStats, list, batchUpdateStatus, exportPdf, getKnowledgeSummary |
| `practiceService` | `/api/practice` | generate, list, get, submitAnswer, getStats, remove |
| `reportService` | `/api/report` | getReport, getTrend, getSubjectDetail |
| `notesService` | `/api/notes` | list, get, create, update, remove |

## Cross-Feature Navigation & Integration

The app supports seamless navigation between features via URL parameters and clickable UI elements:

### ErrorBook ↔ Knowledge Graph
- **ErrorBook → Knowledge**: Click any knowledge point tag (in detail modal or 薄弱知识点 summary) → navigates to `/knowledge?focus={kpId}` and focuses that node in the graph
- **Knowledge → ErrorBook**: Click any error entry in the PointDetailPanel "关联错题" section → navigates to `/errorbook?entry={entryId}` and auto-opens the detail modal
- **Edit KP links in ErrorBook**: Detail modal has "编辑" button for knowledge points section:
  - Search and link existing KPs (multi-select dropdown)
  - Quick-create new KP with just a title (auto-links after creation)
  - Remove KP links (closable tags)
  - Saves via `PUT /api/homework/{entry_id}/knowledge-points`

### Tutor → ErrorBook
- **Export conversation to ErrorBook**: Session header has "导入错题本" button
  - Calls `POST /api/tutor/sessions/{id}/summarize` to extract problem content, stuck points, subject, suggested KPs, and image URLs via AI
  - Shows editable form pre-filled with AI summary
  - Saves to ErrorBook via `POST /api/homework/` (creates new entry)
  - Redirects to `/errorbook` after save

### URL Parameter Support
- `/knowledge?focus=<kp_id>` — auto-focuses the specified knowledge point node on page load
- `/errorbook?entry=<entry_id>` — auto-opens the detail modal for the specified error book entry on page load

### Backend Endpoints for Cross-Feature Integration
- `POST /api/knowledge/points/quick` — quick-create KP with just `{title}`, defaults to `subject="other"`, `grade=7`, `source="manual"`
- `POST /api/knowledge/points/merge` — merge two knowledge points: `{source_id, target_id}`. Transfers all relations, mastery records, error book links, and learning record links from source to target, then deletes source.
- `PUT /api/homework/{entry_id}/knowledge-points` — update KP links for an error book entry: `{knowledge_point_ids: [1, 2, 3]}`
- `POST /api/tutor/sessions/{session_id}/summarize` — AI-powered conversation summary for export: returns `{problem_content, stuck_points, subject, suggested_knowledge_points[], image_urls[]}`

## Knowledge Point Management

### Hierarchical Structure Support

Knowledge points support **multi-level hierarchy** through the `parent_id` field:

- **Creating points:**
  - Root-level points: Leave "父知识点" field empty
  - Child points: Select any existing point as parent (dropdown shows full hierarchy path, e.g., "数学 > 代数 > 一元方程")
  - Quick create child: Right-click on any point → "创建子知识点" (automatically sets parent)

- **Hierarchy rules:**
  - Any point can have one parent
  - Any point can have multiple children
  - Supports unlimited nesting depth (e.g., 学科 > 章节 > 单元 > 知识点 > 细分点)
  - Prevents circular references: Cannot set self or any descendant as parent

- **Hierarchy display:**
  - Parent dropdown in create/edit modal shows full path (e.g., "高中数学 > 函数 > 二次函数")
  - Modal title shows parent when creating child (e.g., "创建子星球 (父: 二次函数)")

### Canvas Visualization (UniverseCanvas.tsx)

The knowledge graph canvas uses a **breadcrumb drill-down** approach for multi-level hierarchies:

- **Default view (概览模式):**
  - Shows only root-level knowledge points (galaxies) positioned in a grid by chapter
  - Each galaxy's size scales with its difficulty + direct children count
  - Children are "absorbed" into the galaxy glow (not individually visible)

- **Focus mode (聚焦模式):**
  - Click any node → it becomes the "drill center" (the node whose children are expanded)
  - If the clicked node has children → it becomes the drill center
  - If the clicked node is a leaf → its parent becomes the drill center, and the leaf is highlighted
  - Drill center's children are displayed as orbital "stars" in a ring around it
  - All other nodes fade to 25% opacity; connected nodes (via relations) glow at full brightness

- **Deep hierarchy navigation:**
  - Clicking a child node that itself has children → drills deeper (that child becomes the new center)
  - Breadcrumb trail appears at top-left showing path: `🌌 概览 › Root › Parent › Current`
  - Each breadcrumb segment is clickable to navigate back up the hierarchy
  - Clicking empty space → goes up one level (to parent of current drill center)
  - At root level, clicking empty space → exits to overview

- **Cross-grade & cross-subject connections:**
  - Relations can connect knowledge points across different grades and subjects (e.g., 物理 → 数学, 高一 → 高二)
  - When filtering by subject/grade, connected nodes from other subjects/grades are still shown as "external nodes"
  - External nodes are marked with an **orange dashed border** and display their subject/grade label below the node name
  - Backend query uses `OR` logic: includes edges where either endpoint matches the filter, then fetches the other endpoint
  - Legend in toolbar shows: 🟠 "跨年级/跨学科连接"

- **Camera behavior:**
  - Auto-zooms when drilling deeper (zoom increases ~5% per level)
  - Focuses on the drill center's world position (computed recursively from root)
  - Smooth lerp animation for camera transitions

- **Technical details:**
  - `buildLayout()` positions only root galaxies; children are positioned dynamically via `positionChildren()`
  - `computeNodeWorldPosition()` recursively walks up to root, then positions down level-by-level
  - `getDrillCenter()` determines which node's children to expand (self if has children, else parent)
  - `getAncestorPath()` builds breadcrumb trail by walking up `parent_id` chain (with circular ref protection)
  - `isExternalNode()` checks if a node's subject/grade differs from current filter

### Operations Available in Knowledge Graph Page

**Right-click context menu on any knowledge point node:**

1. **编辑知识点** — Edit point details (title, subject, grade, difficulty, parent, etc.)
2. **创建子知识点** — Quick-create a child point with this point preset as parent
3. **建立航路** — Create a relation (prerequisite/extension/parallel) to another point (supports cross-grade/cross-subject)
4. **合并知识点** — Merge this point into another point:
   - Opens modal to select source and target points
   - Transfers all associations (relations, mastery, error book, learning records)
   - Deletes source point after merge
   - **Warning:** This operation is irreversible
5. **删除知识点** — Delete point with confirmation dialog:
   - Shows warning about cascading deletion of relations and mastery records
   - Requires explicit confirmation
   - **Warning:** This operation is irreversible

**Merge Logic:**
- All `KnowledgeRelation` records (both `from_point_id` and `to_point_id`) are updated to point to target
- Duplicate relations are automatically removed
- `KnowledgeMastery` records are transferred; if both source and target have mastery for same child, keeps higher level
- `ErrorBookEntry.knowledge_point_ids` JSON arrays are updated across all entries
- `LearningRecord.extracted_knowledge_ids` JSON arrays are updated across all records
- Source point is deleted after all transfers complete

## Data Models (SQLAlchemy)

All models in `backend/app/models/models.py`:

| Model | Table | Key relationships |
|-------|-------|-------------------|
| `User` | `users` | 1:N → ChildProfile |
| `ChildProfile` | `children_profiles` | FK user_id; 1:N → ErrorBookEntry, LearningRecord, ChatSession, KnowledgeMastery |
| `KnowledgePoint` | `knowledge_points` | Self-referencing parent_id; M:N via KnowledgeRelation |
| `KnowledgeRelation` | `knowledge_relations` | from_point_id, to_point_id (prerequisite/extension/parallel) |
| `KnowledgeMastery` | `knowledge_mastery` | FK child_id + knowledge_point_id (unique together) |
| `LearningRecord` | `learning_records` | FK child_id; extracted_knowledge_ids (JSON) |
| `ChatSession` | `chat_sessions` | FK child_id; 1:N → ChatMessage |
| `ChatMessage` | `chat_messages` | FK session_id |
| `ErrorBookEntry` | `error_book` | FK child_id; 1:N → PracticeProblem |
| `PracticeProblem` | `practice_problems` | FK error_book_id (CASCADE) |
| `StudyNote` | `study_notes` | FK child_id (CASCADE), FK knowledge_point_id (SET NULL), FK error_book_id (SET NULL) |

## AI Model Configuration

Environment variables in `backend/.env`:

**API Keys (配置至少一个 provider 的 API Key):**

| Variable | Provider | Required |
|----------|----------|----------|
| `DASHSCOPE_API_KEY` | Qwen (通义千问) | At least one provider |
| `ZHIPU_API_KEY` | ZhiPu (智谱) | At least one provider |
| `DEEPSEEK_API_KEY` | DeepSeek | At least one provider |
| `OPENAI_API_KEY` | OpenAI | At least one provider |
| `OPENAI_API_BASE` | OpenAI (custom base URL) | Optional |
| `ANTHROPIC_API_KEY` | Anthropic | At least one provider |
| `VOLCENGINE_API_KEY` | 火山方舟 (Volcengine Ark / 豆包) | At least one provider |
| `VOLCENGINE_API_BASE` | 火山方舟 (custom base URL) | Optional |
| `DEFAULT_MODEL_ID` | Default model (e.g. `deepseek:deepseek-chat`) | Optional |

**Custom Model Lists (覆盖内置默认模型):**

| Variable | Description |
|----------|-------------|
| `QWEN_MODELS` | 自定义通义千问模型列表 |
| `ZHIPU_MODELS` | 自定义智谱模型列表 |
| `DEEPSEEK_MODELS` | 自定义 DeepSeek 模型列表 |
| `OPENAI_MODELS` | 自定义 OpenAI 模型列表 |
| `ANTHROPIC_MODELS` | 自定义 Anthropic 模型列表 |
| `VOLCENGINE_MODELS` | 自定义火山方舟模型列表 |

Format: comma-separated model IDs. Add `*` suffix for multimodal models.
Models with "vl", "vision", "4o", "4v" in name are auto-detected as multimodal.
Example: `VOLCENGINE_MODELS=kimi-k2.6,minimax-m2.7,doubao-seed-2.0-lite*,glm-5.1`

**Volcengine Coding Plan endpoint note:** The `/api/coding/v3/` endpoint supports these models: kimi-k2.6, minimax-m2.7, doubao-seed-2.0-lite, glm-5.1, glm-5.1-air, claude-sonnet-4, claude-3-5-haiku. It does NOT support deepseek/gpt/gemini/doubao-seed-2.0.

**Volcengine image support (实测):** Only `doubao-seed-2.0-lite`, `claude-sonnet-4`, `claude-3-5-haiku` actually process images. `kimi-k2.6`, `minimax-m2.7`, `glm-5.1`, `glm-5.1-air` silently ignore image_url content (API returns 200 but model sees no image). Mark only working models with `*`.

**Multimodal fallback:** When `call_llm_multimodal` or `stream_llm` is called with images but the current model doesn't support multimodal, the system: (1) tries other models in the same provider, (2) tries other configured providers, (3) falls back to text-only with images stripped.

If no API keys are configured, AI features return mock/fallback data instead of failing.

## Environment Notes
- System Python is 3.14 — use `--only-binary :all:` when installing packages
- SSL certificate issues exist on this machine (corporate proxy):
  - Backend: all httpx calls in `llm_provider.py` already use `verify=False`
  - Frontend: start with `NODE_TLS_REJECT_UNAUTHORIZED=0 npm run dev` if needed
  - pip: use `--trusted-host pypi.org --trusted-host files.pythonhosted.org` if needed
- Windows: always set `PYTHONIOENCODING=utf-8` before running backend/scripts (see Troubleshooting)
- SQLite is the default local dev database (no Docker required)
- `aiosqlite` and `bcrypt` must be installed (not in requirements.txt, install separately if missing)

## Troubleshooting

### 1. Registration / API returns 500 Internal Server Error
**Symptom:** `POST /api/auth/register` returns `500 Internal Server Error` with no traceback in uvicorn logs.

**Root cause:** SQLite database file locked or corrupted — typically caused by multiple Python processes accessing `zhixue_dev.db` simultaneously, or a stale process holding the file open.

**Fix:**
```bash
# Kill all Python processes holding the DB
taskkill //F //IM python.exe          # Windows
# pkill -f python                     # Linux/Mac

# Delete the stale DB and restart
cd backend
rm -f zhixue_dev.db
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000
# Tables are auto-recreated on startup

# Re-seed if needed
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge
```

### 2. UnicodeEncodeError (Windows cp1252)
**Symptom:** Running seed script or uvicorn on Windows fails with:
```
UnicodeEncodeError: 'charmap' codec can't encode characters in position 0-1: character maps to <undefined>
```

**Root cause:** Windows default console encoding is cp1252, which cannot display Chinese characters.

**Fix:** Always prefix Python commands with `PYTHONIOENCODING=utf-8`:
```bash
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge
```

### 3. Port 3000 already in use
**Symptom:** `npm run dev` outputs `Port 3000 is in use, trying another one...` and starts on 3001+.

**Fix:** Either kill the process using port 3000 or just use the new port. The Vite proxy still works on any port.
```bash
# Find and kill the process on port 3000 (Windows)
netstat -ano | findstr :3000
taskkill //PID <pid> //F
```

### 4. SSL certificate errors (corporate proxy)
**Symptom:** `pip install` fails with SSL errors; AI API calls fail with certificate verification errors.

**Fix:**
```bash
# pip install
pip install --trusted-host pypi.org --trusted-host files.pythonhosted.org --only-binary :all: -r requirements.txt

# npm install
NODE_TLS_REJECT_UNAUTHORIZED=0 npm install

# Backend AI calls: already handled (verify=False in llm_provider.py)
```

### 5. AI features return mock data or "AI服务未配置"
**Symptom:** Knowledge extraction returns `"示例知识点 - AI服务未配置"`. Tutor/homework/practice features don't work.

**Root cause:** No AI provider API keys configured.

**Fix:** Edit `backend/.env` and add at least one API key:
```env
DEEPSEEK_API_KEY=sk-xxx
# or
DASHSCOPE_API_KEY=sk-xxx
# then optionally set default model
DEFAULT_MODEL_ID=deepseek:deepseek-chat
```
Restart the backend after editing `.env`.

### 6. ModuleNotFoundError: aiosqlite / bcrypt
**Symptom:** Backend fails to start with `ModuleNotFoundError: No module named 'aiosqlite'` or `No module named 'bcrypt'`.

**Fix:**
```bash
pip install --only-binary :all: aiosqlite bcrypt
```

### 7. Backend starts but frontend can't reach API
**Symptom:** Frontend shows network errors. `curl http://localhost:3000/api/health` fails.

**Diagnosis:**
```bash
# Check backend is actually running
curl http://localhost:8000/api/health
# Should return: {"status":"ok","message":"知学API运行正常"}

# Check frontend dev server port (may not be 3000)
# Look at Vite output for actual port
```

**Common causes:**
- Backend not running (start uvicorn first)
- Backend crashed silently (check terminal for errors)
- Frontend on different port than expected (Vite auto-increments)

### 8. Database schema out of sync
**Symptom:** SQLAlchemy errors about missing columns or tables after code changes.

**Fix (dev only — safe to reset):**
```bash
cd backend
rm -f zhixue_dev.db
# Restart uvicorn — tables auto-recreate
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000
# Re-seed knowledge data
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge
```

### 9. How to see full error tracebacks
By default, uvicorn with `--reload` may swallow some tracebacks. To get full debug output:
```bash
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --port 8000 --log-level debug
```
Or add temporary exception logging in the endpoint you're debugging.

### 10. PDF export timeout (AxiosError: timeout of 30000ms exceeded)
**Symptom:** Clicking "导出 PDF" button fails with timeout error in browser console.

**Root cause:** Default axios timeout (30s) is too short for PDF generation with images.

**Fix:**
1. **Already fixed in code**: `frontend/src/services/index.ts` sets `timeout: 120000` (2 minutes) for PDF export
2. **Already fixed in code**: `frontend/vite.config.ts` sets proxy `timeout: 120000`
3. **Must restart frontend dev server** to apply Vite config changes:
   ```bash
   # Stop current server (Ctrl+C)
   cd frontend
   npm run dev  # Restart
   ```

**Verification:**
```bash
# Test backend directly (should complete in ~2 seconds)
curl -X POST http://localhost:8000/api/errorbook/export/pdf \
  -H "Authorization: Bearer <token>" \
  -d '{"child_id":X,"entry_ids":[...],"include_analysis":true}' \
  --output test.pdf -w "\nTime: %{time_total}s\n"
```

If still timing out after 120s, check:
- Backend logs for errors
- Network tab in browser DevTools for actual request time
- Consider reducing number of entries or images per export

## Development Phases

| Phase | Status | Description |
|-------|--------|-------------|
| 1 | Done | 基础框架 (认证 + 档案 + UI 骨架) |
| 2 | Done | 知识体系 (图谱 + 课纲 + React Flow 可视化) |
| 3 | Done | 学习记录 (上传 + AI 提取知识点) |
| 4 | Done | AI 辅导 (RAG + SSE 流式聊天) |
| - | Done | 多模型架构重构 (6 providers, 30+ models, 级联选择UI, 跨 provider 多模态降级) |
| 5 | Done | 作业解析 (OCR + 分析 + 渐进提示) |
| 6 | Done | 错题本 (统计 + 批量操作 + PDF 导出 + 图片嵌入) |
| 7 | Done | 举一反三 (AI 生成练习题 + 批改) |
| 8 | Done | 学习报告 (周/月报告 + 图表 + AI评语) |
| 9 | Done | 跨功能集成 (ErrorBook ↔ Knowledge 双向导航 + KP 编辑 + Tutor → ErrorBook 导出) |
| 10 | Done | 知识图谱优化 (力导向布局 + 层次管理 + 双向导航 + 参数调优) |
| 11 | Done | 知识图谱交互增强 (框选 + 多选 + 拖动 + 位置持久化) |

## Knowledge Graph Interaction Enhancement (Phase 11)

### Multi-Selection and Drag-and-Drop

**Implementation:** `frontend/src/pages/Knowledge/UniverseCanvas.tsx`

**Features:**
1. **Box Selection**: Drag on empty space → draw selection rectangle → select all nodes inside
2. **Ctrl+Click Multi-Select**: Ctrl+click to toggle node selection
3. **Drag Selected Nodes**: Click and drag selected nodes → all selected nodes move together
4. **Position Persistence**: Custom positions saved to localStorage by subject+grade
5. **Reset Layout**: Button to clear custom positions and restore algorithm layout

**Interaction Logic:**
- **Empty space drag** → Box selection (draw blue rectangle)
- **Ctrl+click node** → Toggle selection (add/remove from set)
- **Click selected node** → Drag nodes (batch move)
- **Click unselected node** → Pan canvas (existing behavior)
- **Shift+click node** → Connect mode (existing behavior)

**State Management:**
```typescript
const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
const customPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
const [layoutVersion, setLayoutVersion] = useState(0);
```

**Position Persistence:**
- **Storage key**: `knowledge-layout-${subject}-${grade}`
- **Format**: `{ positions: { nodeId: {x, y}, ... }, timestamp, version }`
- **Auto-load**: On subject/grade change
- **Auto-save**: After drag operation
- **Reset**: Clear localStorage + reload layout

**Visual Feedback:**
- Selected nodes: Blue border (`#6366f1`), 3px width
- Selection rectangle: Semi-transparent blue (`rgba(99, 102, 241, 0.1)`)
- Reset button: Top-right corner (only shown when custom positions exist)

**Files Modified:**
- `frontend/src/pages/Knowledge/UniverseCanvas.tsx` - Multi-selection, drag-and-drop, persistence
- `frontend/src/pages/Knowledge/index.tsx` - Reset layout callback

**Documentation:**
- `KNOWLEDGE_INTERACTION_PLAN.md` - Implementation plan
- `KNOWLEDGE_INTERACTION_COMPLETE.md` - Completion summary
- `UNIVERSE_CANVAS_MODIFICATIONS.md` - Modification checklist

## Knowledge Graph Layout Optimization (Phase 10)

### Force-Directed Layout Algorithm

**Implementation:** `frontend/src/pages/Knowledge/UniverseCanvas.tsx` (lines 154-339)

**Three-layer distance system:**
1. **Minimum distance**: 120px (prevents overlap, ensures clickability)
2. **Ideal distance**: 180px (comfortable spacing for connected points)
3. **Galaxy spacing**: 1200px (chapter centers, 6-10× point spacing)

**Distance ratios:**
```
Min : Ideal : Galaxy
120 : 180   : 1200
1   : 1.5   : 10
```

**Key parameters:**
- Iterations: 200 (better convergence)
- Spring constant: 0.2 (pulls connected nodes together)
- Repulsion constant: 30000 (pushes all nodes apart)
- Chapter cohesion: 0.08 (pulls same-chapter nodes together)
- Damping: 0.88 (simulated annealing)

**Differential repulsion:**
- Same chapter: 1.0× (full repulsion, prevents crowding)
- Different chapters: 0.3× (weaker repulsion, allows galaxies to be closer)

**User experience:**
- ✅ Knowledge points have comfortable spacing (120-180px)
- ✅ Chapters form distinct "galaxies" with clear separation (1200px)
- ✅ Related points cluster together naturally
- ✅ Requires panning to navigate between galaxies (航行感)

### Hierarchy Management

**Backend:** `POST /api/knowledge/points/move` (lines 277-334 in `knowledge.py`)
- Move knowledge point to new parent
- Circular dependency detection (recursive algorithm)
- Validates source/target existence

**Frontend:** Right-click menu on knowledge points
- "移动到..." (Move to...) - Select new parent from tree
- "设为独立知识点" (Make independent) - Remove parent

**Icons:**
- `DragOutlined` - Move to...
- `DisconnectOutlined` - Make independent

### Bidirectional Navigation

**Implementation:** `frontend/src/pages/Knowledge/PointDetailPanel.tsx` (lines 324-503)

**Split connections into two groups:**
1. **← 前置知识点 (Incoming)**: Edges where current node is target
2. **→ 后续知识点 (Outgoing)**: Edges where current node is source

**Features:**
- Each group shows count and list
- All connections clickable for navigation
- Supports cross-grade and cross-subject exploration

**Documentation:**
- `FORCE_DIRECTED_LAYOUT.md` - Algorithm details and parameters
- `KNOWLEDGE_HIERARCHY.md` - Hierarchy management guide
- `KNOWLEDGE_NAVIGATION.md` - Bidirectional navigation guide
- `LAYOUT_OPTIMIZATION.md` - Parameter tuning summary

## Admin Panel Features

**Pages (3 total):**
1. **Dashboard** (`/`) - System statistics overview
   - Total users, active users, readonly users, admin users
   - Total children, knowledge points, error entries, chat sessions, practice problems
2. **UserList** (`/users`) - User management
   - Search by username/email
   - Filter by role (admin/parent/readonly) and active status
   - View user details, update role, enable/disable account, delete user
3. **Settings** (`/settings`) - System settings ⭐ NEW
   - **Registration Lock**: Toggle switch to enable/disable user registration
   - Visual indicator (lock/unlock icon) shows current status
   - Alert messages explain the impact of each setting
   - Last updated timestamp

**Navigation:**
- Sidebar menu with 3 items: 系统概览, 用户管理, 系统设置
- Header shows current admin username + logout button

**Security:**
- All pages require `role=admin` authentication
- Non-admin users are rejected at login with "需要管理员权限" error
- Admins cannot modify their own role or disable their own account
- Admins cannot delete their own account
