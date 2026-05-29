import os
from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    APP_NAME: str = "知学 ZhiXue"
    DEBUG: bool = True

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://zhixue:zhixue_dev_2024@localhost:5432/zhixue"

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # JWT
    SECRET_KEY: str = "zhixue-dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # File upload
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE: int = 20 * 1024 * 1024  # 20MB

    # —— LLM Providers ——
    # 每个 provider 只需配置 API Key, URL 和模型列表已内置。
    # 配置了 API Key 的 provider 会自动在前端模型列表中出现。
    # 设置 DEFAULT_MODEL_ID 可指定默认模型。
    #
    # 自定义模型列表: 设置 {PROVIDER}_MODELS 环境变量可覆盖内置模型列表。
    # 格式: 逗号分隔的模型 ID, 多模态模型加 * 后缀。
    # 例如: DEEPSEEK_MODELS=deepseek-chat,deepseek-reasoner,deepseek-coder

    # 通义千问 (Qwen / DashScope)
    DASHSCOPE_API_KEY: str = ""
    QWEN_MODELS: str = ""

    # 智谱 (ZhiPu / GLM)
    ZHIPU_API_KEY: str = ""
    ZHIPU_MODELS: str = ""

    # DeepSeek
    DEEPSEEK_API_KEY: str = ""
    DEEPSEEK_MODELS: str = ""

    # OpenAI (GPT)
    OPENAI_API_KEY: str = ""
    OPENAI_API_BASE: str = "https://api.openai.com/v1/chat/completions"
    OPENAI_MODELS: str = ""

    # Anthropic (Claude)
    ANTHROPIC_API_KEY: str = ""
    ANTHROPIC_MODELS: str = ""

    # 火山方舟 (Volcengine Ark / 豆包)
    VOLCENGINE_API_KEY: str = ""
    VOLCENGINE_API_BASE: str = "https://ark.cn-beijing.volces.com/api/coding/v3/chat/completions"
    VOLCENGINE_MODELS: str = ""

    # Moonshot (月之暗面 / Kimi)
    MOONSHOT_API_KEY: str = ""
    MOONSHOT_API_BASE: str = "https://api.moonshot.cn/v1/chat/completions"
    MOONSHOT_MODELS: str = ""

    # 默认模型 ID (格式: provider:model, 例如 "qwen:qwen-max")
    DEFAULT_MODEL_ID: str = "zhipu:glm-5.1"

    # Legacy aliases (backward compat)
    @property
    def QWEN_MODEL(self) -> str:
        return "qwen-vl-max"

    @property
    def QWEN_TEXT_MODEL(self) -> str:
        return "qwen-max"

    model_config = {"env_file": os.environ.get("ENV_FILE", ".env"), "env_file_encoding": "utf-8"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
