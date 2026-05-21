import api from './api'
import type { User, UserDetail, SystemStats, TokenResponse, SystemSettings } from '../types'

export const authService = {
  async login(username: string, password: string): Promise<TokenResponse> {
    const formData = new URLSearchParams()
    formData.append('username', username)
    formData.append('password', password)
    const { data } = await api.post('/auth/login', formData, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    return data
  },
  
  async getMe() {
    const { data } = await api.get('/auth/me')
    return data
  },
}

export const adminService = {
  async listUsers(params: {
    search?: string
    role?: string
    is_active?: boolean
    limit?: number
    offset?: number
  }): Promise<User[]> {
    const { data } = await api.get('/admin/users', { params })
    return data
  },

  async getUserDetail(userId: number): Promise<UserDetail> {
    const { data } = await api.get(`/admin/users/${userId}`)
    return data
  },

  async updateRole(userId: number, role: string): Promise<void> {
    await api.put(`/admin/users/${userId}/role`, { role })
  },

  async updateActive(userId: number, is_active: boolean): Promise<void> {
    await api.put(`/admin/users/${userId}/active`, { is_active })
  },
  
  async deleteUser(userId: number): Promise<void> {
    await api.delete(`/admin/users/${userId}`)
  },

  async getStats(): Promise<SystemStats> {
    const { data } = await api.get('/admin/stats')
    return data
  },
  
  async getSettings(): Promise<SystemSettings> {
    const { data } = await api.get('/admin/settings')
    return data
  },
  
  async updateSettings(settings: { registration_enabled: boolean }): Promise<SystemSettings> {
    const { data } = await api.put('/admin/settings', settings)
    return data
  },
}
