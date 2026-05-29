import { create } from 'zustand'
import { authService } from '../services/admin'

interface AuthState {
  token: string | null
  username: string | null
  role: string | null
  isLoading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  checkAuth: () => Promise<boolean>
}

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem('admin_token'),
  username: null,
  role: null,
  isLoading: false,

  login: async (username: string, password: string) => {
    set({ isLoading: true })
    try {
      const res = await authService.login(username, password)
      localStorage.setItem('admin_token', res.access_token)
      set({ token: res.access_token })

      // Verify admin role
      const me = await authService.getMe()
      if (me.role !== 'admin') {
        localStorage.removeItem('admin_token')
        set({ token: null, username: null, role: null })
        throw new Error('需要管理员权限')
      }
      set({ username: me.username, role: me.role })
    } finally {
      set({ isLoading: false })
    }
  },

  logout: () => {
    localStorage.removeItem('admin_token')
    set({ token: null, username: null, role: null })
  },

  checkAuth: async () => {
    const token = localStorage.getItem('admin_token')
    if (!token) return false
    try {
      const me = await authService.getMe()
      if (me.role !== 'admin') {
        localStorage.removeItem('admin_token')
        set({ token: null })
        return false
      }
      set({ token, username: me.username, role: me.role })
      return true
    } catch {
      localStorage.removeItem('admin_token')
      set({ token: null })
      return false
    }
  },
}))
