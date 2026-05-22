"""
AI 辅导聊天 API 路由

提供会话管理和 AI 辅导对话功能，支持流式 / 非流式两种模式。
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select, desc, func as sa_func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from typing import List, Optional
from pydantic import BaseModel, Field
from datetime import datetime
import json
import logging

from app.core.database import get_db
from app.core.config import get_settings
from app.core.security import get_current_user_id, require_writable
from app.models.models import ChatSession, ChatMessage, ChildProfile, ErrorBookEntry
from app.services.rag_service import build_tutor_context, get_tutor_system_prompt
from app.services.llm_provider import call_llm_text, call_llm_multimodal, stream_llm, resolve_model, get_available_models
from app.services.ai_service import _resolve_image_url

router = APIRouter()
settings = get_settings()


# —— Pydantic Schemas ——


class SessionCreate(BaseModel):
    child_id: int
    title: Optional[str] = None
    subject: Optional[str] = None  # 聚焦 RAG 检索的学科


class SessionResponse(BaseModel):
    id: int
    child_id: int
    title: Optional[str] = None
    context_knowledge_ids: Optional[list] = None
    created_at: datetime
    updated_at: datetime
    message_count: int = 0

    model_config = {"from_attributes": True}


class MessageCreate(BaseModel):
    content: str
    media_urls: list[str] = Field(default_factory=list)


class MessageResponse(BaseModel):
    id: int
    session_id: int
    role: str
    content: str
    media_urls: Optional[list] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatRequest(BaseModel):
    session_id: int
    content: str
    media_urls: list[str] = Field(default_factory=list)
    model_id: Optional[str] = None  # 格式: "provider:model", 如 "qwen:qwen-max"


# —— Helper ——


async def _verify_child_ownership(
    child_id: int,
    user_id: int,
    db: AsyncSession,
) -> ChildProfile:
    """验证子女归属权，返回 ChildProfile 或抛出 403/404。"""
    result = await db.execute(
        select(ChildProfile).where(ChildProfile.id == child_id)
    )
    child = result.scalar_one_or_none()
    if child is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该子女档案",
        )
    if child.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权访问该子女档案",
        )
    return child


async def _verify_session_ownership(
    session_id: int,
    user_id: int,
    db: AsyncSession,
) -> tuple[ChatSession, ChildProfile]:
    """验证会话归属权。返回 (ChatSession, ChildProfile) 或抛出异常。"""
    result = await db.execute(
        select(ChatSession).where(ChatSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该会话",
        )
    child = await _verify_child_ownership(session.child_id, user_id, db)
    return session, child


# —— Endpoints ——


@router.post("/sessions", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_session(
    data: SessionCreate,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """创建新的辅导会话"""
    await _verify_child_ownership(data.child_id, user_id, db)

    session = ChatSession(
        child_id=data.child_id,
        title=data.title,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)

    return SessionResponse(
        id=session.id,
        child_id=session.child_id,
        title=session.title,
        context_knowledge_ids=session.context_knowledge_ids,
        created_at=session.created_at,
        updated_at=session.updated_at,
        message_count=0,
    )


@router.get("/sessions", response_model=List[SessionResponse])
async def list_sessions(
    child_id: int = Query(..., description="子女ID"),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取子女的辅导会话列表"""
    await _verify_child_ownership(child_id, user_id, db)

    # 子查询: 统计每个会话的消息数量
    msg_count_subq = (
        select(
            ChatMessage.session_id,
            sa_func.count(ChatMessage.id).label("msg_count"),
        )
        .group_by(ChatMessage.session_id)
        .subquery()
    )

    stmt = (
        select(ChatSession, msg_count_subq.c.msg_count)
        .outerjoin(msg_count_subq, ChatSession.id == msg_count_subq.c.session_id)
        .where(ChatSession.child_id == child_id)
        .order_by(desc(ChatSession.updated_at))
        .limit(limit)
    )

    result = await db.execute(stmt)
    rows = result.all()

    return [
        SessionResponse(
            id=session.id,
            child_id=session.child_id,
            title=session.title,
            context_knowledge_ids=session.context_knowledge_ids,
            created_at=session.created_at,
            updated_at=session.updated_at,
            message_count=msg_count or 0,
        )
        for session, msg_count in rows
    ]


@router.get("/sessions/{session_id}")
async def get_session(
    session_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
):
    """获取会话详情及所有消息"""
    session, child = await _verify_session_ownership(session_id, user_id, db)

    # 加载所有消息
    msg_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at)
    )
    messages = msg_result.scalars().all()

    return {
        "id": session.id,
        "child_id": session.child_id,
        "title": session.title,
        "context_knowledge_ids": session.context_knowledge_ids,
        "created_at": session.created_at,
        "updated_at": session.updated_at,
        "messages": [
            MessageResponse.model_validate(msg).model_dump()
            for msg in messages
        ],
    }


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    session_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """删除辅导会话"""
    session, _ = await _verify_session_ownership(session_id, user_id, db)
    await db.delete(session)
    await db.commit()


# —— 非流式聊天 ——


@router.post("/chat", response_model=MessageResponse)
async def chat(
    request: ChatRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    发送消息并获取 AI 辅导回复（非流式）。

    流程: 验证会话 → 保存用户消息 → 构建 RAG 上下文 →
         调用 AI → 保存助手消息 → 自动设置标题 → 返回助手消息
    """
    # 1. 验证会话和权限
    session, child = await _verify_session_ownership(request.session_id, user_id, db)

    # 2. 保存用户消息
    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=request.content,
        media_urls=request.media_urls or [],
    )
    db.add(user_msg)
    await db.commit()
    await db.refresh(user_msg)

    # 3. 构建 RAG 上下文
    context = await build_tutor_context(
        db,
        child_id=session.child_id,
        question=request.content,
        session_knowledge_ids=session.context_knowledge_ids,
    )

    # 4. 获取系统提示词
    system_prompt = get_tutor_system_prompt(child.grade)
    full_system = system_prompt + "\n\n" + context if context else system_prompt

    # 5. 构建对话历史（最近 20 条）
    history_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session.id)
        .where(ChatMessage.id != user_msg.id)  # 排除刚保存的用户消息
        .order_by(desc(ChatMessage.created_at))
        .limit(20)
    )
    history_messages = list(reversed(history_result.scalars().all()))

    # 6. 调用 AI
    if request.media_urls:
        # 拼接历史对话为文本上下文
        history_text = ""
        for msg in history_messages:
            role_label = "学生" if msg.role == "user" else "老师"
            history_text += f"{role_label}: {msg.content}\n"
        full_content = history_text + f"学生: {request.content}" if history_text else request.content

        ai_response = await call_llm_multimodal(
            system_prompt=full_system,
            text_content=full_content,
            image_urls=request.media_urls,
            model_full_id=request.model_id,
            auto_switch_multimodal=True,
        )
    else:
        # 拼接历史对话为文本上下文
        history_text = ""
        for msg in history_messages:
            role_label = "学生" if msg.role == "user" else "老师"
            history_text += f"{role_label}: {msg.content}\n"
        full_content = history_text + f"学生: {request.content}" if history_text else request.content

        ai_response = await call_llm_text(
            system_prompt=full_system,
            user_content=full_content,
            model_full_id=request.model_id,
        )

    # 7. 保存助手消息
    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=ai_response,
    )
    db.add(assistant_msg)

    # 8. 自动设置会话标题（首次对话时）
    if not session.title:
        session.title = request.content[:20] + ("..." if len(request.content) > 20 else "")

    await db.commit()
    await db.refresh(assistant_msg)

    return assistant_msg


# —— 流式聊天 ——


async def _stream_chat_response(
    messages: list[dict],
    model_full_id: str | None = None,
):
    """
    内部生成器: 向 LLM 发起流式请求，逐块 yield SSE 行。
    如果所有 provider 均未配置则返回 mock 响应。
    """
    _log = logging.getLogger("tutor")

    # Mock 模式
    try:
        resolve_model(model_full_id)
    except ValueError:
        mock_text = (
            "[AI服务未配置] 你问的问题很好! 让我帮你分析一下...\n\n"
            "根据你学过的知识，你觉得应该从哪个角度来思考这个问题呢?"
        )
        for i in range(0, len(mock_text), 5):
            chunk = mock_text[i : i + 5]
            yield f"data: {json.dumps({'content': chunk, 'done': False}, ensure_ascii=False)}\n\n"
        yield f"data: {json.dumps({'content': '', 'done': True}, ensure_ascii=False)}\n\n"
        return

    _log.info("[stream_chat] calling stream_llm, model_id=%s", model_full_id)
    line_count = 0
    try:
        async for line in stream_llm(messages, model_full_id=model_full_id, auto_switch_multimodal=True):
            line_count += 1
            if line_count <= 2:
                _log.info("[stream_chat] llm line #%d: %s", line_count, line[:120])
            yield line
    except Exception as e:
        _log.error("[stream_chat] stream_llm error: %s", e, exc_info=True)
        yield f"data: {json.dumps({'content': f'[AI调用异常: {str(e)}]', 'done': False}, ensure_ascii=False)}\n\n"
        yield f"data: {json.dumps({'content': '', 'done': True}, ensure_ascii=False)}\n\n"
    _log.info("[stream_chat] finished, line_count=%d", line_count)


@router.post("/chat/stream")
async def chat_stream(
    request: ChatRequest,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    发送消息并获取 AI 辅导回复（SSE 流式）。

    SSE 格式:
    data: {"content": "chunk", "done": false}
    data: {"content": "", "done": true, "message_id": 123}
    """
    # 1. 验证会话和权限
    session, child = await _verify_session_ownership(request.session_id, user_id, db)

    # 2. 保存用户消息
    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=request.content,
        media_urls=request.media_urls or [],
    )
    db.add(user_msg)
    await db.commit()
    await db.refresh(user_msg)

    # 3. 构建 RAG 上下文
    context = await build_tutor_context(
        db,
        child_id=session.child_id,
        question=request.content,
        session_knowledge_ids=session.context_knowledge_ids,
    )

    # 4. 系统提示词
    system_prompt = get_tutor_system_prompt(child.grade)
    full_system = system_prompt + "\n\n" + context if context else system_prompt

    # 5. 构建对话历史（最近 20 条，排除刚保存的用户消息）
    history_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session.id)
        .where(ChatMessage.id != user_msg.id)
        .order_by(desc(ChatMessage.created_at))
        .limit(20)
    )
    history_messages = list(reversed(history_result.scalars().all()))

    # 6. 组装 API 消息列表
    api_messages: list[dict] = [{"role": "system", "content": full_system}]

    for msg in history_messages:
        api_messages.append({"role": msg.role, "content": msg.content})

    # 当前用户消息
    if request.media_urls:
        user_content: list[dict] = [{"type": "text", "text": request.content}]
        for url in request.media_urls:
            try:
                resolved = await _resolve_image_url(url)
                user_content.append({"type": "image_url", "image_url": {"url": resolved}})
            except Exception as e:
                logger.warning("resolve image url failed: %s, url=%s", e, url)
        api_messages.append({"role": "user", "content": user_content})
    else:
        api_messages.append({"role": "user", "content": request.content})
        # model resolved by provider layer

    # 7. 自动设置会话标题
    if not session.title:
        session.title = request.content[:20] + ("..." if len(request.content) > 20 else "")
        await db.commit()

    # 8. 流式生成器（含落库逻辑）
    collected_chunks: list[str] = []
    _log = logging.getLogger("tutor")

    async def generate():
        _log.info("[stream] generate() started, has_media=%s", bool(request.media_urls))
        # Send a heartbeat comment to keep the SSE connection alive
        # while the LLM processes the (potentially large) request
        yield ": keepalive\n\n"
        try:
            chunk_idx = 0
            async for chunk_line in _stream_chat_response(api_messages, model_full_id=request.model_id):
                chunk_idx += 1
                if chunk_idx <= 2:
                    _log.info("[stream] first chunks: %s", chunk_line[:120])
                # 解析并收集内容
                if chunk_line.startswith("data: "):
                    try:
                        chunk_data = json.loads(chunk_line[6:])
                        content_piece = chunk_data.get("content", "")
                        if content_piece:
                            collected_chunks.append(content_piece)

                        if chunk_data.get("done"):
                            # 流结束 → 保存助手消息
                            full_text = "".join(collected_chunks)
                            _log.info("[stream] done, total_chunks=%d, text_len=%d", chunk_idx, len(full_text))
                            if full_text:
                                assistant_msg = ChatMessage(
                                    session_id=session.id,
                                    role="assistant",
                                    content=full_text,
                                )
                                db.add(assistant_msg)
                                await db.commit()
                                await db.refresh(assistant_msg)
                                # 发送包含 message_id 的终止帧
                                yield f"data: {json.dumps({'content': '', 'done': True, 'message_id': assistant_msg.id}, ensure_ascii=False)}\n\n"
                            return
                        else:
                            yield chunk_line
                    except json.JSONDecodeError:
                        pass
                    except Exception as e:
                        _log.error("[stream] chunk parse error at #%d: %s", chunk_idx, e)
                else:
                    # 非 data: 行直接透传
                    yield chunk_line
            _log.info("[stream] generator exhausted, total_chunks=%d", chunk_idx)
        except Exception as e:
            _log.error("[stream] generate() error: %s", e, exc_info=True)
            yield f"data: {json.dumps({'content': f'[流式输出异常: {str(e)}]', 'done': False}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'content': '', 'done': True}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# —— 会话总结 → 导出到错题本 ——


class SummarizeRequest(BaseModel):
    model_id: Optional[str] = None


class SummarizeResponse(BaseModel):
    problem_content: str
    stuck_points: str
    subject: Optional[str] = None
    suggested_knowledge_points: list[str] = []
    image_urls: list[str] = []


@router.post("/sessions/{session_id}/summarize", response_model=SummarizeResponse)
async def summarize_session(
    session_id: int,
    data: SummarizeRequest = SummarizeRequest(),
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    根据辅导会话内容，让 AI 总结出核心问题描述，用于导出到错题本。

    返回: 问题简述、卡点分析、学科猜测、相关知识点建议、会话中出现的图片列表。
    """
    session, child = await _verify_session_ownership(session_id, user_id, db)

    # 加载所有消息
    msg_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at)
    )
    messages = msg_result.scalars().all()

    if not messages:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="该会话暂无消息，无法生成总结")

    # 收集会话中的图片
    image_urls: list[str] = []
    conversation_text = ""
    for msg in messages:
        role_label = "学生" if msg.role == "user" else "老师"
        conversation_text += f"{role_label}: {msg.content}\n"
        if msg.media_urls and isinstance(msg.media_urls, list):
            for url in msg.media_urls:
                if url and url not in image_urls:
                    image_urls.append(url)

    # 构建总结 prompt
    grade_label = f"小学{child.grade}年级" if child.grade <= 6 else (
        f"初中{child.grade - 6}年级" if child.grade <= 9 else f"高中{child.grade - 9}年级"
    )
    system_prompt = f"""你是一位{grade_label}学生的学习助手，请根据以下辅导对话内容，总结出本次辅导涉及的核心问题。

请以 JSON 格式返回，包含以下字段:
- problem_content: 对这道题/这个知识难点的简洁描述（50字以内），写清楚题目要求或困惑点
- stuck_points: 学生的卡点/错误原因分析（100字以内）
- subject: 学科（math/chinese/english/physics/chemistry/biology/history/geography/politics 之一）
- suggested_knowledge_points: 涉及的知识点名称列表（5个以内，简短名称）

只返回 JSON，不要有其他内容。"""

    user_content = f"以下是辅导对话记录: \n\n{conversation_text}\n\n请总结这次辅导的核心问题。"

    # 调用 AI
    try:
        ai_response = await call_llm_text(
            system_prompt=system_prompt,
            user_content=user_content,
            model_full_id=data.model_id,
        )
        # 解析 JSON
        import re
        json_match = re.search(r"\{.*\}", ai_response, re.DOTALL)
        if json_match:
            import json as _json
            parsed = _json.loads(json_match.group())
            return SummarizeResponse(
                problem_content=parsed.get("problem_content", ""),
                stuck_points=parsed.get("stuck_points", ""),
                subject=parsed.get("subject"),
                suggested_knowledge_points=parsed.get("suggested_knowledge_points", []),
                image_urls=image_urls,
            )
    except Exception:
        pass

    # 回退: 用对话首句作为描述
    first_user_msg = next((m for m in messages if m.role == "user"), None)
    return SummarizeResponse(
        problem_content=(first_user_msg.content[:80] if first_user_msg else "辅导内容") + "...",
        stuck_points="",
        subject=None,
        suggested_knowledge_points=[],
        image_urls=image_urls,
    )


class ExportToErrorbookResponse(BaseModel):
    entry_id: int
    problem_content: str
    subject: Optional[str] = None


@router.post("/sessions/{session_id}/export-to-errorbook", response_model=ExportToErrorbookResponse)
async def export_session_to_errorbook(
    session_id: int,
    db: AsyncSession = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """
    将辅导会话内容精简总结后导入错题本。

    流程: 加载会话消息 → AI 总结 → 创建错题本条目。
    会话删除后，已导入的错题本记录仍然保留。
    """
    session, child = await _verify_session_ownership(session_id, user_id, db)

    # 加载所有消息
    msg_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at)
    )
    messages = msg_result.scalars().all()

    if not messages:
        raise HTTPException(status_code=400, detail="该会话暂无消息，无法导出")

    # 收集会话中的图片和文本
    image_urls: list[str] = []
    conversation_text = ""
    for msg in messages:
        role_label = "学生" if msg.role == "user" else "老师"
        conversation_text += f"{role_label}: {msg.content}\n"
        if msg.media_urls and isinstance(msg.media_urls, list):
            for url in msg.media_urls:
                if url and url not in image_urls:
                    image_urls.append(url)

    # 构建总结 prompt
    grade_label = f"小学{child.grade}年级" if child.grade <= 6 else (
        f"初中{child.grade - 6}年级" if child.grade <= 9 else f"高中{child.grade - 9}年级"
    )
    system_prompt = f"""你是一位{grade_label}学生的学习助手，请根据以下辅导对话内容，总结出本次辅导涉及的核心问题。

请以 JSON 格式返回，包含以下字段:
- problem_content: 对这道题/这个知识难点的简洁描述（50字以内），写清楚题目要求或困惑点
- stuck_points: 学生的卡点/错误原因分析（100字以内）
- subject: 学科（math/chinese/english/physics/chemistry/biology/history/geography/politics 之一）

只返回 JSON，不要有其他内容。"""

    user_content = f"以下是辅导对话记录: \n\n{conversation_text}\n\n请总结这次辅导的核心问题。"

    # 调用 AI
    problem_content = ""
    stuck_points = ""
    subject = None
    try:
        ai_response = await call_llm_text(
            system_prompt=system_prompt,
            user_content=user_content,
        )
        import re
        json_match = re.search(r"\{.*\}", ai_response, re.DOTALL)
        if json_match:
            parsed = json.loads(json_match.group())
            problem_content = parsed.get("problem_content", "")
            stuck_points = parsed.get("stuck_points", "")
            subject = parsed.get("subject")
    except Exception:
        pass

    # 回退: 用对话首句作为描述
    if not problem_content:
        first_user_msg = next((m for m in messages if m.role == "user"), None)
        problem_content = (first_user_msg.content[:80] if first_user_msg else "辅导内容") + "..."

    # 创建错题本条目
    entry = ErrorBookEntry(
        child_id=child.id,
        problem_content=problem_content,
        stuck_points=stuck_points or None,
        subject=subject,
        problem_image_url=image_urls[0] if image_urls else None,
        entry_type="errorbook",
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)

    return ExportToErrorbookResponse(
        entry_id=entry.id,
        problem_content=entry.problem_content,
        subject=entry.subject,
    )

