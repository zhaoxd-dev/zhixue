import type { StreamChunk } from '../types'
import { storage } from './storage'
import { API_BASE_URL } from '../services/api'

/**
 * SSE streaming client for React Native.
 * Uses react-native-sse (EventSource) for reliable SSE on Android/iOS.
 */
export async function streamChat(
  data: {
    session_id: number
    content: string
    media_urls?: string[]
    model_id?: string
  },
  onChunk: (chunk: StreamChunk) => void,
  onError?: (err: Error) => void,
): Promise<void> {
  const token = await storage.getToken()

  const EventSource = require('react-native-sse').default

  const es = new EventSource(`${API_BASE_URL}/tutor/chat/stream`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    method: 'POST',
    body: JSON.stringify(data),
  })

  es.addEventListener('message', (event: any) => {
    if (!event.data) return
    try {
      const chunk: StreamChunk = JSON.parse(event.data)
      onChunk(chunk)
      if (chunk.done) {
        es.close()
      }
    } catch {
      // skip malformed chunks
    }
  })

  es.addEventListener('error', () => {
    onError?.(new Error('SSE connection error'))
    es.close()
  })
}
