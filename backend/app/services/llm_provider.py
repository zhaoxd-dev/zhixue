"""
LLM Provider 抽象层

支持多种大模型提供商的统一接口:
- 通义千问 (Qwen / DashScope)
- 智谱 (ZhiPu / GLM)
- DeepSeek
- OpenAI (GPT)
- Anthropic (Claude)
- 火山方舟 (Volcengine Ark / 豆包)

大多数提供商使用 OpenAI 兼容 API 格式，Anthropic 使用其独有的 Messages API。
每个 provider 只需在 .env 中配置 API Key 即可启用。

自定义模型列表: 设置 {PROVIDER}_MODELS 环境变量可覆盖内置默认模型。
格式: 逗号分隔的模型 ID，多模态模型加 * 后缀。
例如: DEEPSEEK_MODELS=deepseek-chat,deepseek-reasoner
       VOLCENGINE_MODELS=doubao-1.5-pro-32k,doubao-vision-pro-32k*
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import AsyncIterator

import httpx

from app.core.config import get_settings

logger = logging.getLogger("llm_provider")


# —— Data Structures ——


@dataclass
class ModelInfo:
    """单个模型的描述信息"""
    id: str             # provider 内模型 ID, 如 "qwen-max"
    name: str           # 显示名称, 如 "通义千问 Max"
    provider_id: str    # 所属 provider ID
    is_multimodal: bool = False
    max_tokens: int = 4096
    description: str = ""

    @property
    def full_id(self) -> str:
        """全局唯一 ID: provider:model"""
        return f"{self.provider_id}:{self.id}"

    def to_dict(self) -> dict:
        return {
            "id": self.full_id,
            "model_id": self.id,
            "provider_id": self.provider_id,
            "name": self.name,
            "is_multimodal": self.is_multimodal,
            "description": self.description,
        }


@dataclass
class ProviderConfig:
    """Provider 配置"""
    id: str
    name: str
    api_url: str
    api_key: str = ""
    is_openai_compatible: bool = True
    models: list[ModelInfo] = field(default_factory=list)

    @property
    def is_available(self) -> bool:
        return bool(self.api_key)


# —— Custom Model Parsing ——

# 模型 ID 中包含以下关键词时自动标记为多模态
_MULTIMODAL_KEYWORDS = re.compile(r"v1|vision|4o|4v|multimodal|k2\.6", re.IGNORECASE)


# 常见缩写保持全大写
_UPPERCASE_TOKENS = {"glm", "gpt", "v1", "ai", "llm", "api"}


def _model_id_to_display_name(model_id: str) -> str:
    """将模型 ID 转换为可读显示名称: 'glm-5.1-air' → 'GLM 5.1 Air'"""
    parts = model_id.replace("-", " ").replace("_", " ").split()
    result: list[str] = []
    for p in parts:
        low = p.lower()
        if low in _UPPERCASE_TOKENS:
            result.append(p.upper())
        elif p.isalpha():
            result.append(p.capitalize())
        elif p[0:1].isalpha():
            # Mixed like "k2.6" → "K2.6"
            result.append(p[0].upper() + p[1:])
        else:
            result.append(p)
    return " ".join(result)


def _parse_custom_models(csv_string: str, provider_id: str) -> list[ModelInfo]:
    """
    解析逗号分隔的模型列表字符串。

    格式: model_id[*],model_id[*],...
    - model_id: 模型 ID (发送给 API 的值)
    - *: 后缀星号标记为多模态模型
    - 也会自动检测包含 v1/vision/4o 等关键词的模型为多模态

    示例: "deepseek-chat,deepseek-reasoner"
          "doubao-1.5-pro-32k,doubao-vision-pro-32k*"
    """
    models: list[ModelInfo] = []
    for item in csv_string.split(","):
        item = item.strip()
        if not item:
            continue

        # 检查 * 后缀
        explicit_multimodal = item.endswith("*")
        if explicit_multimodal:
            item = item[:-1].strip()

        is_multimodal = explicit_multimodal or bool(_MULTIMODAL_KEYWORDS.search(item))
        display_name = _model_id_to_display_name(item)

        models.append(ModelInfo(
            id=item,
            name=display_name,
            provider_id=provider_id,
            is_multimodal=is_multimodal,
            description="",
        ))
    return models


# —— Provider Registry ——


def _build_provider_registry() -> dict[str, ProviderConfig]:
    """构建所有 provider 配置。API Key 来自环境变量/Settings。"""
    settings = get_settings()

    providers: dict[str, ProviderConfig] = {}

    # —— 通义千问 (Qwen) ——
    qwen = ProviderConfig(
        id="qwen",
        name="通义千问",
        api_url="https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
        api_key=settings.DASHSCOPE_API_KEY,
    )
    if settings.QWEN_MODELS:
        qwen.models = _parse_custom_models(settings.QWEN_MODELS, "qwen")
    else:
        qwen.models = [
            ModelInfo("qwen-max", "Qwen Max", "qwen", description="通义千问旗舰模型"),
            ModelInfo("qwen-plus", "Qwen Plus", "qwen", description="通义千问增强模型"),
            ModelInfo("qwen-turbo", "Qwen Turbo", "qwen", description="通义千问高速模型"),
            ModelInfo("qwen-vl-max", "Qwen VL Max", "qwen", is_multimodal=True, description="通义千问多模态旗舰"),
            ModelInfo("qwen-vl-plus", "Qwen VL Plus", "qwen", is_multimodal=True, description="通义千问多模态增强"),
        ]
    providers["qwen"] = qwen

    # —— 智谱 (ZhiPu / GLM) ——
    zhipu = ProviderConfig(
        id="zhipu",
        name="智谱",
        api_url="https://open.bigmodel.cn/api/paas/v4/chat/completions",
        api_key=settings.ZHIPU_API_KEY,
    )
    if settings.ZHIPU_MODELS:
        zhipu.models = _parse_custom_models(settings.ZHIPU_MODELS, "zhipu")
    else:
        zhipu.models = [
            ModelInfo("glm-5.1", "GLM 5.1", "zhipu", is_multimodal=True, description="智谱 GLM 5.1 旗舰模型"),
            ModelInfo("glm-5.1-air", "GLM 5.1 Air", "zhipu", is_multimodal=True, description="智谱 GLM 5.1 Air 轻量版"),
            ModelInfo("glm-4-plus", "GLM-4 Plus", "zhipu", description="智谱旗舰模型"),
            ModelInfo("glm-4", "GLM-4", "zhipu", description="智谱标准模型"),
            ModelInfo("glm-4-flash", "GLM-4 Flash", "zhipu", description="智谱高速模型"),
            ModelInfo("glm-4v-plus", "GLM-4V Plus", "zhipu", is_multimodal=True, description="智谱多模态旗舰"),
            ModelInfo("glm-4v", "GLM-4V", "zhipu", is_multimodal=True, description="智谱多模态标准"),
        ]
    providers["zhipu"] = zhipu

    # —— DeepSeek ——
    deepseek = ProviderConfig(
        id="deepseek",
        name="DeepSeek",
        api_url="https://api.deepseek.com/v1/chat/completions",
        api_key=settings.DEEPSEEK_API_KEY,
    )
    if settings.DEEPSEEK_MODELS:
        deepseek.models = _parse_custom_models(settings.DEEPSEEK_MODELS, "deepseek")
    else:
        deepseek.models = [
            ModelInfo("deepseek-chat", "DeepSeek Chat", "deepseek", description="DeepSeek 对话模型"),
            ModelInfo("deepseek-reasoner", "DeepSeek Reasoner", "deepseek", description="DeepSeek 推理增强模型"),
        ]
    providers["deepseek"] = deepseek

    # —— OpenAI ——
    openai_provider = ProviderConfig(
        id="openai",
        name="OpenAI",
        api_url=settings.OPENAI_API_BASE,
        api_key=settings.OPENAI_API_KEY,
    )
    if settings.OPENAI_MODELS:
        openai_provider.models = _parse_custom_models(settings.OPENAI_MODELS, "openai")
    else:
        openai_provider.models = [
            ModelInfo("gpt-4o", "GPT-4o", "openai", is_multimodal=True, description="GPT-4o 多模态旗舰"),
            ModelInfo("gpt-4o-mini", "GPT-4o Mini", "openai", is_multimodal=True, description="GPT-4o 轻量版"),
            ModelInfo("gpt-4-turbo", "GPT-4 Turbo", "openai", is_multimodal=True, description="GPT-4 Turbo"),
            ModelInfo("o3-mini", "o3-mini", "openai", description="OpenAI o3-mini 推理模型"),
        ]
    providers["openai"] = openai_provider

    # —— Anthropic ——
    anthropic = ProviderConfig(
        id="anthropic",
        name="Anthropic",
        api_url="https://api.anthropic.com/v1/messages",
        api_key=settings.ANTHROPIC_API_KEY,
        is_openai_compatible=False,
    )
    if settings.ANTHROPIC_MODELS:
        anthropic.models = _parse_custom_models(settings.ANTHROPIC_MODELS, "anthropic")
    else:
        anthropic.models = [
            ModelInfo("claude-sonnet-4-20250514", "Claude Sonnet 4", "anthropic", is_multimodal=True, description="Claude Sonnet 4"),
            ModelInfo("claude-opus-4-20250514", "Claude Opus 4", "anthropic", is_multimodal=True, description="Claude Opus 4 旗舰"),
            ModelInfo("claude-3-5-haiku-20241022", "Claude 3.5 Haiku", "anthropic", description="Claude 3.5 Haiku 高速"),
        ]
    providers["anthropic"] = anthropic

    # —— 火山方舟 (Volcengine Ark / 豆包) ——
    # 注意: /api/coding/v3/ 端点 (Coding Plan) 仅支持部分模型。
    # 支持的模型包括: glm-5.1 系列 + Claude 系列。
    # 不支持: doubao/deepseek/qwen/gpt/gemini 等。
    volcengine = ProviderConfig(
        id="volcengine",
        name="火山方舟",
        api_url=settings.VOLCENGINE_API_BASE,
        api_key=settings.VOLCENGINE_API_KEY,
    )
    if settings.VOLCENGINE_MODELS:
        volcengine.models = _parse_custom_models(settings.VOLCENGINE_MODELS, "volcengine")
    else:
        # /api/coding/v3/ 端点图片支持实测结果:
        # 支持图片: doubao-seed-2.0-lite, claude-sonnet-4, claude-3-5-haiku
        # 不支持图片 (API 静默忽略): kimi-k2.6, minimax-m2.7, glm-5.1, glm-5.1-air
        volcengine.models = [
            ModelInfo("kimi-k2.6", "Kimi K2.6", "volcengine", description="Moonshot Kimi K2.6"),
            ModelInfo("minimax-m2.7", "MiniMax M2.7", "volcengine", description="MiniMax M2.7"),
            ModelInfo("doubao-seed-2.0-lite", "豆包 Seed 2.0 lite", "volcengine", is_multimodal=True, description="豆包 Seed 2.0 轻量版"),
            ModelInfo("glm-5.1", "GLM 5.1", "volcengine", description="智谱 GLM 5.1"),
            ModelInfo("glm-5.1-air", "GLM 5.1 Air", "volcengine", description="智谱 GLM 5.1 Air 轻量版"),
            ModelInfo("claude-sonnet-4-20250514", "Claude Sonnet 4", "volcengine", is_multimodal=True, description="Anthropic Claude Sonnet 4"),
            ModelInfo("claude-3-5-haiku-20241022", "Claude 3.5 Haiku", "volcengine", description="Anthropic Claude 3.5 Haiku"),
        ]
    providers["volcengine"] = volcengine

    # —— Moonshot (月之暗面 / Kimi) ——
    moonshot = ProviderConfig(
        id="moonshot",
        name="Moonshot",
        api_url=settings.MOONSHOT_API_BASE,
        api_key=settings.MOONSHOT_API_KEY,
    )
    if settings.MOONSHOT_MODELS:
        moonshot.models = _parse_custom_models(settings.MOONSHOT_MODELS, "moonshot")
    else:
        moonshot.models = [
            ModelInfo("moonshot-v1-8k", "Kimi V1 8K", "moonshot", description="Moonshot 8K 上下文"),
            ModelInfo("moonshot-v1-32k", "Kimi V1 32K", "moonshot", description="Moonshot 32K 上下文"),
            ModelInfo("moonshot-v1-128k", "Kimi V1 128K", "moonshot", description="Moonshot 128K 上下文"),
            ModelInfo("moonshot-v1-8k-vision-preview", "Kimi V1 8K Vision", "moonshot", is_multimodal=True, description="Moonshot 8K 多模态预览版"),
        ]
    providers["moonshot"] = moonshot

    return providers


# Module-level singleton (rebuilt on first access)
_registry: dict[str, ProviderConfig] | None = None
_multimodal_cache: list[tuple[ProviderConfig, ModelInfo]] | None = None  # 缓存多模态模型列表


def get_provider_registry() -> dict[str, ProviderConfig]:
    global _registry
    if _registry is None:
        _registry = _build_provider_registry()
    return _registry


def get_available_models() -> list[dict]:
    """返回所有已配置 provider 的可用模型列表"""
    registry = get_provider_registry()
    result: list[dict] = []
    for provider in registry.values():
        if not provider.is_available:
            continue
        for model in provider.models:
            info = model.to_dict()
            info["provider_name"] = provider.name
            result.append(info)
    return result


def get_multimodal_models() -> list[tuple[ProviderConfig, ModelInfo]]:
    """返回所有可用的多模态模型列表 (缓存)"""
    global _multimodal_cache
    if _multimodal_cache is None:
        registry = get_provider_registry()
        _multimodal_cache = []
        for provider in registry.values():
            if not provider.is_available:
                continue
            for model in provider.models:
                if model.is_multimodal:
                    _multimodal_cache.append((provider, model))
    return _multimodal_cache


def invalidate_model_cache():
    """清除多模态模型缓存 (当配置变更时调用)"""
    global _multimodal_cache
    _multimodal_cache = None


def resolve_model(model_full_id: str | None) -> tuple[ProviderConfig, ModelInfo]:
    """
    解析 "provider:model" 格式的模型 ID，返回 (provider, model_info)。
    如果 model_full_id 为空，使用默认模型。

    对于自定义模型列表，如果指定的 model_id 不在预注册列表中，
    但 provider 已配置 API Key，则自动创建一个临时 ModelInfo，允许任意模型 ID。
    """
    settings = get_settings()
    registry = get_provider_registry()

    full_id = model_full_id or settings.DEFAULT_MODEL_ID

    if ":" not in full_id:
        raise ValueError(f"无效的模型 ID 格式: {full_id}, 应为 'provider:model'")

    provider_id, model_id = full_id.split(":", 1)

    provider = registry.get(provider_id)
    if provider is None:
        raise ValueError(f"未知的模型提供商: {provider_id}")
    if not provider.is_available:
        raise ValueError(f"模型提供商 {provider.name} 未配置 API Key")

    model = next((m for m in provider.models if m.id == model_id), None)
    if model is None:
        # 允许传入未预注册的模型 ID (用户可能使用自定义端点/新模型)
        is_multimodal = bool(_MULTIMODAL_KEYWORDS.search(model_id))
        model = ModelInfo(
            id=model_id,
            name=_model_id_to_display_name(model_id),
            provider_id=provider_id,
            is_multimodal=is_multimodal,
        )

    return provider, model


# —— Unified LLM Call Interface ——


async def call_llm_text(
    system_prompt: str,
    user_content: str,
    model_full_id: str | None = None,
) -> str:
    """
    统一的文本模型调用接口。
    自动路由到正确的 provider。
    """
    provider, model = resolve_model(model_full_id)

    if provider.is_openai_compatible:
        return await _call_openai_compat(provider, model.id, system_prompt, user_content)
    else:
        return await _call_anthropic(provider, model.id, system_prompt, user_content)


async def call_llm_multimodal(
    system_prompt: str,
    text_content: str,
    image_urls: list[str],
    model_full_id: str | None = None,
    auto_switch_multimodal: bool = True,
) -> str:
    """
    统一的多模态模型调用接口。

    auto_switch_multimodal=True (默认):
      自动查找多模态模型 (同 provider → 其他 provider → 纯文本降级)。
      适用于系统发起的调用 (作业解析 OCR、知识点提取等)。
    auto_switch_multimodal=False:
      尊重用户选择的模型, 不做自动切换。如果模型不支持多模态,
      直接发送 (图片可能被忽略)。适用于用户在 UI 中明确选择模型的场景。
    """
    logger.info(f"[call_llm_multimodal] Starting with model_full_id={model_full_id}, image_count={len(image_urls)}")

    try:
        provider, model = resolve_model(model_full_id)
        logger.info(f"[call_llm_multimodal] Resolved model: provider={provider.name}, model={model.id}, is_multimodal={model.is_multimodal}, is_available={provider.is_available}")
    except Exception as e:
        logger.error(f"[call_llm_multimodal] Failed to resolve model: {type(e).__name__}: {e}")
        raise

    if auto_switch_multimodal:
        # 如果选的不是多模态模型, 自动找同 provider 的多模态模型
        if not model.is_multimodal:
            multimodal_model = next((m for m in provider.models if m.is_multimodal), None)
            if multimodal_model:
                model = multimodal_model
                logger.info(
                    "当前模型不支持多模态, 切换到同 provider [%s] 的 %s",
                    provider.name, model.id
                )

        # 如果当前 provider 无多模态模型, 尝试其他 provider (使用缓存)
        if not model.is_multimodal:
            multimodal_list = get_multimodal_models()
            # 优先选择同 provider 的其他模型 (如果有)
            same_provider_mm = next(
                (p, m) for p, m in multimodal_list if p.id == provider.id
            )
            if same_provider_mm:
                provider, model = same_provider_mm
                logger.info(
                    "当前 provider [%s] 无多模态模型, 切换到同 provider 的 %s",
                    provider.name, model.id
                )
            else:
                # 选择第一个可用的其他 provider 的多模态模型
                other_provider_mm = next(
                    ((p, m) for p, m in multimodal_list if p.id != provider.id),
                    None
                )
                if other_provider_mm:
                    provider, model = other_provider_mm
                    logger.info(
                        "切换到其他 provider [%s] 的多模态模型 %s",
                        provider.name, model.id
                    )

        # 所有 provider 均无多模态模型 → 降级为纯文本调用
        if not model.is_multimodal:
            logger.warning(
                "所有已配置的 provider 均无多模态模型, 降级为纯文本调用 (丢弃 %d 张图片)",
                len(image_urls),
            )
            fallback_text = text_content
            if image_urls:
                fallback_text += f"\n\n[注意: 用户上传了 {len(image_urls)} 张图片, 但当前无可用的多模态模型, 请仅基于文字内容回答]"
            return await call_llm_text(system_prompt, fallback_text, model_full_id)

    if provider.is_openai_compatible:
        return await _call_openai_compat_multimodal(
            provider, model.id, system_prompt, text_content, image_urls
        )
    else:
        return await _call_anthropic_multimodal(
            provider, model.id, system_prompt, text_content, image_urls
        )


async def stream_llm(
    messages: list[dict],
    model_full_id: str | None = None,
    auto_switch_multimodal: bool = True,
) -> AsyncIterator[str]:
    """
    统一的流式调用接口。
    Yields SSE 格式行: data: {"content": "...", "done": false}

    auto_switch_multimodal=True: 自动查找多模态模型 (系统调用场景)。
    auto_switch_multimodal=False: 尊重用户选择, 不切换模型 (用户明确选择场景)。
    """
    provider, model = resolve_model(model_full_id)

    # 检查消息中是否包含图片内容
    has_images = _messages_contain_images(messages)

    if has_images and not model.is_multimodal and auto_switch_multimodal:
        # 尝试同 provider 的多模态模型
        mm = next((m for m in provider.models if m.is_multimodal), None)
        if mm:
            model = mm
            logger.info("流式调用: 切换到同 provider [%s] 的多模态模型 %s", provider.name, mm.id)
        else:
            # 尝试其他 provider 的多模态模型 (使用缓存)
            multimodal_list = get_multimodal_models()
            other_mm = next(
                ((p, m) for p, m in multimodal_list if p.id != provider.id),
                None
            )
            if other_mm:
                provider, model = other_mm
                logger.info(
                    "流式调用: [%s] 无多模态模型, 切换到 [%s] 的 %s",
                    provider.name, provider.name, model.id
                )
            else:
                # 无可用多模态模型 → 剥离图片内容
                logger.warning("流式调用: 无多模态模型, 剥离消息中的图片内容")
                messages = _strip_image_content(messages)

    if provider.is_openai_compatible:
        async for line in _stream_openai_compat(provider, model.id, messages):
            yield line
    else:
        async for line in _stream_anthropic(provider, model.id, messages):
            yield line


# —— Message Helpers ——


def _messages_contain_images(messages: list[dict]) -> bool:
    """检查消息列表中是否包含图片内容。"""
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "image_url":
                    return True
    return False


def _strip_image_content(messages: list[dict]) -> list[dict]:
    """
    从消息列表中剥离图片内容，将多模态消息降级为纯文本。
    保留文本部分，丢弃 image_url 块并追加提示。
    """
    stripped: list[dict] = []
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, list):
            text_parts: list[str] = []
            image_count = 0
            for block in content:
                if isinstance(block, dict):
                    if block.get("type") == "text":
                        text_parts.append(block.get("text", ""))
                    elif block.get("type") == "image_url":
                        image_count += 1
                elif isinstance(block, str):
                    text_parts.append(block)
            combined = "\n".join(text_parts)
            if image_count > 0:
                combined += f"\n\n[注意: 用户上传了 {image_count} 张图片, 但当前模型不支持图片输入, 请仅基于文字内容回答]"
            stripped.append({"role": msg.get("role", "user"), "content": combined})
        else:
            stripped.append(msg)
    return stripped


# —— OpenAI-Compatible Implementations ——


async def _call_openai_compat(
    provider: ProviderConfig,
    model_id: str,
    system_prompt: str,
    user_content: str,
) -> str:
    headers = {
        "Authorization": f"Bearer {provider.api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": model_id,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
    }

    try:
        async with httpx.AsyncClient(timeout=60.0, verify=False) as client:
            response = await client.post(provider.api_url, headers=headers, json=body)
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]
    except httpx.HTTPStatusError as e:
        logger.error(
            "[%s] 非流式调用失败: HTTP %d, model=%s, url=%s, response=%s",
            provider.name, e.response.status_code, model_id, provider.api_url, e.response.text[:500],
        )
        return f"[{provider.name}] API 请求失败 (HTTP {e.response.status_code}): {e.response.text[:300]}"
    except Exception as e:
        return f"[{provider.name}] API 调用异常: {str(e)}"


async def _call_openai_compat_multimodal(
    provider: ProviderConfig,
    model_id: str,
    system_prompt: str,
    text_content: str,
    image_urls: list[str],
) -> str:
    from app.services.ai_service import _resolve_image_url

    headers = {
        "Authorization": f"Bearer {provider.api_key}",
        "Content-Type": "application/json",
    }

    user_blocks: list[dict] = [{"type": "text", "text": text_content}]
    logger.info(f"[_call_openai_compat_multimodal] Processing {len(image_urls)} image URLs")
    for i, url in enumerate(image_urls):
        resolved = await _resolve_image_url(url)
        is_data_uri = resolved.startswith("data:")
        logger.info(f"[_call_openai_compat_multimodal] Image {i}: original_len={len(url)}, resolved_len={len(resolved)}, is_data_uri={is_data_uri}")
        user_blocks.append({"type": "image_url", "image_url": {"url": resolved}})

    body = {
        "model": model_id,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_blocks},
        ],
    }
    logger.info(f"[_call_openai_compat_multimodal] Request body prepared: model={model_id}, messages={len(body['messages'])}, blocks={len(user_blocks)}")

    logger.info(f"[_call_openai_compat_multimodal] Starting call: provider={provider.name}, model={model_id}, api_url={provider.api_url}, api_key_present={bool(provider.api_key)}")

    try:
        async with httpx.AsyncClient(timeout=300.0, verify=False) as client:
            logger.info(f"[_call_openai_compat_multimodal] Sending POST request to {provider.api_url} with 300s timeout")
            response = await client.post(provider.api_url, headers=headers, json=body)
            logger.info(f"[_call_openai_compat_multimodal] Response received: status={response.status_code}")
            response.raise_for_status()
            data = response.json()
            result = data["choices"][0]["message"]["content"]
            logger.info(f"[_call_llm_multimodal] Success: response length={len(result)}")
            return result
    except httpx.HTTPStatusError as e:
        error_text = e.response.text[:500] if e.response.text else "(empty response)"
        logger.error(
            "[_call_openai_compat_multimodal] HTTP error: provider=%s, status=%d, response=%s",
            provider.name, e.response.status_code, error_text
        )
        return f"[{provider.name}] API 请求失败 (HTTP {e.response.status_code}): {error_text}"
    except httpx.TimeoutException as e:
        logger.error(f"[_call_openai_compat_multimodal] Timeout error: provider={provider.name}, timeout=300s")
        return f"[{provider.name}] API 请求超时 (300s)"
    except Exception as e:
        logger.error(f"[_call_openai_compat_multimodal] Unexpected error: {type(e).__name__}: {e}", exc_info=True)
        return f"[{provider.name}] API 调用异常: {type(e).__name__}: {str(e)[:200]}"


async def _stream_openai_compat(
    provider: ProviderConfig,
    model_id: str,
    messages: list[dict],
) -> AsyncIterator[str]:
    headers = {
        "Authorization": f"Bearer {provider.api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": model_id,
        "messages": messages,
        "stream": True,
    }

    try:
        async with httpx.AsyncClient(timeout=120.0, verify=False) as client:
            async with client.stream("POST", provider.api_url, headers=headers, json=body) as response:
                if response.status_code != 200:
                    await response.aread()
                    error_body = response.text
                    logger.error(
                        "[%s] stream 调用失败: HTTP %d, model=%s, url=%s, body=%s",
                        provider.name, response.status_code, model_id, provider.api_url, error_body,
                    )
                    error_text = f"[{provider.name}] AI 服务调用失败 (HTTP {response.status_code}): {error_body[:300]}"
                    yield f'data: {json.dumps({"content": error_text, "done": False}, ensure_ascii=False)}\n\n'
                    yield f'data: {json.dumps({"content": "", "done": True}, ensure_ascii=False)}\n\n'
                    return

                chunk_count = 0
                async for line in response.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:]
                    if data_str.strip() == "[DONE]":
                        break
                    try:
                        data = json.loads(data_str)
                        delta = data.get("choices", [{}])[0].get("delta", {})
                        chunk = delta.get("content", "")
                        if chunk:
                            chunk_count += 1
                            yield f'data: {json.dumps({"content": chunk, "done": False}, ensure_ascii=False)}\n\n'
                    except json.JSONDecodeError:
                        continue

                logger.info(
                    "[%s] stream 完成: model=%s, chunks=%d",
                    provider.name, model_id, chunk_count,
                )
    except Exception as e:
        yield f'data: {json.dumps({"content": f"[{provider.name}] 流式调用异常: {str(e)}", "done": False}, ensure_ascii=False)}\n\n'

    yield f'data: {json.dumps({"content": "", "done": True}, ensure_ascii=False)}\n\n'


# —— Anthropic Implementations ——


async def _call_anthropic(
    provider: ProviderConfig,
    model_id: str,
    system_prompt: str,
    user_content: str,
) -> str:
    headers = {
        "x-api-key": provider.api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    body = {
        "model": model_id,
        "max_tokens": 4096,
        "system": system_prompt,
        "messages": [{"role": "user", "content": user_content}],
    }

    try:
        async with httpx.AsyncClient(timeout=60.0, verify=False) as client:
            response = await client.post(provider.api_url, headers=headers, json=body)
            response.raise_for_status()
            data = response.json()
            return data["content"][0]["text"]
    except httpx.HTTPStatusError as e:
        return f"[Anthropic] API 请求失败 (HTTP {e.response.status_code}): {e.response.text}"
    except Exception as e:
        return f"[Anthropic] API 调用异常: {str(e)}"


async def _call_anthropic_multimodal(
    provider: ProviderConfig,
    model_id: str,
    system_prompt: str,
    text_content: str,
    image_urls: list[str],
) -> str:
    from app.services.ai_service import _resolve_image_url

    headers = {
        "x-api-key": provider.api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }

    content_blocks: list[dict] = []
    for url in image_urls:
        resolved = await _resolve_image_url(url)
        if resolved.startswith("data:"):
            # data:image/jpeg;base64,xxxx
            media_type = resolved.split(";")[0].split(":")[1]
            b64_data = resolved.split(",", 1)[1]
            content_blocks.append({
                "type": "image",
                "source": {"type": "base64", "media_type": media_type, "data": b64_data},
            })
        else:
            content_blocks.append({
                "type": "image",
                "source": {"type": "url", "url": resolved},
            })
    content_blocks.append({"type": "text", "text": text_content})

    body = {
        "model": model_id,
        "max_tokens": 4096,
        "system": system_prompt,
        "messages": [{"role": "user", "content": content_blocks}],
    }

    try:
        async with httpx.AsyncClient(timeout=120.0, verify=False) as client:
            response = await client.post(provider.api_url, headers=headers, json=body)
            response.raise_for_status()
            data = response.json()
            return data["content"][0]["text"]
    except httpx.HTTPStatusError as e:
        return f"[Anthropic] API 请求失败 (HTTP {e.response.status_code}): {e.response.text}"
    except Exception as e:
        return f"[Anthropic] API 调用异常: {str(e)}"


async def _stream_anthropic(
    provider: ProviderConfig,
    model_id: str,
    messages: list[dict],
) -> AsyncIterator[str]:
    """Anthropic Messages API 流式调用"""
    headers = {
        "x-api-key": provider.api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }

    # 提取 system 消息
    system_text = ""
    api_messages = []
    for msg in messages:
        if msg["role"] == "system":
            system_text = msg["content"] if isinstance(msg["content"], str) else ""
        else:
            api_messages.append(msg)

    body = {
        "model": model_id,
        "max_tokens": 4096,
        "system": system_text,
        "messages": api_messages,
        "stream": True,
    }

    try:
        async with httpx.AsyncClient(timeout=120.0, verify=False) as client:
            async with client.stream("POST", provider.api_url, headers=headers, json=body) as response:
                if response.status_code != 200:
                    await response.aread()
                    error_text = f"[Anthropic] AI 服务调用失败 (HTTP {response.status_code})"
                    yield f'data: {json.dumps({"content": error_text, "done": False}, ensure_ascii=False)}\n\n'
                    yield f'data: {json.dumps({"content": "", "done": True}, ensure_ascii=False)}\n\n'
                    return

                async for line in response.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:]
                    if data_str.strip() == "[DONE]":
                        break
                    try:
                        data = json.loads(data_str)
                        event_type = data.get("type", "")
                        if event_type == "content_block_delta":
                            delta = data.get("delta", {})
                            chunk = delta.get("text", "")
                            if chunk:
                                yield f'data: {json.dumps({"content": chunk, "done": False}, ensure_ascii=False)}\n\n'
                    except json.JSONDecodeError:
                        continue
    except Exception as e:
        yield f'data: {json.dumps({"content": f"[Anthropic] 流式调用异常: {str(e)}", "done": False}, ensure_ascii=False)}\n\n'

    yield f'data: {json.dumps({"content": "", "done": True}, ensure_ascii=False)}\n\n'
