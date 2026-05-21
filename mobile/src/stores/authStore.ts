import { create } from 'zustand'
import { storage } from '../utils/storage'
import { authService } from '../services/auth'
import type { User } from '../types'

interface AuthState {
  user: User | null
  token: string | null
  isLoading: boolean
  isReady: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  initialize: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isLoading: false,
  isReady: false,

  login: async (username: string, password: string) => {
    set({ isLoading: true })
    try {
      const res = await authService.login(username, password)
      await storage.setToken(res.access_token)
      set({ token: res.access_token })

      const user = await authService.getMe()
      await storage.setUser(user)
      set({ user })
    } finally {
      set({ isLoading: false })
    }
  },

  logout: async () => {
    await storage.clear()
    set({ user: null, token: null })
  },

  initialize: async () => {
    const token = await storage.getToken()
    if (!token) {
      set({ isReady: true })
      return
    }

    try {
      set({ token })
      const user = await authService.getMe()
      set({ user, isReady: true })
    } catch {
      await storage.clear()
      set({ token: null, user: null, isReady: true })
    }
  },
}))