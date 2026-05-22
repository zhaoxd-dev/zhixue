from datetime import datetime
from typing import Optional, List

from sqlalchemy import String, Integer, Text, DateTime, ForeignKey, Float, Boolean, Enum as SAEnum, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.core.database import Base

import enum


class UserRole(str, enum.Enum):
    ADMIN = "admin"     # 管理员: 管理所有用户
    PARENT = "parent"   # 正常用户: 完整功能
    READONLY = "readonly" # 只读用户: 只能浏览, 不能CRUD/AI
    CHILD = "child"     # 保留兼容


class Subject(str, enum.Enum):
    MATH = "math"
    CHINESE = "chinese"
    ENGLISH = "english"
    PHYSICS = "physics"
    CHEMISTRY = "chemistry"
    BIOLOGY = "biology"
    HISTORY = "history"
    GEOGRAPHY = "geography"
    POLITICS = "politics"


class RelationType(str, enum.Enum):
    PREREQUISITE = "prerequisite" # 前置知识
    EXTENSION = "extension"       # 扩展知识
    PARALLEL = "parallel"         # 平行知识


class KnowledgeSource(str, enum.Enum):
    CURRICULUM = "curriculum" # 课纲
    CUSTOM = "custom"         # 用户自定义
    EXTRACTED = "extracted"   # AI提取


class ErrorStatus(str, enum.Enum):
    UNRESOLVED = "unresolved"
    RESOLVED = "resolved"
    MASTERED = "mastered"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    email: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default=UserRole.PARENT.value)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True) # 账号启用/禁用
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    children: Mapped[List["ChildProfile"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class ChildProfile(Base):
    __tablename__ = "children_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(50))
    grade: Mapped[int] = mapped_column(Integer) # 1-12
    subjects: Mapped[Optional[dict]] = mapped_column(JSON, default=list) # ["math", "chinese", ...]
    avatar_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="children")
    mastery_records: Mapped[List["KnowledgeMastery"]] = relationship(back_populates="child", cascade="all, delete-orphan")


class KnowledgePoint(Base):
    __tablename__ = "knowledge_points"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    subject: Mapped[str] = mapped_column(String(20), index=True)
    grade: Mapped[int] = mapped_column(Integer, index=True)
    chapter: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    difficulty: Mapped[int] = mapped_column(Integer, default=1) # 1-5
    source: Mapped[str] = mapped_column(String(20), default=KnowledgeSource.CURRICULUM.value)
    tags: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    formulas: Mapped[Optional[list]] = mapped_column(JSON, default=list)  # Unicode math formulas
    parent_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_points.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    children_points: Mapped[List["KnowledgePoint"]] = relationship(back_populates="parent_point")
    parent_point: Mapped[Optional["KnowledgePoint"]] = relationship(
        back_populates="children_points", remote_side="KnowledgePoint.id"
    )

    relations_from: Mapped[List["KnowledgeRelation"]] = relationship(
        back_populates="from_point", foreign_keys="KnowledgeRelation.from_point_id"
    )
    relations_to: Mapped[List["KnowledgeRelation"]] = relationship(
        back_populates="to_point", foreign_keys="KnowledgeRelation.to_point_id"
    )


class KnowledgeRelation(Base):
    __tablename__ = "knowledge_relations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    from_point_id: Mapped[int] = mapped_column(ForeignKey("knowledge_points.id", ondelete="CASCADE"))
    to_point_id: Mapped[int] = mapped_column(ForeignKey("knowledge_points.id", ondelete="CASCADE"))
    relation_type: Mapped[str] = mapped_column(String(20)) # prerequisite, extension, parallel
    weight: Mapped[float] = mapped_column(Float, default=1.0)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True) # 关联描述
    linked_error_book_ids: Mapped[Optional[dict]] = mapped_column(JSON, default=list) # 关联的错题本条ID
    external_links: Mapped[Optional[dict]] = mapped_column(JSON, default=list) # 外部链接 [url, title]

    from_point: Mapped["KnowledgePoint"] = relationship(back_populates="relations_from", foreign_keys=[from_point_id])
    to_point: Mapped["KnowledgePoint"] = relationship(back_populates="relations_to", foreign_keys=[to_point_id])


class KnowledgeMastery(Base):
    __tablename__ = "knowledge_mastery"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children_profiles.id", ondelete="CASCADE"))
    knowledge_point_id: Mapped[int] = mapped_column(ForeignKey("knowledge_points.id", ondelete="CASCADE"))
    mastery_level: Mapped[int] = mapped_column(Integer, default=0) # 0-100
    last_tested_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    child: Mapped["ChildProfile"] = relationship(back_populates="mastery_records")
    knowledge_point: Mapped["KnowledgePoint"] = relationship()


class LearningRecord(Base):
    __tablename__ = "learning_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children_profiles.id", ondelete="CASCADE"))
    record_type: Mapped[str] = mapped_column(String(20)) # note, photo, video, class_note
    title: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    content: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    media_urls: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    extracted_knowledge_ids: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children_profiles.id", ondelete="CASCADE"))
    title: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    context_knowledge_ids: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    messages: Mapped[List["ChatMessage"]] = relationship(back_populates="session", cascade="all, delete-orphan")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("chat_sessions.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(20)) # user, assistant
    content: Mapped[str] = mapped_column(Text)
    media_urls: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    session: Mapped["ChatSession"] = relationship(back_populates="messages")


class ErrorBookEntry(Base):
    __tablename__ = "error_book"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children_profiles.id", ondelete="CASCADE"))
    problem_content: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    problem_image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    subject: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    knowledge_point_ids: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    child_attempt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    child_attempt_image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    stuck_points: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    analysis: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    correct_solution: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=ErrorStatus.UNRESOLVED.value)
    entry_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class StudyNote(Base):
    """心得体会 - 可关联到知识点或错题"""
    __tablename__ = "study_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children_profiles.id", ondelete="CASCADE"))
    knowledge_point_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("knowledge_points.id", ondelete="SET NULL"), nullable=True
    )
    error_book_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("error_book.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    tags: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PracticeProblem(Base):
    __tablename__ = "practice_problems"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    error_book_id: Mapped[int] = mapped_column(ForeignKey("error_book.id", ondelete="CASCADE"))
    knowledge_point_ids: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    problem_content: Mapped[str] = mapped_column(Text, nullable=True)
    answer: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    child_answer: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_correct: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    attempted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class SystemSettings(Base):
    """系统设置表（单例模式，只有一条记录）"""
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    registration_enabled: Mapped[bool] = mapped_column(Boolean, default=True, comment="是否允许注册")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
