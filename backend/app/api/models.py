"""
模型列表 API

提供可用 LLM 模型的查询接口，前端据此渲染模型选择器。
"""

from fastapi import APIRouter

from app.services.llm_provider import get_available_models, get_provider_registry
from app.core.config import get_settings

router = APIRouter()
settings = get_settings()


@router.get("/")
async def list_models():
    """
    获取所有已配置的可用模型列表。

    返回格式:
    {
        "models": [...],
        "default_model_id": "qwen:qwen-max",
        "providers": [{"id": "qwen", "name": "通义千问"}, ...]
    }
    """
    models = get_available_models()
    registry = get_provider_registry()

    available_providers = [
        {"id": p.id, "name": p.name}
        for p in registry.values()
        if p.is_available
    ]

    return {
        "models": models,
        "default_model_id": settings.DEFAULT_MODEL_ID,
        "providers": available_providers,
    }
