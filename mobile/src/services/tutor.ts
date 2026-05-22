import api from './api'
import type { ChatSession, ChatMessage } from '../types'

export interface SessionCreateRequest {
  child_id: number
  title?: string
  subject?: string
}

export interface ChatRequest {
  session_id: number
  content: string
  media_urls?: string[]
  model_id?: string
}

export const tutorService = {
  async createSession(data: SessionCreateRequest): Promise<ChatSession> {
    const { data: res } = await api.post('/tutor/sessions', data)
    return res
  },

  async listSessions(childId: number, limit = 20): Promise<ChatSession[]> {
    const { data } = await api.get('/tutor/sessions', { params: { child_id: childId, limit } })
    return data
  },

  async getSession(sessionId: number): Promise<{ session: ChatSession; messages: ChatMessage[] }> {
    const { data } = await api.get(`/tutor/sessions/${sessionId}`)
    return data
  },

  async deleteSession(sessionId: number): Promise<void> {
    await api.delete(`/tutor/sessions/${sessionId}`)
  },

  async chat(data: ChatRequest): Promise<ChatMessage> {
    const { data: res } = await api.post('/tutor/chat', data)
    return res
  },

  async exportToErrorBook(sessionId: number): Promise<{ entry_id: number; problem_content: string; subject: string | null }> {
    const { data } = await api.post(`/tutor/sessions/${sessionId}/export-to-errorbook`)
    return data
  },

  // Streaming is handled by sseClient.ts utility
}