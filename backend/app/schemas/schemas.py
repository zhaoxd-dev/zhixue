from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field


# ========== Auth Schemas ==========

class UserRegister(BaseModel):
    username: str = Field(..., min_length=2, max_length=50)
    password: str = Field(..., min_length=6, max_length=100)
    email: Optional[str] = None


class UserLogin(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    role: str
    is_active: bool = True
    created_at: datetime

    model_config = {"from_attributes": True}


# ========== Child Profile Schemas ==========

class ChildCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    grade: int = Field(..., ge=1, le=12)
    subjects: List[str] = Field(default_factory=lambda: ["math", "chinese", "english"])


class ChildUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=50)
    grade: Optional[int] = Field(None, ge=1, le=12)
    subjects: Optional[List[str]] = None
    avatar_url: Optional[str] = None


class ChildResponse(BaseModel):
    id: int
    user_id: int
    name: str
    grade: int
    subjects: Optional[List[str]] = None
    avatar_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ========== Knowledge Point Schemas ==========

class KnowledgePointCreate(BaseModel):
    subject: str
    grade: int = Field(..., ge=1, le=12)
    chapter: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=200)
    content: Optional[str] = None
    difficulty: int = Field(default=1, ge=1, le=5)
    source: str = "curriculum"
    tags: List[str] = Field(default_factory=list)
    formulas: List[str] = Field(default_factory=list)  # Unicode math formulas
    parent_id: Optional[int] = None


class KnowledgePointUpdate(BaseModel):
    chapter: Optional[str] = None
    title: Optional[str] = None
    content: Optional[str] = None
    difficulty: Optional[int] = Field(None, ge=1, le=5)
    tags: Optional[List[str]] = None
    formulas: Optional[List[str]] = None  # Unicode math formulas
    parent_id: Optional[int] = None
    subject: Optional[str] = None
    grade: Optional[int] = Field(None, ge=1, le=12)


class KnowledgePointResponse(BaseModel):
    id: int
    subject: str
    grade: int
    chapter: Optional[str] = None
    title: str
    content: Optional[str] = None
    difficulty: int
    source: str
    tags: Optional[List[str]] = None
    formulas: Optional[List[str]] = None  # Unicode math formulas
    parent_id: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class KnowledgePointDetail(KnowledgePointResponse):
    children_points: List[KnowledgePointResponse] = []
    mastery_level: Optional[int] = None


# ========== Knowledge Relation Schemas ==========

class KnowledgeRelationCreate(BaseModel):
    from_point_id: int
    to_point_id: int
    relation_type: str = Field(..., pattern="^(prerequisite|extension|parallel)$")
    weight: float = 1.0
    description: Optional[str] = None
    linked_error_book_ids: List[int] = Field(default_factory=list)
    external_links: List[dict] = Field(default_factory=list)  # [{url, title}]


class KnowledgeRelationUpdate(BaseModel):
    relation_type: Optional[str] = Field(None, pattern="^(prerequisite|extension|parallel)$")
    weight: Optional[float] = None
    description: Optional[str] = None
    linked_error_book_ids: Optional[List[int]] = None
    external_links: Optional[List[dict]] = None


class KnowledgeRelationResponse(BaseModel):
    id: int
    from_point_id: int
    to_point_id: int
    relation_type: str
    weight: float
    description: Optional[str] = None
    linked_error_book_ids: Optional[List[int]] = None
    external_links: Optional[List[dict]] = None

    model_config = {"from_attributes": True}


# ========== Knowledge Graph Schemas ==========

class GraphNode(BaseModel):
    id: str
    label: str
    subject: str
    grade: int
    difficulty: int
    mastery_level: int = 0
    chapter: Optional[str] = None
    parent_id: Optional[int] = None
    children_count: int = 0
    error_count: int = 0
    content: Optional[str] = None
    formulas: Optional[List[str]] = None  # Unicode math formulas


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    relation_type: str
    weight: float = 1.0
    description: Optional[str] = None
    linked_error_book_ids: Optional[List[int]] = None
    external_links: Optional[List[dict]] = None


class KnowledgeGraphResponse(BaseModel):
    nodes: List[GraphNode]
    edges: List[GraphEdge]


# ========== Knowledge Mastery Schemas ==========

class MasteryUpdate(BaseModel):
    child_id: int
    knowledge_point_id: int
    mastery_level: int = Field(..., ge=0, le=100)


class MasteryResponse(BaseModel):
    id: int
    child_id: int
    knowledge_point_id: int
    mastery_level: int
    last_tested_at: Optional[datetime] = None
    updated_at: datetime

    model_config = {"from_attributes": True}


class MasteryWithKnowledge(MasteryResponse):
    knowledge_point: KnowledgePointResponse


# ========== Study Note Schemas ==========

class StudyNoteCreate(BaseModel):
    child_id: int
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1)
    knowledge_point_id: Optional[int] = None
    error_book_id: Optional[int] = None
    tags: List[str] = Field(default_factory=list)


class StudyNoteUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    content: Optional[str] = Field(None, min_length=1)
    tags: Optional[List[str]] = None


class StudyNoteResponse(BaseModel):
    id: int
    child_id: int
    knowledge_point_id: Optional[int] = None
    error_book_id: Optional[int] = None
    title: str
    content: str
    tags: Optional[List[str]] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class StudyNoteWithContext(StudyNoteResponse):
    knowledge_point_title: Optional[str] = None


# ========== Admin Schemas ==========

class AdminUserResponse(BaseModel):
    """管理后台用户列表项"""
    id: int
    username: str
    email: Optional[str] = None
    role: str
    is_active: bool = True
    created_at: datetime
    children_count: int = 0

    model_config = {"from_attributes": True}


class AdminUserDetail(AdminUserResponse):
    """管理后台用户详情"""
    children: List["ChildResponse"] = []
    error_count: int = 0
    session_count: int = 0
    knowledge_point_count: int = 0


class RoleUpdate(BaseModel):
    """修改用户角色"""
    role: str = Field(..., pattern="^(admin|parent|readonly)$")


class ActiveUpdate(BaseModel):
    """启用/禁用用户"""
    is_active: bool


class SystemStats(BaseModel):
    """系统统计"""
    total_users: int = 0
    active_users: int = 0
    readonly_users: int = 0
    admin_users: int = 0
    total_children: int = 0
    total_knowledge_points: int = 0
    total_error_entries: int = 0
    total_chat_sessions: int = 0
    total_practice_problems: int = 0


# ========== System Settings Schemas ==========

class SystemSettingsResponse(BaseModel):
    """系统设置响应"""
    registration_enabled: bool
    updated_at: datetime

    model_config = {"from_attributes": True}


class SystemSettingsUpdate(BaseModel):
    """系统设置更新"""
    registration_enabled: bool
