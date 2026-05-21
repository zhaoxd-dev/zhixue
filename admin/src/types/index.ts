export interface User {
  id: number
  username: string
  email: string | null
  role: 'admin' | 'parent' | 'readonly' | 'child'
  is_active: boolean
  created_at: string
  children_count: number
}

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

export interface UserDetail extends User {
  children: Child[]
  error_count: number
  session_count: number
  knowledge_point_count: number
}

export interface SystemStats {
  total_users: number
  active_users: number
  readonly_users: number
  admin_users: number
  total_children: number
  total_knowledge_points: number
  total_error_entries: number
  total_chat_sessions: number
  total_practice_problems: number
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

export interface SystemSettings {
  registration_enabled: boolean
  updated_at: string
}
