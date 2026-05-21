import EncryptedStorage from 'react-native-encrypted-storage'

const TOKEN_KEY = 'zhixue_token'
const USER_KEY = 'zhixue_user'

export const storage = {
  async getToken(): Promise<string | null> {
    try {
      return await EncryptedStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },

  async setToken(token: string): Promise<void> {
    await EncryptedStorage.setItem(TOKEN_KEY, token)
  },

  async removeToken(): Promise<void> {
    try {
      await EncryptedStorage.removeItem(TOKEN_KEY)
    } catch {
      // ignore
    }
  },

  async getUser(): Promise<string | null> {
    try {
      return await EncryptedStorage.getItem(USER_KEY)
    } catch {
      return null
    }
  },

  async setUser(user: object): Promise<void> {
    await EncryptedStorage.setItem(USER_KEY, JSON.stringify(user))
  },

  async removeUser(): Promise<void> {
    try {
      await EncryptedStorage.removeItem(USER_KEY)
    } catch {
      // ignore
    }
  },

  async clear(): Promise<void> {
    await EncryptedStorage.clear()
  },
}