# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ZhiXue (知学) is a K-12 intelligent tutoring system with knowledge graph visualization and multi-model AI integration. Three client apps share one backend:

- **frontend/** — React 19 + Vite 8 + Ant Design 6.x + React Flow (parent web portal, port 3000)
- **admin/** — React 19 + Vite 6 + Ant Design 5.x (admin panel, port 3001)
- **mobile/** — React Native 0.85 + React Navigation 7 + React Native Paper 5 (student app, Android)
- **backend/** — Python 3.14 + FastAPI + SQLAlchemy 2.0 async (port 8000)

Note: `frontend/` and `admin/` directories may not yet exist locally. The `mobile/` and `backend/` directories are present.

## Build & Run Commands

### Backend
```bash
cd backend
pip install --only-binary :all: -r requirements.txt          # Python 3.14 requires --only-binary
PYTHONIOENCODING=utf-8 python -m uvicorn app.main:app --reload --port 8000  # Dev server
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge                 # Import K-12 seed data (first time)
python -m app.scripts.create_admin [username] [password]                    # Create admin (default: admin/admin123456)
```

### Frontend (if exists)
```bash
cd frontend && npm install && npm run dev       # Dev at :3000 (auto-increments)
npm run build                                   # tsc -b && vite build
npx tsc --noEmit                                # Type check
```

### Admin (if exists)
```bash
cd admin && npm install && npm run dev          # Dev at :3001
npx tsc --noEmit                                # Type check
```

### Mobile
```bash
cd mobile && npm install --legacy-peer-deps     # React 19 compat requires --legacy-peer-deps
npm start                                       # Metro bundler
npm run android                                 # Android (needs Android Studio)
npx tsc --noEmit                                # Type check
```

### Infrastructure
- **SQLite (default local dev):** `DATABASE_URL=sqlite+aiosqlite:///./zhixue_dev.db` in `backend/.env` — tables auto-created on startup
- **PostgreSQL + Redis:** `docker compose up -d` — then set `DATABASE_URL=postgresql+asyncpg://zhixue:zhixue_dev_2024@localhost:5432/zhixue`

### Database reset (dev only)
```bash
cd backend && rm -f zhixue_dev.db
# Restart uvicorn (auto-creates tables), then re-seed
PYTHONIOENCODING=utf-8 python -m app.scripts.seed_knowledge
```

## Architecture

### Backend (FastAPI)

Entry point: `backend/app/main.py` — registers all routers, auto-creates tables via `lifespan`, mounts `/uploads` static files.

**Key layers:**
- `app/api/` — 13 router files, each mapped to `/api/{prefix}`. All endpoints use JWT auth deps from `core/security.py`.
- `app/services/` — Business logic. `llm_provider.py` is the multi-model abstraction (6 providers, 30+ models). Other services (rag, homework, practice, report) call it.
- `app/models/models.py` — All 12 SQLAlchemy models in one file. Uses `mapped_column` style with async relationships.
- `app/core/` — `config.py` (Pydantic Settings + `.env`), `database.py` (async engine + session), `security.py` (JWT + bcrypt + permission deps).
- `app/schemas/schemas.py` — Pydantic request/response schemas.

**Permission system:** Three roles — `admin`, `parent`, `readonly`. Security deps: `get_current_user` → `require_writable` (blocks readonly) → `require_admin` (admin only). Registration can be locked via `SystemSettings.registration_enabled`.

**LLM provider system** (`services/llm_provider.py`):
- Model IDs use `"provider:model"` format (e.g. `deepseek:deepseek-chat`)
- 6 providers: Qwen, ZhiPu, DeepSeek, OpenAI, Anthropic, Volcengine
- Custom model lists via `{PROVIDER}_MODELS` env vars (comma-separated, `*` suffix = multimodal)
- Multimodal auto-fallback: same provider → other provider → text-only degradation
- Anthropic uses its own Messages API; all others use OpenAI-compatible format
- All httpx calls use `verify=False` (corporate proxy SSL bypass)
- No API keys configured → AI features return mock data, other features work normally

### Frontend (if exists)

- `src/pages/` — 10 pages, 9 sidebar menu items (Dashboard, Knowledge, Learning, Tutor, Homework, ErrorBook, Practice, Report, Profile)
- `src/services/` — 12 API service modules, one per backend router
- `src/stores/` — Zustand state management
- `src/types/` — 55+ TypeScript type definitions
- Knowledge graph: `UniverseCanvas.tsx` — **enhanced force-directed layout** with hierarchical clustering, anti-overlap, breadcrumb drill-down, multi-selection, drag, position persistence

#### Knowledge Graph Layout Algorithm

The frontend knowledge graph uses an optimized force-directed layout with the following design principles:

**1. Anti-Overlap Mechanism**
- Dynamic minimum distance based on node radii: `(r1 + r2) * 1.5 + 40px`
- Extra repulsion force (3x) when nodes overlap
- Cross-grade nodes get additional 1.5x repulsion multiplier
- Iterations increased to 400 for stable convergence
- Strong repulsion coefficient: `8000`

**2. Hierarchical Clustering**
- **Parent-Child Gravity**: Strong attraction between parent and child nodes
  - Ideal distance: `parentRadius + 60 + sqrt(childCount) * 10`
  - Force coefficient: `0.8` (stronger than chapter cohesion)
- **Chapter Cohesion**: Weaker attraction to chapter centers (`0.06`)

**3. Relationship-Based Spring Forces**
Different relation types have different ideal distances:

| Relation Type | Ideal Distance | Description |
|--------------|----------------|-------------|
| `parent_child` | 90px | Tight clustering for hierarchy |
| `prerequisite` | 160px | Closer for learning sequence |
| `extension` | 240px | Medium distance for related concepts |
| `parallel` | 280px | Further for parallel topics |

**4. Child Node Orbital Layout**
- Dynamic orbit radius based on child count and sizes
- Sorted by mastery level (higher mastery = top position)
- Radius variation for large children to prevent overlap

**Key Parameters:**
```typescript
const iterations = 400;        // Increased for stability
const c_rep = 8000;            // Strong repulsion for anti-overlap
const c_spring = 0.12;         // Gentle spring
const c_chapter = 0.05;        // Weak chapter cohesion
const c_hierarchy = 1.0;       // Strong parent-child gravity
const crossGradeRepulsion = 1.5; // Extra repulsion for cross-grade nodes
```

**View Modes:**
- **Overview Mode**: All galaxy nodes (parent knowledge points) visible with force-directed layout
- **Focus Mode**: Selected node centered, children arranged in orbital ring, related nodes at relationship-appropriate distances

- Vite proxies `/api` and `/uploads` to `http://localhost:8000`
- Theme: Indigo `#6366f1`, 8px border radius

### Mobile

- `src/screens/` — 11 screens (Login, Tutor, Homework, KnowledgeGraph, ErrorBook, Profile)
- `src/services/` — API layer (auth, children, homework, knowledge, tutor, errorbooks, upload)
- `src/stores/` — Zustand (authStore, childStore)
- `src/utils/sseClient.ts` — SSE streaming for AI tutor
- Knowledge graph: SVG-based force-directed layout (d3-force + react-native-svg) with **hierarchical focus mode**

#### Knowledge Graph Hierarchy (Focus Mode)

The knowledge graph implements a hierarchical browsing system to handle large numbers of knowledge points without UI clutter:

**Two View Modes:**
- **Root View** — Shows only top-level knowledge points (nodes without `parent_id`). Clean, uncluttered entry point.
- **Focus View** — Centers on a selected node, displaying it with its descendants (up to configurable depth) and related connections.

**Key Files:**
- `src/screens/Knowledge/KnowledgeGraphScreen.tsx` — State management, filtering logic, navigation UI
- `src/screens/Knowledge/ForceGraph.tsx` — Visual rendering, force simulation, node styling

**State Management:**
```typescript
focusMode: 'root' | 'node'          // Current view mode
focusNodeId: string | null           // Center node in focus mode
visibleDepth: number                 // How many levels of children to show (1-3)
focusHistory: string[]               // Navigation stack for back button
```

**Node Filtering Logic:**
- Root view: `nodes.filter(n => n.parent_id === null)`
- Focus view: Recursive collection of focus node + children up to `visibleDepth`, plus connected nodes

**Visual Hierarchy:**
| Node Type | Size | Style |
|-----------|------|-------|
| Focus center | MAX_RADIUS (36px) | Golden stroke, glow effect |
| Direct children | 75% of max | Solid border |
| Grandchildren | 55% of max | Slight dashed border |
| Deeper nodes | 40% of max | More transparent |

**Parent Nodes:** Display an orange badge with child count in top-right corner.

**Navigation:**
- Tap parent node in root view → Enter focus mode
- Back button → Return to previous focus node
- "Return to Root" button → Exit to root view
- Depth selector (1/2/3) → Adjust visible levels

**Creating with Parent Selection:**
When creating a new knowledge point, users can select parent via:
1. "Top-level" option (no parent)
2. Currently selected node (default if one selected)
3. Search modal to find any node by name (shows hierarchy path like "数学 > 代数 > 方程")

**Implementation Notes:**
- Force simulation uses stronger radial force in focus mode to arrange children around center
- Parent-child links have shorter distance (50px) and higher strength (2.0) than relation links
- Focus node attracts more strongly in charge force (-500 vs -150)

## Conventions

- All UI text and backend error messages are in Chinese
- API prefix: `/api/`
- Auth: JWT Bearer token (HS256, 7-day expiry), `tokenUrl=/api/auth/login`
- Frontend locale: zh_CN
- Windows: always prefix Python commands with `PYTHONIOENCODING=utf-8`
- pip install: always use `--only-binary :all:` (Python 3.14 compatibility)
- SSL bypass: `verify=False` on all httpx calls; `NODE_TLS_REJECT_UNAUTHORIZED=0` for npm if needed
- SQLite is the default local dev DB (no Docker required)
- `aiosqlite` and `bcrypt` must be installed separately if missing (not in requirements.txt)

## Cross-Feature Navigation

- `/knowledge?focus=<kp_id>` — auto-focuses knowledge point node
- `/errorbook?entry=<entry_id>` — auto-opens error book detail modal
- ErrorBook → Knowledge: click KP tag → navigates to graph
- Knowledge → ErrorBook: click error in PointDetailPanel → navigates to errorbook
- Tutor → ErrorBook: "导入错题本" button → AI summarizes conversation → creates error entry
