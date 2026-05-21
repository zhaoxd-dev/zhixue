// ============= User & Auth Types =============

export interface User {
  id: number;
  username: string;
  email?: string;
  role: string;
  created_at: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  email?: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

// ============= Child Profile Types =============

export interface Child {
  id: number;
  user_id: number;
  name: string;
  grade: number;
  subjects: string[];
  avatar_url?: string;
  created_at: string;
  updated_at: string;
}

export interface ChildCreate {
  name: string;
  grade: number;
  subjects: string[];
}

export interface ChildUpdate {
  name?: string;
  grade?: number;
  subjects?: string[];
  avatar_url?: string;
}

// ============= Knowledge Types =============

export interface KnowledgePoint {
  id: number;
  subject: string;
  grade: number;
  chapter?: string;
  title: string;
  content?: string;
  difficulty: number;
  source: string;
  tags: string[];
  parent_id?: number;
  created_at: string;
}

export interface KnowledgePointDetail extends KnowledgePoint {
  children_points: KnowledgePoint[];
  mastery_level?: number;
}

export interface KnowledgeRelation {
  id: number;
  from_point_id: number;
  to_point_id: number;
  relation_type: 'prerequisite' | 'extension' | 'parallel';
  weight: number;
  description?: string;
  linked_error_book_ids?: number[];
  external_links?: Array<{ url: string; title: string }>;
}

export interface GraphNode {
  id: string;
  label: string;
  subject: string;
  grade: number;
  difficulty: number;
  mastery_level: number;
  chapter?: string;
  parent_id?: number;
  children_count: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  weight: number;
  description?: string;
  linked_error_book_ids?: number[];
  external_links?: Array<{ url: string; title: string }>;
}

export interface KnowledgeGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// ============= Mastery Types =============

export interface Mastery {
  id: number;
  child_id: number;
  knowledge_point_id: number;
  mastery_level: number;
  last_tested_at?: string;
  updated_at: string;
}

export interface MasteryWithKnowledge extends Mastery {
  knowledge_point: KnowledgePoint;
}

// ============= Learning Record Types =============

export type RecordType = 'note' | 'photo' | 'video' | 'class_note';

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  note: '文字笔记',
  photo: '照片笔记',
  video: '视频笔记',
  class_note: '课堂笔记',
};

export interface LearningRecord {
  id: number;
  child_id: number;
  record_type: RecordType;
  title?: string;
  content?: string;
  media_urls: string[];
  extracted_knowledge_ids: number[];
  created_at: string;
}

export interface LearningRecordCreate {
  child_id: number;
  record_type: RecordType;
  title: string;
  content?: string;
  media_urls: string[];
}

export interface ExtractedKnowledge {
  title: string;
  matched_point_id?: number;
  confidence: number;
}

export interface ExtractResponse {
  record_id: number;
  extracted: ExtractedKnowledge[];
}

export interface UploadResponse {
  url: string;
  filename: string;
}

// ============= Subject & Grade Helpers =============

export const SUBJECTS: Record<string, string> = {
  math: '数学',
  chinese: '语文',
  english: '英语',
  physics: '物理',
  chemistry: '化学',
  biology: '生物',
  history: '历史',
  geography: '地理',
  politics: '政治',
};

export const GRADE_LABELS: Record<number, string> = {
  1: '一年级',
  2: '二年级',
  3: '三年级',
  4: '四年级',
  5: '五年级',
  6: '六年级',
  7: '七年级',
  8: '八年级',
  9: '九年级',
  10: '高一',
  11: '高二',
  12: '高三',
};

export const GRADE_GROUPS = {
  primary: { label: '小学', grades: [1, 2, 3, 4, 5, 6] },
  middle: { label: '初中', grades: [7, 8, 9] },
  high: { label: '高中', grades: [10, 11, 12] },
};

// ============= Chat / Tutor Types =============

export interface ChatSession {
  id: number;
  child_id: number;
  title?: string;
  context_knowledge_ids?: number[];
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ChatMessage {
  id: number;
  session_id: number;
  role: 'user' | 'assistant';
  content: string;
  media_urls?: string[];
  created_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface SessionCreateRequest {
  child_id: number;
  title?: string;
  subject?: string;
}

export interface ChatRequest {
  session_id: number;
  content: string;
  media_urls?: string[];
}

export interface StreamChunk {
  content: string;
  done: boolean;
  message_id?: number;
}

// ============= LLM Model Types =============

export interface LLMModel {
  id: string;       // "provider:model", e.g. "qwen:qwen-max"
  model_id: string; // provider-internal model id
  provider_id: string;
  provider_name: string;
  name: string;    // display name
  is_multimodal: boolean;
  description: string;
}

export interface LLMProvider {
  id: string;
  name: string;
}

export interface ModelsResponse {
  models: LLMModel[];
  default_model_id: string;
  providers: LLMProvider[];
}

// ============= Homework Types =============

export type HomeworkStatus = 'unresolved' | 'resolved' | 'mastered';

export const HOMEWORK_STATUS_LABELS: Record<HomeworkStatus, string> = {
  unresolved: '未解决',
  resolved: '已解决',
  mastered: '已掌握',
};

export interface HomeworkEntry {
  id: number;
  child_id: number;
  problem_content: string;
  problem_image_url?: string;
  subject?: string;
  knowledge_point_ids?: number[];
  child_attempt?: string;
  child_attempt_image_url?: string;
  stuck_points?: string;
  analysis?: string;
  correct_solution?: string;
  status: HomeworkStatus;
  created_at: string;
  resolved_at?: string;
}

export interface HomeworkCreate {
  child_id: number;
  problem_image_url?: string; // optional for text-only entries (e.g. from tutor export)
  problem_content?: string;
  subject?: string;
  knowledge_point_ids?: number[];
  child_attempt?: string;
  child_attempt_image_url?: string;
  model_id?: string;
}

export interface HintResponse {
  hint_number: number;
  hint: string;
  has_more: boolean;
}

// ============= Error Book Types =============

export interface ErrorBookStats {
  total: number;
  unresolved: number;
  resolved: number;
  mastered: number;
  by_subject: Record<string, { total: number; unresolved: number }>;
  resolution_rate: number;
}

export interface ErrorBookItem extends HomeworkEntry {
  knowledge_point_titles: string[];
}

export interface KnowledgeSummaryItem {
  knowledge_point_id: number;
  title: string;
  error_count: number;
  subject: string;
}

// ============= Practice Types =============

export interface PracticeItem {
  id: number;
  error_book_id: number;
  knowledge_point_ids?: number[];
  problem_content: string;
  answer?: string;
  difficulty: number;
  child_answer?: string;
  is_correct?: boolean;
  attempted_at?: string;
}

export interface GenerateRequest {
  error_book_id: number;
  count?: number;
  difficulty?: number;
  model_id?: string;
}

export interface GradeResult {
  practice_id: number;
  is_correct: boolean;
  score: number;
  feedback: string;
  correct_steps: string;
}

export interface PracticeStats {
  total_generated: number;
  total_attempted: number;
  total_correct: number;
  accuracy_rate: number;
  by_error_book: Array<{
    error_book_id: number;
    problem_summary: string;
    generated: number;
    attempted: number;
    correct: number;
  }>;
}

// ============= Report Types =============

export interface ActivitySummary {
  learning_records_count: number;
  tutor_sessions_count: number;
  tutor_messages_count: number;
  homework_count: number;
  practice_attempted: number;
  practice_correct: number;
}

export interface SubjectMastery {
  subject: string;
  subject_name: string;
  count: number;
  avg_mastery: number;
  mastered: number;
  struggling: number;
}

export interface MasterySnapshot {
  total_knowledge_points: number;
  avg_mastery: number;
  mastered_count: number;
  struggling_count: number;
  by_subject: SubjectMastery[];
}

export interface WeakPoint {
  knowledge_point_id: number;
  title: string;
  subject: string;
  error_count: number;
}

export interface ErrorAnalysis {
  new_errors: number;
  resolved_in_period: number;
  current_unresolved: number;
  weak_knowledge_points: WeakPoint[];
}

export interface DailyActivity {
  date: string;
  learning_records: number;
  homework: number;
  practice: number;
  tutor_messages: number;
}

export interface LearningReport {
  child_id: number;
  child_name: string;
  grade: number;
  period: string;
  period_start: string;
  period_end: string;
  activity: ActivitySummary;
  mastery: MasterySnapshot;
  errors: ErrorAnalysis;
  daily_trend: DailyActivity[];
  ai_assessment?: string;
}

export interface MasteryTrendPoint {
  week_start: string;
  avg_mastery: number;
  points_count: number;
}

export interface SubjectDetail {
  subject: string;
  subject_name: string;
  mastery_points: Array<{
    title: string;
    mastery_level: number;
    difficulty: number;
  }>;
  error_count: number;
  practice_count: number;
  practice_accuracy: number;
}

// ============= Study Note Types =============

export interface StudyNote {
  id: number;
  child_id: number;
  knowledge_point_id?: number;
  error_book_id?: number;
  title: string;
  content: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  knowledge_point_title?: string;
}

export interface StudyNoteCreate {
  child_id: number;
  title: string;
  content: string;
  knowledge_point_id?: number;
  error_book_id?: number;
  tags?: string[];
}

export interface StudyNoteUpdate {
  title?: string;
  content?: string;
  tags?: string[];
}

// ============= Knowledge Recognition Types =============

export interface RecognizedPoint {
  title: string;
  matched_point_id?: number;
  confidence: number;
  is_new: boolean;
}

export interface RecognizeImageResponse {
  recognized: RecognizedPoint[];
  raw_text?: string;
}

export interface KnowledgeRelationCreate {
  from_point_id: number;
  to_point_id: number;
  relation_type: 'prerequisite' | 'extension' | 'parallel';
  weight?: number;
  description?: string;
  linked_error_book_ids?: number[];
  external_links?: Array<{ url: string; title: string }>;
}

export interface KnowledgeRelationUpdate {
  relation_type?: 'prerequisite' | 'extension' | 'parallel';
  weight?: number;
  description?: string;
  linked_error_book_ids?: number[];
  external_links?: Array<{ url: string; title: string }>;
}

export interface TutorSummary {
  problem_content: string;
  stuck_points: string;
  subject?: string;
  suggested_knowledge_points: string[];
  image_urls: string[];
}

export interface KnowledgeQuickCreate {
  title: string;
  subject?: string;
  grade?: number;
  chapter?: string;
}
