"""
作业解析服务

提供题目识别、分析、渐进式提示等功能, 使用多模型 LLM Provider。
"""

import json

from app.services.llm_provider import call_llm_text, call_llm_multimodal, get_available_models


# —— Prompts ——


PROBLEM_RECOGNITION_PROMPT = """你是一个专业的K-12教育题目识别助手。请从图片中识别题目内容。
要求:
1. 准确识别图片中的题目文字、数学公式、图形描述
2. 如果有多道题, 用序号标注
3. 识别题目所属学科和知识点
4. 返回JSON格式

返回格式:
{
  "problems": [
    {
      "number": 1,
      "content": "题目完整文字内容",
      "subject": "math",
      "knowledge_points": ["分数加减法", "通分"],
      "difficulty": 3
    }
  ]
}"""


ANALYSIS_PROMPT = """你是一个耐心的{grade}年级学科辅导老师。学生在做作业时遇到了困难, 请分析这道题。

要求:
1. 分析题目涉及的知识点
2. 判断题目的难度 (1-5星)
3. 如果学生提供了自己的解答, 分析哪里做对了、哪里做错了
4. 找出学生可能卡住的地方 [stuck_points]
5. 不要直接给出完整答案!

请严格按照以下JSON格式返回, 不要添加任何额外文字或说明:
{{
  "knowledge_points": ["知识点1", "知识点2"],
  "difficulty": 3,
  "analysis": "对这道题的分析讲解, 用自然语言书写, 可以包含LaTeX公式如 $x^2$",
  "stuck_points": ["学生可能在这里卡住: ...", "..."],
  "child_attempt_review": "对学生解答的点评 (如果有的话)",
  "encouragement": "鼓励的话"
}}"""


HINT_PROMPT = """你是一个耐心的{grade}年级学科辅导老师。

题目: {problem}

学生卡在了这道题上, 你需要给出一个循序渐进的提示来帮助学生。
这是第 {hint_number} 个提示 (共最多5个提示, 从简单到详细)。

之前已经给过的提示:
{previous_hints}

规则:
- 提示(hint_number)应该比之前的提示更具体一些
- 但仍然不能直接给出答案
- 引导学生思考, 而不是告诉他答案
- 适合{grade}学生的语言水平
- 如果这是第5个提示, 可以给出更详细的解题思路 (但仍不给最终答案)

只返回提示文字, 不需要JSON格式。"""


# —— Public Functions ——


async def ocr_problem(
    image_url: str,
    child_grade: int = 1,
    model_full_id: str | None = None,
) -> str:
    """
    从图片识别题目文字内容 (轻量 OCR)。

    Returns: 题目文字字符串。识别失败返回空字符串。
    """
    result = await recognize_problem(
        image_url=image_url,
        child_grade=child_grade,
        model_full_id=model_full_id,
    )
    problems = result.get("problems", [])
    if not problems:
        return ""
    # 合并所有识别到的题目文字
    parts = []
    for p in problems:
        content = p.get("content", "").strip()
        if content:
            num = p.get("number")
            parts.append(f"{num}. {content}" if num else content)
    return "\n".join(parts)


async def recognize_problem(
    image_url: str,
    child_grade: int = 1,
    model_full_id: str | None = None,
) -> dict:
    """
    从图片识别题目内容。

    Returns: {"problems": [...]} dict
    If no LLM available, return mock data.
    """
    if not get_available_models():
        return {
            "problems": [{
                "number": 1,
                "content": "[AI服务未配置] 请配置大模型API Key后使用题目识别功能",
                "subject": "math",
                "knowledge_points": ["示例知识点"],
                "difficulty": 1,
            }]
        }

    grade_hint = f"这是{child_grade}年级的学生的作业。"
    response = await call_llm_multimodal(
        system_prompt=PROBLEM_RECOGNITION_PROMPT,
        text_content=grade_hint,
        image_urls=[image_url],
        model_full_id=model_full_id,
    )
    return _parse_json_response(response, {"problems": []})


async def analyze_problem(
    problem_content: str,
    problem_image_url: str | None = None,
    child_attempt: str | None = None,
    child_attempt_image_url: str | None = None,
    child_grade: int = 1,
    model_full_id: str | None = None,
) -> dict:
    """
    分析一道作业题目。

    Returns: 分析结果 dict (含 knowledge_points, difficulty, analysis 等字段)。
    If no LLM available, return mock.
    """
    if not get_available_models():
        return {
            "knowledge_points": ["示例知识点"],
            "difficulty": 2,
            "analysis": "[AI服务未配置] 这是一道示例分析。",
            "stuck_points": ["请先配置AI服务"],
            "child_attempt_review": "",
            "encouragement": "加油! ",
        }

    grade_label = _grade_label(child_grade)
    prompt = ANALYSIS_PROMPT.format(grade=grade_label)

    # 构建用户内容
    user_text = f"题目内容: \n{problem_content}\n"
    if child_attempt:
        user_text += f"\n学生的解答:\n{child_attempt}\n"

    images: list[str] = []
    if problem_image_url:
        images.append(problem_image_url)
    if child_attempt_image_url:
        images.append(child_attempt_image_url)

    if images:
        response = await call_llm_multimodal(
            system_prompt=prompt,
            text_content=user_text,
            image_urls=images,
            model_full_id=model_full_id,
        )
    else:
        response = await call_llm_text(
            system_prompt=prompt,
            user_content=user_text,
            model_full_id=model_full_id,
        )

    return _parse_json_response(response, {
        "knowledge_points": [],
        "difficulty": 1,
        "analysis": _extract_analysis_from_raw(response),
        "stuck_points": [],
        "child_attempt_review": "",
        "encouragement": "",
    })


async def get_progressive_hint(
    problem_content: str,
    hint_number: int,
    previous_hints: list[str],
    child_grade: int = 1,
    model_full_id: str | None = None,
) -> str:
    """
    获取渐进式提示 (苏格拉底式引导)。每次提示比上一次更具体。

    Returns: 提示文本字符串。
    """
    if not get_available_models():
        hints_mock = [
            "想一想这道题涉及到哪个知识点? ",
            "试着把题目中的条件一个一个列出来。",
            "有没有类似的题目你做过? 用同样的方法试试。",
            "把已知条件代入公式看看? ",
            "你快答对了! 再检查一下计算过程。",
        ]
        idx = min(hint_number - 1, len(hints_mock) - 1)
        return f"[AI服务未配置] {hints_mock[idx]}"

    grade_label = _grade_label(child_grade)
    prev_text = (
        "\n".join(f"提示{i+1}: {h}" for i, h in enumerate(previous_hints))
        if previous_hints
        else "(这是第一个提示) "
    )

    prompt = HINT_PROMPT.format(
        grade=grade_label,
        problem=problem_content,
        hint_number=hint_number,
        previous_hints=prev_text,
    )

    return await call_llm_text(
        system_prompt="你是一个耐心的学科辅导老师。",
        user_content=prompt,
        model_full_id=model_full_id,
    )


# —— Internal Helpers ——


def _grade_label(grade: int) -> str:
    """将年级数字转换为中文标签。"""
    labels = {
        1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六",
        7: "七", 8: "八", 9: "九", 10: "高一", 11: "高二", 12: "高三",
    }
    return labels.get(grade, str(grade))


def _extract_analysis_from_raw(text: str) -> str:
    """
    当 JSON 解析失败时, 尝试从原始文本中提取 analysis 字段的值。
    避免将整个 JSON 结构展示给用户。
    """
    import re
    # Try to extract "analysis": "..." value
    match = re.search(r'"analysis"\s*:\s*"((?:[^"\\]|\\.)*)"', text, re.DOTALL)
    if match:
        return match.group(1).replace('\\"', '"').replace('\\n', '\n')
    # If no JSON structure found, return the text as-is (it's probably natural language)
    cleaned = text.strip()
    if cleaned.startswith("{") and cleaned.endswith("}"):
        return "AI 分析完成, 但格式解析异常。请重新分析。"
    return cleaned


def _parse_json_response(text: str, fallback: dict) -> dict:
    """
    从 LLM 响应中解析 JSON, 处理 markdown 代码块包裹的情况。

    如果解析失败则返回 fallback。
    """
    cleaned = text.strip()

    # 去除 markdown 代码块
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        lines = lines[1:]  # 去掉 ```json 行
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    # 尝试直接解析
    try:
        result = json.loads(cleaned)
        if isinstance(result, dict):
            return result
    except json.JSONDecodeError:
        pass

    # 尝试从文本中提取 JSON 对象
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            result = json.loads(cleaned[start: end + 1])
            if isinstance(result, dict):
                return result
        except json.JSONDecodeError:
            pass

    return fallback
