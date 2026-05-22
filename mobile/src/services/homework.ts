import api from './api'
import type { HomeworkEntry, HintResponse } from '../types'

export interface HomeworkCreate {
  child_id: number
  problem_image_url?: string
  problem_content?: string
  subject?: string
  model_id?: string
  add_to_errorbook?: boolean
}

export const homeworkService = {
  async create(data: HomeworkCreate): Promise<HomeworkEntry> {
    const { data: res } = await api.post('/homework/', data)
    return res
  },

  async list(params: {
    child_id: number
    status?: string
    subject?: string
    limit?: number
    offset?: number
  }): Promise<HomeworkEntry[]> {
    const { data } = await api.get('/homework/', { params })
    return data
  },

  async get(entryId: number): Promise<HomeworkEntry> {
    const { data } = await api.get(`/homework/${entryId}`)
    return data
  },

  async remove(entryId: number): Promise<void> {
    await api.delete(`/homework/${entryId}`)
  },

  async batchDelete(entryIds: number[]): Promise<{ deleted: number }> {
    const { data } = await api.post('/homework/batch-delete', { entry_ids: entryIds })
    return data
  },

  async batchAddToErrorBook(entryIds: number[]): Promise<{ updated: number }> {
    const { data } = await api.post('/homework/batch-add-to-errorbook', { entry_ids: entryIds })
    return data
  },

  async analyze(entryId: number, modelId?: string): Promise<HomeworkEntry> {
    const { data } = await api.post(`/homework/${entryId}/analyze`, { model_id: modelId })
    return data
  },

  async getHint(entryId: number, modelId?: string): Promise<HintResponse> {
    const { data } = await api.post(`/homework/${entryId}/hint`, { model_id: modelId })
    return data
  },

  async submitAttempt(entryId: number, data: {
    child_attempt?: string
    child_attempt_image_url?: string
    model_id?: string
  }): Promise<HomeworkEntry> {
    const { data: res } = await api.post(`/homework/${entryId}/attempt`, data)
    return res
  },

  async updateStatus(entryId: number, status: string): Promise<HomeworkEntry> {
    const { data } = await api.put(`/homework/${entryId}/status`, { status })
    return data
  },
}