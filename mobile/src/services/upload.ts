import api from './api'
import type { BBox, CropImageResponse } from '../types'

export const uploadService = {
  async uploadImage(uri: string, fileName: string): Promise<{ url: string; filename: string }> {
    const formData = new FormData()
    formData.append('file', {
      uri,
      name: fileName || 'photo.jpg',
      type: 'image/jpeg',
    } as any)

    const { data } = await api.post('/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    })
    return data
  },

  async cropImage(imageUrl: string, bbox: BBox): Promise<CropImageResponse> {
    const { data } = await api.post('/upload/crop-image', {
      image_url: imageUrl,
      bbox,
    })
    return data
  },
}
