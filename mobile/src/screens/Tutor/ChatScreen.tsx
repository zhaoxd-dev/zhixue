import React, { useState, useEffect, useRef, useCallback } from 'react'
import { View, ScrollView, StyleSheet, Platform, Image, Alert, SafeAreaView } from 'react-native'
import { TextInput, IconButton, Text, ActivityIndicator } from 'react-native-paper'
import { useRoute, useNavigation } from '@react-navigation/native'
import { launchImageLibrary, launchCamera } from 'react-native-image-picker'
import { tutorService } from '../../services/tutor'
import { uploadService } from '../../services/upload'
import { streamChat } from '../../utils/sseClient'
import { fullUrl } from '../../services/api'
import { colors, spacing, borderRadius } from '../../theme'
import { MathText } from '../../components'
import type { ChatMessage } from '../../types'

export default function ChatScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const sessionId: number = route.params?.sessionId
  const scrollRef = useRef<ScrollView>(null)

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)

  // Streaming text — separate from messages
  const [streamingText, setStreamingText] = useState('')
  const streamAccumRef = useRef('')
  const streamDoneRef = useRef(false)
  const streamFlushRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    loadMessages()
  }, [sessionId])

  const handleExportToErrorBook = useCallback(async () => {
    if (messages.length === 0) {
      Alert.alert('提示', '当前会话没有消息，无法导出')
      return
    }
    Alert.alert(
      '导入错题本',
      '将本次辅导内容精简总结后导入错题本？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '导入',
          onPress: async () => {
            setExporting(true)
            try {
              const result = await tutorService.exportToErrorBook(sessionId)
              Alert.alert('导入成功', `已创建错题记录: #${result.entry_id}`)
            } catch (err: any) {
              Alert.alert('导入失败', err.response?.data?.detail || err.message || '请稍后重试')
            } finally {
              setExporting(false)
            }
          },
        },
      ]
    )
  }, [sessionId, messages.length])

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <IconButton
          icon="book-plus"
          size={22}
          onPress={handleExportToErrorBook}
          iconColor={colors.primary}
          disabled={exporting}
        />
      ),
    })
  }, [navigation, exporting, handleExportToErrorBook])

  const loadMessages = async () => {
    try {
      const result = await tutorService.getSession(sessionId)
      const msgs = result.messages || []
      setMessages(msgs)
    } catch {
      // handle error
    } finally {
      setLoading(false)
    }
  }

  const flushStreamingText = useCallback(() => {
    setStreamingText(streamAccumRef.current)
    streamFlushRef.current = null
    if (!streamDoneRef.current) {
      streamFlushRef.current = setTimeout(flushStreamingText, 300)
    }
  }, [])

  const handleSend = async () => {
    const content = input.trim()
    if (!content && imageUrls.length === 0) return
    if (isStreaming) return

    const currentImageUrls = [...imageUrls]
    const userMsg: ChatMessage = {
      id: Date.now(),
      session_id: sessionId,
      role: 'user',
      content,
      media_urls: currentImageUrls.length > 0 ? currentImageUrls : null,
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setImageUrls([])
    setIsStreaming(true)

    streamAccumRef.current = ''
    streamDoneRef.current = false
    setStreamingText('')
    streamFlushRef.current = setTimeout(flushStreamingText, 300)

    await streamChat(
      { session_id: sessionId, content, media_urls: currentImageUrls },
      (chunk) => {
        if (chunk.content) {
          streamAccumRef.current += chunk.content
        }
        if (chunk.done) {
          streamDoneRef.current = true
          if (streamFlushRef.current) {
            clearTimeout(streamFlushRef.current)
            streamFlushRef.current = null
          }

          const finalContent = streamAccumRef.current
          const assistantMsg: ChatMessage = {
            id: chunk.message_id || Date.now() + 1,
            session_id: sessionId,
            role: 'assistant',
            content: finalContent,
            media_urls: null,
            created_at: new Date().toISOString(),
          }

          // Clear streaming first
          setStreamingText('')
          setIsStreaming(false)

          // Then add assistant message
          setMessages((prev) => [...prev, assistantMsg])

          // Reload from server after delay to sync IDs
          setTimeout(() => loadMessages(), 1000)
        }
      },
      () => {
        streamDoneRef.current = true
        if (streamFlushRef.current) {
          clearTimeout(streamFlushRef.current)
          streamFlushRef.current = null
        }
        const partialContent = streamAccumRef.current
        const assistantMsg: ChatMessage = {
          id: Date.now() + 1,
          session_id: sessionId,
          role: 'assistant',
          content: partialContent,
          media_urls: null,
          created_at: new Date().toISOString(),
        }
        setStreamingText('')
        setIsStreaming(false)
        setMessages((prev) => [...prev, assistantMsg])
        setTimeout(() => loadMessages(), 1000)
      }
    )
  }

  const handlePickImage = () => {
    launchImageLibrary({ mediaType: 'photo', quality: 0.8 }, async (res: any) => {
      if (res.assets?.[0]?.uri) {
        const asset = res.assets[0]
        const uploaded = await uploadService.uploadImage(asset.uri, asset.fileName || 'photo.jpg')
        setImageUrls((prev) => [...prev, uploaded.url])
      }
    })
  }

  const handleCamera = async () => {
    try {
      const { PermissionsAndroid } = require('react-native')
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: '相机权限',
          message: '知学需要使用相机拍照来发送图片',
          buttonNeutral: '稍后再问',
          buttonNegative: '拒绝',
          buttonPositive: '允许',
        }
      )
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        Alert.alert('提示', '需要相机权限才能拍照')
        return
      }
    } catch {
      // permission request failed, try anyway
    }
    launchCamera({ mediaType: 'photo', quality: 0.8 }, async (res: any) => {
      if (res.assets?.[0]?.uri) {
        const asset = res.assets[0]
        const uploaded = await uploadService.uploadImage(asset.uri, asset.fileName || 'photo.jpg')
        setImageUrls((prev) => [...prev, uploaded.url])
      }
    })
  }

  if (loading) {
    return <ActivityIndicator size="large" style={{ flex: 1 }} color={colors.primary} />
  }

  // Build message elements
  const messageElements = messages.map((item, index) => {
    const isUser = item.role === 'user'
    const contentStr = typeof item.content === 'string' ? item.content : String(item.content ?? '')
    const hasLatex = /\$[^$]+\$/.test(contentStr) && !isUser
    return (
      <View
        key={`msg-${item.id}-${index}`}
        style={[styles.msgRow, isUser && styles.msgRowUser]}
      >
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAI]}>
          {item.media_urls && item.media_urls.length > 0 && item.media_urls.map((url, i) => (
            <Image key={i} source={{ uri: fullUrl(url) }} style={styles.msgImage} resizeMode="cover" />
          ))}
          {hasLatex ? (
            <MathText
              text={contentStr}
              fontSize={15}
              lineH={22}
              color={colors.textPrimary}
              backgroundColor={colors.aiBubble}
            />
          ) : (
            <Text style={[styles.msgText, isUser && { color: '#fff' }]}>
              {contentStr}
            </Text>
          )}
        </View>
      </View>
    )
  })

  return (
    <SafeAreaView style={styles.container}>
      {/* Message area */}
      <ScrollView
        ref={scrollRef}
        style={styles.messageList}
        contentContainerStyle={styles.messageListContent}
      >
        {messageElements}

        {/* Streaming assistant message */}
        {isStreaming && streamingText.length > 0 && (
          <View key="streaming" style={styles.msgRow}>
            <View style={[styles.bubble, styles.bubbleAI]}>
              <Text style={styles.msgText}>{streamingText}</Text>
              {!streamDoneRef.current && <ActivityIndicator size="small" style={{ marginTop: 4 }} />}
            </View>
          </View>
        )}

        {/* Thinking indicator */}
        {isStreaming && streamingText.length === 0 && (
          <View key="thinking" style={styles.msgRow}>
            <View style={[styles.bubble, styles.bubbleAI]}>
              <ActivityIndicator size="small" />
              <Text style={[styles.msgText, { marginLeft: 8 }]}>思考中...</Text>
            </View>
          </View>
        )}

        {/* Bottom spacer for scroll */}
        <View style={{ height: 20 }} />
      </ScrollView>

      {imageUrls.length > 0 && (
        <View style={styles.imagePreview}>
          {imageUrls.map((url, i) => (
            <Image key={i} source={{ uri: fullUrl(url) }} style={styles.previewThumb} />
          ))}
        </View>
      )}

      {/* Input bar */}
      <View style={styles.inputBar}>
        <IconButton icon="camera" size={24} onPress={handleCamera} />
        <IconButton icon="image" size={24} onPress={handlePickImage} />
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="输入问题..."
          mode="outlined"
          style={styles.textInput}
          dense
          multiline
          onSubmitEditing={handleSend}
        />
        <IconButton
          icon="send"
          size={24}
          iconColor={colors.primary}
          onPress={handleSend}
          disabled={isStreaming}
        />
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  messageList: { flex: 1 },
  messageListContent: { padding: spacing.lg },
  msgRow: { marginBottom: spacing.md, flexDirection: 'row' },
  msgRowUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '80%', padding: spacing.md, borderRadius: borderRadius.lg },
  bubbleUser: { backgroundColor: colors.userBubble },
  bubbleAI: { backgroundColor: colors.aiBubble },
  msgText: { fontSize: 15, lineHeight: 22, color: colors.textPrimary },
  msgImage: { width: 180, height: 120, borderRadius: borderRadius.md, marginBottom: spacing.sm },
  imagePreview: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  previewThumb: { width: 50, height: 50, borderRadius: borderRadius.sm, marginRight: spacing.sm },
  inputBar: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  textInput: { flex: 1, maxHeight: 100 },
})
