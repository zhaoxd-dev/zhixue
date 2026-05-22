// =========== Auth ===========
export interface User {
  id: number
  username: string
  email: string | null
  role: string
  is_active: boolean
  created_at: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

// =========== Child ===========
export interface Child {
  id: number
  user_id: number
  name: string
  grade: number
  subjects: string[] | null
  avatar_url: string | null
  created_at: string
  updated_at: string
}

// =========== Knowledge ===========
export interface KnowledgePoint {
  id: number
  subject: string
  grade: number
  chapter: string | null
  title: string
  content: string | null
  difficulty: number
  source: string
  tags: string[] | null
  formulas?: string[]  // Unicode math formulas
  parent_id: number | null
  created_at: string
}

export interface KnowledgeRelation {
  id: number
  from_point_id: number
  to_point_id: number
  relation_type: 'prerequisite' | 'extension' | 'parallel'
  weight: number
  description: string | null
}

export interface GraphNode {
  id: string
  label: string
  subject: string
  grade: number
  difficulty: number
  mastery_level: number
  chapter: string | null
  parent_id: number | null
  children_count: number
  error_count: number
  content: string | null
  formulas?: string[]  // Unicode math formulas
}

export interface ErrorBookBrief {
  id: number
  problem_content: string | null
  subject: string | null
  status: string
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  relation_type: string
  weight: number
  description: string | null
  linked_error_book_ids: number[] | null
  external_links: { url: string; title: string }[] | null
}

export interface RecognizedPoint {
  title: string
  matched_point_id: number | null
  confidence: number
  is_new: boolean
  children?: RecognizedPoint[]  // Hierarchical structure
  formulas?: string[]  // Unicode math formulas
}

export interface RecognizeImageResponse {
  recognized: RecognizedPoint[]
  raw_text: string | null
}

export interface KnowledgeGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

// =========== Chat / Tutor ===========
export interface ChatSession {
  id: number
  child_id: number
  title: string | null
  created_at: string
  updated_at: string
  message_count: number
}

export interface ChatMessage {
  id: number
  session_id: number
  role: 'user' | 'assistant'
  content: string
  media_urls: string[] | null
  created_at: string
  isStreaming?: boolean
}

export interface StreamChunk {
  content?: string
  done?: boolean
  message_id?: number
}

// =========== Homework ===========
export interface HomeworkEntry {
  id: number
  child_id: number
  problem_content: string | null
  problem_image_url: string | null
  subject: string | null
  knowledge_point_ids: number[] | null
  child_attempt: string | null
  child_attempt_image_url: string | null
  stuck_points: string | null
  analysis: string | null
  correct_solution: string | null
  status: 'unresolved' | 'resolved' | 'mastered'
  entry_type: string | null
  created_at: string
  resolved_at: string | null
}

export interface HintResponse {
  hint_number: number
  hint: string
  has_more: boolean
}

// =========== Error Book ===========
export interface ErrorBookStats {
  total: number
  unresolved: number
  resolved: number
  mastered: number
  by_subject: Record<string, { total: number; unresolved: number }>
  resolution_rate: number
}

export interface ErrorBookItem {
  id: number
  child_id: number
  problem_content: string | null
  problem_image_url: string | null
  subject: string | null
  knowledge_point_ids: number[] | null
  child_attempt: string | null
  child_attempt_image_url: string | null
  stuck_points: string | null
  analysis: string | null
  correct_solution: string | null
  status: 'unresolved' | 'resolved' | 'mastered'
  entry_type: string | null
  created_at: string
  resolved_at: string | null
  knowledge_point_titles: string[]
}

// =========== Helpers ===========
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
}

export const GRADE_LABELS: Record<number, string> = {
  1: '一年级', 2: '二年级', 3: '三年级', 4: '四年级', 5: '五年级', 6: '六年级',
  7: '初一', 8: '初二', 9: '初三', 10: '高一', 11: '高二', 12: '高三',
}

export const STATUS_LABELS: Record<string, string> = {
  unresolved: '未解决',
  resolved: '已解决',
  mastered: '已掌握',
}

// =========== Problem Region Detection ===========

export interface BBox {
  x: number
  y: number
  width: number
  height: number
}

export interface CropImageResponse {
  url: string
  original_url: string
}