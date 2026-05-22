import type { StreamChunk } from '../types'
import { storage } from './storage'
import { API_BASE_URL } from '../services/api'

/**
 * SSE streaming client for React Native.
 * Uses XMLHttpRequest with onprogress for incremental SSE parsing.
 * More reliable than react-native-sse's polling approach on Android.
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
  const hasMedia = !!(data.media_urls && data.media_urls.length > 0)

  return new Promise<void>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_BASE_URL}/tutor/chat/stream`, true)
    xhr.setRequestHeader('Content-Type', 'application/json')
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('Accept', 'text/event-stream')
    xhr.setRequestHeader('Cache-Control', 'no-cache')

    let processedIndex = 0
    let resolved = false
    let chunkCount = 0

    const finish = () => {
      if (!resolved) {
        resolved = true
        console.log(`[SSE] finished, total chunks=${chunkCount}`)
        resolve()
      }
    }

    const processNewData = () => {
      const responseText = xhr.responseText || ''
      if (responseText.length <= processedIndex) return

      // Find complete events: data lines followed by blank line (\n\n)
      const unprocessed = responseText.substring(processedIndex)

      // Split by double newline to get complete SSE events
      const parts = unprocessed.split('\n\n')

      // Last part may be incomplete, don't process it yet
      let completeParts: string[]
      if (unprocessed.endsWith('\n\n')) {
        completeParts = parts
        processedIndex = responseText.length
      } else {
        completeParts = parts.slice(0, -1)
        processedIndex = responseText.length - parts[parts.length - 1].length
      }

      for (const part of completeParts) {
        for (const line of part.split('\n')) {
          // Skip SSE comment lines (heartbeat)
          if (line.startsWith(': ')) continue
          if (!line.startsWith('data: ')) continue
          const dataStr = line.slice(6).trim()
          if (!dataStr) continue
          try {
            const chunk: StreamChunk = JSON.parse(dataStr)
            chunkCount++
            if (chunkCount <= 3) {
              console.log(`[SSE] chunk #${chunkCount}:`, JSON.stringify(chunk).substring(0, 100))
            }
            onChunk(chunk)
            if (chunk.done) {
              finish()
              xhr.abort()
              return
            }
          } catch (e) {
            console.warn('[SSE] parse error:', dataStr.substring(0, 80))
          }
        }
      }
    }

    xhr.onreadystatechange = () => {
      if (xhr.readyState === 2) {
        console.log(`[SSE] headers received, status=${xhr.status}`)
      }
      if (xhr.readyState === 3) {
        console.log(`[SSE] loading, responseLen=${(xhr.responseText || '').length}`)
        processNewData()
      }
      if (xhr.readyState === 4) {
        console.log(`[SSE] done, status=${xhr.status}, responseLen=${(xhr.responseText || '').length}`)
      }
    }

    // Process incremental data as it arrives
    xhr.onprogress = () => {
      processNewData()
    }

    xhr.onload = () => {
      // If already resolved (after abort), don't re-process
      if (resolved) { finish(); return }
      // Process any remaining data
      processedIndex = 0 // Reset to process everything
      const responseText = xhr.responseText || ''
      if (!responseText) { finish(); return }

      // Final pass: process all remaining data
      const parts = responseText.split('\n\n')
      for (const part of parts) {
        for (const line of part.split('\n')) {
          if (line.startsWith(': ')) continue
          if (!line.startsWith('data: ')) continue
          const dataStr = line.slice(6).trim()
          if (!dataStr) continue
          try {
            const chunk: StreamChunk = JSON.parse(dataStr)
            chunkCount++
            onChunk(chunk)
            if (chunk.done) {
              finish()
              return
            }
          } catch {
            // skip
          }
        }
      }
      finish()
    }

    xhr.onerror = () => {
      // Don't fire error if we already completed successfully (xhr.abort after done triggers onerror in RN)
      if (resolved) return
      console.log(`[SSE] error, status=${xhr.status}, response=${(xhr.responseText || '').substring(0, 200)}`)
      onError?.(new Error(`SSE connection error (status=${xhr.status})`))
      finish()
    }

    xhr.ontimeout = () => {
      console.log('[SSE] timeout')
      onError?.(new Error('SSE connection timeout'))
      finish()
    }

    xhr.timeout = 180000 // 3 minutes

    console.log(`[SSE] sending request, hasMedia=${hasMedia}`)
    xhr.send(JSON.stringify(data))
  })
}
