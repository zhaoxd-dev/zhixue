import api from './api'
import type { KnowledgePoint, KnowledgeGraph, KnowledgeRelation, RecognizeImageResponse, ErrorBookBrief } from '../types'

export const knowledgeService = {
  async getGraph(childId: number, params: {
    subject?: string
    grade?: number
    max_grade?: number
  }): Promise<KnowledgeGraph> {
    const { data } = await api.get(`/knowledge/graph/${childId}`, { params })
    return data
  },

  async listPoints(params?: {
    subject?: string
    grade?: number
    parent_id?: number
    limit?: number
  }): Promise<KnowledgePoint[]> {
    const { data } = await api.get('/knowledge/points', { params })
    return data
  },

  async getPoint(pointId: number): Promise<KnowledgePoint & { children_points: KnowledgePoint[] }> {
    const { data } = await api.get(`/knowledge/points/${pointId}`)
    return data
  },

  async createPoint(data: {
    subject: string
    grade: number
    title: string
    chapter?: string
    content?: string
    difficulty?: number
    parent_id?: number
    tags?: string[]
    formulas?: string[]
  }): Promise<KnowledgePoint> {
    const { data: res } = await api.post('/knowledge/points', data)
    return res
  },

  async updatePoint(pointId: number, data: {
    title?: string
    chapter?: string
    content?: string
    difficulty?: number
    parent_id?: number
    tags?: string[]
    subject?: string
    grade?: number
    formulas?: string[]
  }): Promise<KnowledgePoint> {
    const { data: res } = await api.put(`/knowledge/points/${pointId}`, data)
    return res
  },

  async deletePoint(pointId: number): Promise<void> {
    await api.delete(`/knowledge/points/${pointId}`)
  },

  async mergePoints(sourceId: number, targetId: number): Promise<void> {
    await api.post('/knowledge/points/merge', { source_id: sourceId, target_id: targetId })
  },

  async createRelation(data: {
    from_point_id: number
    to_point_id: number
    relation_type: string
    weight?: number
    description?: string
    linked_error_book_ids?: number[]
  }): Promise<KnowledgeRelation> {
    const { data: res } = await api.post('/knowledge/relations', data)
    return res
  },

  async deleteRelation(relationId: number): Promise<void> {
    await api.delete(`/knowledge/relations/${relationId}`)
  },

  async recognizeImage(imageUrl: string, subject?: string, modelId?: string): Promise<RecognizeImageResponse> {
    const { data } = await api.post('/knowledge/recognize-image', {
      image_url: imageUrl,
      subject,
      model_id: modelId,
    })
    return data
  },

  async exportXmind(childId: number, subject?: string, grade?: number): Promise<ArrayBuffer> {
    const { data } = await api.get(`/knowledge/export/xmind/${childId}`, {
      params: { subject, grade },
      responseType: 'arraybuffer',
      timeout: 120000,
    })
    return data
  },

  async exportPdf(childId: number, subject?: string, grade?: number): Promise<ArrayBuffer> {
    const { data } = await api.get(`/knowledge/export/pdf/${childId}`, {
      params: { subject, grade },
      responseType: 'arraybuffer',
      timeout: 120000,
    })
    return data
  },

  async getPointErrors(pointId: number, childId: number): Promise<ErrorBookBrief[]> {
    const { data } = await api.get(`/knowledge/points/${pointId}/errors`, {
      params: { child_id: childId },
    })
    return data
  },

  // 图片识别创建子节点
  async recognizeChildrenFromImage(parentId: number, imageUri: string, modelId?: string): Promise<RecognizeImageResponse> {
    // 创建FormData
    const formData = new FormData()

    // 处理图片URI
    if (imageUri.startsWith('file://')) {
      // React Native 文件路径
      const fileName = imageUri.split('/').pop() || 'image.jpg'
      const fileType = fileName.endsWith('.png') ? 'image/png' : 'image/jpeg'

      formData.append('image', {
        uri: imageUri,
        name: fileName,
        type: fileType,
      } as any)
    } else if (imageUri.startsWith('data:')) {
      // base64 数据URI
      const base64Data = imageUri.split(',')[1]
      const mimeType = imageUri.match(/data:([^;]+);/)?.[1] || 'image/jpeg'
      const fileName = `image.${mimeType.split('/')[1] || 'jpg'}`

      formData.append('image', {
        uri: imageUri,
        name: fileName,
        type: mimeType,
      } as any)
    }

    if (modelId) {
      formData.append('model_id', modelId)
    }

    const { data } = await api.post(`/knowledge/points/${parentId}/recognize-children`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    })
    return data
  },

  // 批量创建子节点（支持层级结构）
  async batchCreateChildren(
    parentId: number,
    children: { title: string; formulas?: string[]; children?: { title: string; formulas?: string[]; children?: any[] }[] }[]
  ): Promise<KnowledgePoint[]> {
    const { data } = await api.post(`/knowledge/points/${parentId}/batch-create-children`, {
      children,
    })
    return data
  },
}
