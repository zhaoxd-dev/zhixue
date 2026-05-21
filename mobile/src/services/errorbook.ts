import api from './api'
import type { ErrorBookStats, ErrorBookItem, RecognizeImageResponse } from '../types'

export const errorBookService = {
  async getStats(childId: number): Promise<ErrorBookStats> {
    const { data } = await api.get('/errorbook/stats', { params: { child_id: childId } })
    return data
  },

  async list(params: {
    child_id: number
    status?: string
    subject?: string
    limit?: number
    offset?: number
  }): Promise<ErrorBookItem[]> {
    const { data } = await api.get('/errorbook/', { params })
    return data
  },

  async batchUpdateStatus(entryIds: number[], status: string): Promise<{ updated: number }> {
    const { data } = await api.post('/errorbook/batch-status', { entry_ids: entryIds, status })
    return data
  },

  async exportPdf(params: {
    child_id: number
    entry_ids?: number[]
    subject?: string
    status?: string
    include_analysis?: boolean
  }): Promise<ArrayBuffer> {
    const { data } = await api.post('/errorbook/export/pdf', params, {
      responseType: 'arraybuffer',
      timeout: 120000,
    })
    return data
  },

  async get(entryId: number): Promise<ErrorBookItem> {
    const { data } = await api.get(`/errorbook/${entryId}`)
    return data
  },

  async create(data: {
    child_id: number
    problem_content?: string
    problem_image_url?: string
    subject?: string
    knowledge_point_ids?: number[]
  }): Promise<ErrorBookItem> {
    const { data: res } = await api.post('/errorbook/', data)
    return res
  },

  async update(entryId: number, data: {
    problem_content?: string
    subject?: string
    knowledge_point_ids?: number[]
    stuck_points?: string
  }): Promise<ErrorBookItem> {
    const { data: res } = await api.put(`/errorbook/${entryId}`, data)
    return res
  },

  async getKnowledgeSummary(childId: number): Promise<Array<{
      knowledge_point_id: number
      title: string
      error_count: number
      subject: string | null
    }>> {
    const { data } = await api.get('/errorbook/knowledge-summary', { params: { child_id: childId } })
    return data
  },

  async analyzeKnowledge(params: {
    child_id: number
    problem_content?: string
    problem_image_url?: string
    subject?: string
  }): Promise<RecognizeImageResponse> {
    const { data } = await api.post('/errorbook/analyze-knowledge', params, {
      timeout: 60000,
    })
    return data
  },

  async remove(entryId: number): Promise<void> {
    await api.delete(`/errorbook/${entryId}`)
  },

  async batchDelete(entryIds: number[]): Promise<{ deleted: number }> {
    const { data } = await api.post('/errorbook/batch-delete', { entry_ids: entryIds })
    return data
  },
}