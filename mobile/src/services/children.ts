import api from './api'
import type { Child } from '../types'

export interface ChildCreate {
  name: string
  grade: number
  subjects?: string[]
}

export interface ChildUpdate {
  name?: string
  grade?: number
  subjects?: string[]
  avatar_url?: string
}

export const childrenService = {
  async list(): Promise<Child[]> {
    const { data } = await api.get('/children/')
    return data
  },

  async get(childId: number): Promise<Child> {
    const { data } = await api.get(`/children/${childId}`)
    return data
  },

  async create(childData: ChildCreate): Promise<Child> {
    const { data } = await api.post('/children/', childData)
    return data
  },

  async update(childId: number, childData: ChildUpdate): Promise<Child> {
    const { data } = await api.put(`/children/${childId}`, childData)
    return data
  },

  async remove(childId: number): Promise<void> {
    await api.delete(`/children/${childId}`)
  },
}
