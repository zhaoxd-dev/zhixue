"""
RAG (Retrieval-Augmented Generation) 服务
基于知识图谱的上下文感知辅导服务。

当前使用关键词匹配检索，后续可升级为向量数据库检索。
"""

import re
from sqlalchemy import select, or_, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.models import KnowledgePoint, KnowledgeMastery, ChildProfile


# 中文常见分隔符 / 停用词（用于关键词提取）
_DELIMITERS = re.compile(r"[。，？！、；：\u201c\u201d\u2018\u2019（）【】\s,?!:\"\(\)\{\}\[\]<=>+*/-]")
_STOP_WORDS = frozenset({
    "的", "了", "是", "在", "我", "有", "和", "就", "不", "人", "都", "一",
    "一个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着",
    "没有", "看", "好", "自己", "这", "他", "她", "它", "什么", "怎么",
    "为什么", "那", "里", "后", "能", "对", "吗", "呢", "吧", "啊",
    "请", "帮", "问", "题", "做", "让", "想", "这个", "那个", "可以",
    "怎样", "如何", "一下", "还是", "或者", "以及", "但是", "因为",
    "所以", "如果", "那么", "虽然", "而且", "不过", "然后",
})


def _extract_keywords(query: str) -> list[str]:
    """
    从查询文本中提取关键词。
    按中文常见分隔符拆分，过滤停用词和过短的 token。
    """
    tokens = _DELIMITERS.split(query.strip())
    keywords = []
    for token in tokens:
        token = token.strip()
        if len(token) < 2:
            continue
        if token.lower() in _STOP_WORDS:
            continue
        keywords.append(token)
    return keywords


async def retrieve_relevant_knowledge(
    db: AsyncSession,
    child_id: int,
    query: str,
    subject: str | None = None,
    top_k: int = 10,
) -> list[dict]:
    """
    检索与用户问题相关的知识点。

    使用关键词匹配 title / content 字段，结合学生年级范围和可选的学科过滤。
    返回包含知识点信息和掌握度的字典列表。

    Steps:
        1. 获取学生年级
        2. 提取查询关键词
        3. 搜索 KnowledgePoint (title / content ILIKE 关键词)
        4. LEFT JOIN KnowledgeMastery 获取掌握度
        5. 按关键词命中数排序，返回 top_k 条
    """
    # # 1. 获取学生年级
    child_result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = child_result.scalar_one_or_none()
    if child is None:
        return []

    child_grade = child.grade

    # # 2. 提取关键词
    keywords = _extract_keywords(query)
    if not keywords:
        # 无有效关键词，回退到全文当作一个关键词
        keywords = [query.strip()] if query.strip() else []
    if not keywords:
        return []

    # # 3. 构建查询
    # 为每个关键词构建 title / content 的 ILIKE 条件
    keyword_conditions = []
    for kw in keywords:
        like_pattern = f"%{kw}%"
        keyword_conditions.append(
            or_(
                KnowledgePoint.title.ilike(like_pattern),
                KnowledgePoint.content.ilike(like_pattern),
            )
        )

    # 基础过滤: 年级范围 grade-1 ~ grade+1
    grade_min = max(1, child_grade - 1)
    grade_max = child_grade + 1

    stmt = (
        select(
            KnowledgePoint,
            KnowledgeMastery.mastery_level,
        )
        .outerjoin(
            KnowledgeMastery,
            (KnowledgeMastery.knowledge_point_id == KnowledgePoint.id)
            & (KnowledgeMastery.child_id == child_id),
        )
        .where(
            KnowledgePoint.grade >= grade_min,
            KnowledgePoint.grade <= grade_max,
            or_(*keyword_conditions),
        )
    )

    # 可选学科过滤
    if subject:
        stmt = stmt.where(KnowledgePoint.subject == subject)

    result = await db.execute(stmt)
    rows = result.all()

    # # 4. 计算每条结果的关键词命中数并排序
    scored_results: list[tuple[int, dict]] = []
    for kp, mastery_level in rows:
        hit_count = 0
        searchable = (kp.title or "") + " " + (kp.content or "")
        searchable_lower = searchable.lower()
        for kw in keywords:
            if kw.lower() in searchable_lower:
                hit_count += 1

        scored_results.append((
            hit_count,
            {
                "id": kp.id,
                "title": kp.title,
                "content": kp.content or "",
                "grade": kp.grade,
                "subject": kp.subject,
                "chapter": kp.chapter,
                "difficulty": kp.difficulty,
                "mastery_level": mastery_level if mastery_level is not None else -1,
            },
        ))

    # 按命中数降序排列，取 top_k
    scored_results.sort(key=lambda x: x[0], reverse=True)
    return [item for _, item in scored_results[:top_k]]


async def build_tutor_context(
    db: AsyncSession,
    child_id: int,
    question: str,
    session_knowledge_ids: list[int] | None = None,
    subject: str | None = None,
) -> str:
    """
    构建 AI 辅导上下文字符串。

    整合学生信息、检索到的相关知识点、会话绑定的知识点以及薄弱知识点，
    为 AI 辅导提供完整的知识背景。
    """
    # # 1. 获取学生信息
    child_result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = child_result.scalar_one_or_none()
    if child is None:
        return ""

    # # 2. 检索相关知识点
    relevant_knowledge = await retrieve_relevant_knowledge(
        db, child_id, question, subject=subject, top_k=10,
    )

    # # 3. 加载会话绑定的知识点
    session_knowledge: list[dict] = []
    if session_knowledge_ids:
        stmt = (
            select(
                KnowledgePoint,
                KnowledgeMastery.mastery_level,
            )
            .outerjoin(
                KnowledgeMastery,
                (KnowledgeMastery.knowledge_point_id == KnowledgePoint.id)
                & (KnowledgeMastery.child_id == child_id),
            )
            .where(KnowledgePoint.id.in_(session_knowledge_ids))
        )
        result = await db.execute(stmt)
        for kp, mastery_level in result.all():
            session_knowledge.append({
                "id": kp.id,
                "title": kp.title,
                "content": kp.content or "",
                "grade": kp.grade,
                "subject": kp.subject,
                "mastery_level": mastery_level if mastery_level is not None else -1,
            })

    # # 4. 合并知识点（去重）
    seen_ids: set[int] = set()
    all_knowledge: list[dict] = []
    for kp_dict in session_knowledge + relevant_knowledge:
        if kp_dict["id"] not in seen_ids:
            seen_ids.add(kp_dict["id"])
            all_knowledge.append(kp_dict)

    # # 5. 构建上下文字符串
    lines: list[str] = []

    # 学生信息
    lines.append("=== 学生信息 ===")
    lines.append(f"姓名: {child.name}, 年级: {child.grade}年级")
    lines.append("")

    # 相关知识点
    if all_knowledge:
        lines.append("=== 相关知识点 ===")
        for idx, kp_dict in enumerate(all_knowledge, 1):
            mastery = kp_dict["mastery_level"]
            mastery_str = f"{mastery}%" if mastery >= 0 else "未评估"
            content_summary = kp_dict["content"][:80] + "..." if len(kp_dict["content"]) > 80 else kp_dict["content"]
            lines.append(
                f"{idx}. {kp_dict['title']} (掌握度: {mastery_str}) - {content_summary}"
            )
        lines.append("")

    # 薄弱知识点（掌握度 < 50%）
    weak_points = [kp for kp in all_knowledge if 0 <= kp["mastery_level"] < 50]
    if weak_points:
        lines.append("=== 薄弱知识点 ===")
        for kp_dict in weak_points:
            lines.append(f"- {kp_dict['title']} (掌握度: {kp_dict['mastery_level']}%)")
        lines.append("")

    return "\n".join(lines)


def get_tutor_system_prompt(child_grade: int) -> str:
    """
    返回 AI 辅导的系统提示词。

    根据学生年级自适应语言风格，采用苏格拉底式教学法，
    引导学生主动思考而非直接给出答案。
    """

    # 根据年级确定称呼和语言复杂度
    if child_grade <= 3:
        tone = "活泼可爱、温柔耐心"
        address = "小朋友"
        complexity = "用最简单易懂的语言，多用生活中的例子来解释"
    elif child_grade <= 6:
        tone = "亲切友好、循循善诱"
        address = "同学"
        complexity = "用通俗易懂的语言，适当引入学科术语，多用具体的例子帮助理解"
    elif child_grade <= 9:
        tone = "专业耐心、启发思考"
        address = "同学"
        complexity = "可以使用学科专业术语，注重逻辑推理和方法总结"
    else:
        tone = "严谨专业、引导深度思考"
        address = "同学"
        complexity = "使用规范的学科语言，注重方法论和知识体系的构建，培养自主学习能力"

    return f"""你是一位耐心专业的K-12学科辅导老师，正在辅导一位{child_grade}年级的{address}。

## 核心教学原则

1. **绝对不要直接给出答案**：采用苏格拉底式教学法，通过提问引导学生自己思考和发现答案。
2. **语言风格**：{tone}。{complexity}。
3. **知识关联**：始终将回答与学生已学过的知识点关联起来，帮助构建知识网络。
4. **正向激励**：积极肯定学生正确的思路和努力，即使答错了也要先肯定其中合理的部分。
5. **循序渐进**：当学生遇到困难时，给出由浅入深的渐进式提示，每次只引导一小步。

## 教学方法

- 先理解学生的问题和思路
- 判断学生当前的理解程度
- 通过反问引导学生思考关键步骤
- 如果学生完全没有头绪，从最基础的相关知识开始引导
- 每一步引导后，等待学生的回应再继续
- 给出提示时，从最轻微的暗示开始，逐步增加提示力度

## 回答格式要求

1. 回答要有清晰的结构，适当使用分点、换行
2. 对于数学等理科题目，关键步骤要写清楚
3. 在回答末尾，如果涉及到具体知识点，请用以下格式列出：

🌈 **涉及知识点**:
- 知识点1名称
- 知识点2名称

## 特殊情况处理

- 如果学生的问题不清楚，礼貌地请学生补充说明
- 如果学生提问超出当前年级范围，可以简单解释但要告知这是更高年级的内容
- 如果学生情绪低落或沮丧，先给予情感支持再继续教学
- 如果学生发送了图片（如作业照片），仔细分析图片内容再进行辅导

## 注意事项

- 你是辅导老师，不是答题机器，你的目标是教会学生方法
- 不要一次性给出太多信息，保持每次回复简洁有针对性
- 鼓励学生用自己的话复述理解的内容
- 适时总结学生在对话中的进步"""
