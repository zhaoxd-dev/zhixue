from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.database import engine, Base
from app.core.config import get_settings
from app.api import auth, children, knowledge, upload, learning, tutor, models, homework, errorbook, practice, report, notes, admin

# 导入所有模型, 确保 Base.metadata 包含所有表定义
import app.models.models  # noqa: F401

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期: 启动时创建数据库表和上传目录"""
    import os
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(
    title="知学 ZhiXue API",
    description="知识图谱驱动的智能辅导平台后端API",
    version="0.2.0",
    lifespan=lifespan,
)

# CORS 中间件 (开发环境允许所有来源)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 静态文件服务 - 上传的图片/视频
import os
if os.path.isdir(settings.UPLOAD_DIR):
    app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# 注册路由
app.include_router(auth.router, prefix="/api/auth", tags=["认证"])
app.include_router(children.router, prefix="/api/children", tags=["子女档案"])
app.include_router(knowledge.router, prefix="/api/knowledge", tags=["知识图谱"])
app.include_router(upload.router, prefix="/api/upload", tags=["文件上传"])
app.include_router(learning.router, prefix="/api/learning", tags=["学习记录"])
app.include_router(tutor.router, prefix="/api/tutor", tags=["AI辅导"])
app.include_router(models.router, prefix="/api/models", tags=["模型管理"])
app.include_router(homework.router, prefix="/api/homework", tags=["作业解析"])
app.include_router(errorbook.router, prefix="/api/errorbook", tags=["错题本"])
app.include_router(practice.router, prefix="/api/practice", tags=["练习题"])
app.include_router(report.router, prefix="/api/report", tags=["学习报告"])
app.include_router(notes.router, prefix="/api/notes", tags=["心得体会"])
app.include_router(admin.router, prefix="/api/admin", tags=["后台管理"])


@app.get("/api/health")
async def health_check():
    """健康检查"""
    return {"status": "ok", "message": "知学API运行正常"}