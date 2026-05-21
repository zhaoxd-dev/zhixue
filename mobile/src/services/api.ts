import axios from 'axios'
import { storage } from '../utils/storage'

// TODO: Change to production URL for release builds
export const API_BASE_URL = __DEV__
  ? 'http://192.168.1.11:8000/api' // Android emulator → host machine
  : 'https://your-server.com/api'

export const SERVER_URL = __DEV__
  ? 'http://192.168.1.11:8000'
  : 'https://your-server.com'

/** Convert a relative path like /uploads/images/xxx.jpg to a full URL */
export function fullUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined
  if (path.startsWith('http')) return path
  return `${SERVER_URL}${path}`
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000, // AI analysis/hint can take 60+ seconds
})

api.interceptors.request.use(async (config) => {
  const token = await storage.getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      await storage.clear()
      // Navigation to login is handled by auth store listener
    }
    return Promise.reject(error)
  }
)

export default api