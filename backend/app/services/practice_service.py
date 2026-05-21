"""
练习题生成与批改服务 (Phase 7)

根据错题本条目生成相似练习题，并对学生提交的答案进行 AI 批改。
"""

import json

from app.services.llm_provider import call_llm_text, get_available_models


# —— Prompts ——

GENERATE_PROBLEMS_PROMPT = """你是一个专业的K-12教育出题老师。请根据以下错题和知识点，生成{count}道类似的练习题。

原始错题:
{original_problem}

涉及知识点: {knowledge_points}
学生年级: {grade}年级
要求难度: {difficulty} (1-5星，1最简单)

要求:
1. 练习题应该与原错题考察相同的知识点
2. 但不能完全一样，要有变化
3. 每道题提供完整的正确答案和解题步骤
4. 难度应该接近要求的难度
5. 返回JSON数组格式

返回格式:
[
    {{
        "problem_content": "题目完整内容",
        "answer": "正确答案和解题步骤",
        "difficulty": 3,
        "knowledge_points": ["知识点1", "知识点2"]
    }}
]"""

GRADE_ANSWER_PROMPT = """你是一个耐心的{grade}年级学科批改老师。请批改学生的答案。

题目: {problem}
正确答案: {correct_answer}
学生答案: {child_answer}

请分析:
1. 学生的答案是否正确
2. 如果错误，错在哪里
3. 给出鼓励性的点评

返回JSON格式:
{{
    "is_correct": true/false,
    "score": 0-100,
    "feedback": "点评内容",
    "correct_steps": "正确的解题步骤 (如果学生答错的话) "
}}
"""


# —— Public API ——


async def generate_practice_problems(
    original_problem: str,
    knowledge_points: list[str],
    child_grade: int,
    count: int = 3,
    difficulty: int = 3,
    model_full_id: str | None = None,
) -> list[dict]:
    """
    Generate similar practice problems based on an error book entry.
    
    Returns list of dicts with problem_content, answer, difficulty, knowledge_points.
    If no LLM available, return mock problems.
    """
    if not get_available_models():
        return [
            {
                "problem_content": f"[AI服务未配置] 示例练习题 {i + 1}",
                "answer": "示例答案",
                "difficulty": difficulty,
                "knowledge_points": knowledge_points[:2] if knowledge_points else ["示例知识点"],
            }
            for i in range(count)
        ]

    grade_label = _grade_label(child_grade)
    kp_text = "、".join(knowledge_points) if knowledge_points else "未知"

    prompt = GENERATE_PROBLEMS_PROMPT.format(
        count=count,
        original_problem=original_problem,
        knowledge_points=kp_text,
        grade=grade_label,
        difficulty=difficulty,
    )

    response = await call_llm_text(
        system_prompt="你是一个专业的K-12教育出题老师。只返回JSON数组，不要其他文字。",
        user_content=prompt,
        model_full_id=model_full_id,
    )

    return _parse_problems_json(response, count, difficulty, knowledge_points)


async def grade_answer(
    problem_content: str,
    correct_answer: str,
    child_answer: str,
    child_grade: int = 1,
    model_full_id: str | None = None,
) -> dict:
    """
    Grade a child's answer to a practice problem.
    
    Returns dict with is_correct, score, feedback, correct_steps.
    """
    if not get_available_models():
        return {
            "is_correct": False,
            "score": 60,
            "feedback": "[AI服务未配置] 你的回答很有想法！继续努力！",
            "correct_steps": correct_answer,
        }

    grade_label = _grade_label(child_grade)
    prompt = GRADE_ANSWER_PROMPT.format(
        grade=grade_label,
        problem=problem_content,
        correct_answer=correct_answer or "(未提供标准答案)",
        child_answer=child_answer,
    )

    response = await call_llm_text(
        system_prompt="你是一个耐心的批改老师。只返回JSON，不要其他文字。",
        user_content=prompt,
        model_full_id=model_full_id,
    )

    return _parse_json_response(response, {
        "is_correct": False,
        "score": 0,
        "feedback": response,
        "correct_steps": correct_answer or "",
    })


# —— Private Helpers ——


def _grade_label(grade: int) -> str:
    """Convert numeric grade to Chinese display label."""
    labels = {
        1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六",
        7: "七", 8: "八", 9: "九", 10: "高一", 11: "高二", 12: "高三",
    }
    return labels.get(grade, str(grade))


def _parse_problems_json(
    text: str,
    count: int,
    difficulty: int,
    knowledge_points: list[str],
) -> list[dict]:
    """Parse problems JSON array from LLM response, with fallback."""
    cleaned = _strip_markdown_fences(text)

    try:
        result = json.loads(cleaned)
        if isinstance(result, list):
            return result
    except json.JSONDecodeError:
        # Try extracting the first JSON array from the text
        start = cleaned.find("[")
        end = cleaned.rfind("]")
        if start != -1 and end != -1 and end > start:
            try:
                result = json.loads(cleaned[start : end + 1])
                if isinstance(result, list):
                    return result
            except json.JSONDecodeError:
                pass

    # Fallback: return a single entry signalling the failure
    return [
        {
            "problem_content": f"题目生成失败，原始响应: {text[:200]}",
            "answer": "",
            "difficulty": difficulty,
            "knowledge_points": knowledge_points,
        }
    ]


def _parse_json_response(text: str, fallback: dict) -> dict:
    """Parse a JSON dict from LLM response, with fallback."""
    cleaned = _strip_markdown_fences(text)

    try:
        result = json.loads(cleaned)
        if isinstance(result, dict):
            return result
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                result = json.loads(cleaned[start : end + 1])
                if isinstance(result, dict):
                    return result
            except json.JSONDecodeError:
                pass

    return fallback


def _strip_markdown_fences(text: str) -> str:
    """Remove markdown code fences (```json ... ```) if present."""
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.split("\n")
        # Drop first line (```json or ```)
        lines = lines[1:]
        # Drop last line if it is the closing fence
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        stripped = "\n".join(lines).strip()
    return stripped
