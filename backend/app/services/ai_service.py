import httpx
import json
import base64
import os
from typing import Optional

from app.core.config import get_settings

settings = get_settings()

DASHCOPE_API_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"

KNOWLEDGE_EXTRACTION_SYSTEM_PROMPT = """你是一个专业的K-12教育知识点分析助手。请从以下学习内容中提取关键知识点。
要求:
1. 识别所有涉及的数学/语文/英语等学科知识点
2. 每个知识点给出一个简短的标题（不超过20个字）
3. 给出你对该知识点识别的置信度（0-1之间的小数）
4. 只返回JSON数组格式，不要其他文字

返回格式示例:
[{"title": "二次方程求解", "confidence": 0.95}, {"title": "因式分解", "confidence": 0.8}]"""


async def extract_knowledge_from_record(record, model_full_id: str | None = None) -> list[dict]:
    """
    从学习记录中提取知识点。

    Args:
        record: LearningRecord ORM 对象 (有 content, media_urls, record_type 字段)
        model_full_id: 可选的模型 ID (格式 "provider:model")

    Returns:
        知识点列表: [{"title": "知识点名称", "confidence": 0.9}, ...]
    """
    from app.services.llm_provider import call_llm_text, call_llm_multimodal, get_available_models

    # 如果没有任何 provider 可用, 返回 mock 数据
    if not get_available_models():
        return [{"title": "示例知识点 - AI服务未配置", "confidence": 0.5}]

    image_urls: list[str] = []
    if record.media_urls:
        for url in record.media_urls:
            if isinstance(url, str) and url.strip():
                image_urls.append(url.strip())

    text_content = record.content or ""

    try:
        if image_urls:
            user_text = text_content if text_content else "请分析以下图片中的学习内容, 提取知识点。"
            response_text = await call_llm_multimodal(
                system_prompt=KNOWLEDGE_EXTRACTION_SYSTEM_PROMPT,
                text_content=user_text,
                image_urls=image_urls,
                model_full_id=model_full_id,
            )
        elif text_content:
            response_text = await call_llm_text(
                system_prompt=KNOWLEDGE_EXTRACTION_SYSTEM_PROMPT,
                user_content=text_content,
                model_full_id=model_full_id,
            )
        else:
            return []

        return _parse_knowledge_json(response_text)

    except Exception as e:
        return [{"title": f"知识点提取失败: {str(e)}", "confidence": 0.0}]


async def call_qwen_text(system_prompt: str, user_content: str) -> str:
    """
    调用通义千问文本模型 API (保留向后兼容)。
    新代码应使用 llm_provider.call_llm_text()。
    """
    from app.services.llm_provider import call_llm_text
    return await call_llm_text(system_prompt, user_content, model_full_id="qwen:qwen-max")


async def call_qwen_multimodal(
    system_prompt: str,
    text_content: str,
    image_urls: list[str],
) -> str:
    """
    调用通义千问多模态模型 API (保留向后兼容)。
    新代码应使用 llm_provider.call_llm_multimodal()。
    """
    from app.services.llm_provider import call_llm_multimodal
    return await call_llm_multimodal(system_prompt, text_content, image_urls, model_full_id="qwen:qwen-vl-max")


async def analyze_homework_photo(
    problem_image_url: str,
    attempt_image_url: Optional[str] = None,
    child_grade: int = 1,
) -> dict:
    """
    分析作业照片 (Phase 5 预留接口)。

    Args:
        problem_image_url: 题目图片 URL
        attempt_image_url: 孩子答题图片 URL (可选)
        child_grade: 孩子年级 (1-12)

    Returns:
        分析结果字典
    """
    return {
        "problem_text": "",
        "analysis": "",
        "stuck_points": [],
        "hints": [],
    }


# —— Internal Helpers ——


async def _resolve_image_url(url: str) -> str:
    """
    将图片 URL 转换为 API 可接受的格式。
    对本地 /uploads/ 路径读取文件并转为 base64 data URI。
    """
    import asyncio

    if url.startswith("/uploads/"):
        file_path = os.path.join(settings.UPLOAD_DIR, url[len("/uploads/"):])
        file_path = os.path.normpath(file_path)

        if not os.path.isfile(file_path):
            return url

        ext = file_path.rsplit(".", 1)[-1].lower() if "." in file_path else "jpeg"
        mime_map = {
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "png": "image/png",
            "gif": "image/gif",
            "webp": "image/webp",
        }
        mime_type = mime_map.get(ext, "image/jpeg")

        # Use run_in_executor to avoid blocking the async event loop
        loop = asyncio.get_event_loop()
        b64data = await loop.run_in_executor(
            None,
            lambda: base64.b64encode(open(file_path, "rb").read()).decode("utf-8"),
        )

        return f"data:{mime_type};base64,{b64data}"

    return url


def _parse_knowledge_json(text: str) -> list[dict]:
    """
    从模型回复中解析知识点 JSON 数组。
    处理可能包含 markdown 代码块标记的情况。
    """
    cleaned = text.strip()

    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        result = json.loads(cleaned)
        if isinstance(result, list):
            return result
        return []
    except json.JSONDecodeError:
        start = cleaned.find("[")
        end = cleaned.rfind("]")
        if start != -1 and end != -1 and end > start:
            try:
                result = json.loads(cleaned[start: end + 1])
                if isinstance(result, list):
                    return result
            except json.JSONDecodeError:
                pass
    return [{"title": f"JSON解析失败: 原始响应: {text[:100]}", "confidence": 0.0}]
