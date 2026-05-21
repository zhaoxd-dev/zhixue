import React, { useState, useEffect, useRef } from 'react'
import { View, FlatList, StyleSheet, KeyboardAvoidingView, Platform, Image } from 'react-native'
import { TextInput, IconButton, Text, ActivityIndicator } from 'react-native-paper'
import { useRoute } from '@react-navigation/native'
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
  const sessionId: number = route.params?.sessionId
  const flatListRef = useRef<FlatList>(null)

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadMessages()
  }, [sessionId])

  const loadMessages = async () => {
    try {
      const { messages: msgs } = await tutorService.getSession(sessionId)
      setMessages(msgs)
    } catch {
      // handle error
    } finally {
      setLoading(false)
    }
  }

  const handleSend = async () => {
    const content = input.trim()
    if (!content && imageUrls.length === 0) return
    if (isStreaming) return

    const userMsg: ChatMessage = {
      id: Date.now(),
      session_id: sessionId,
      role: 'user',
      content,
      media_urls: imageUrls.length > 0 ? [...imageUrls] : null,
      created_at: new Date().toISOString(),
    }

    const assistantMsg: ChatMessage = {
      id: Date.now() + 1,
      session_id: sessionId,
      role: 'assistant',
      content: '',
      media_urls: null,
      created_at: new Date().toISOString(),
      isStreaming: true,
    }

    setMessages((prev) => [...prev, userMsg, assistantMsg])
    setInput('')
    setImageUrls([])
    setIsStreaming(true)

    await streamChat(
      { session_id: sessionId, content, media_urls: imageUrls },
      (chunk) => {
        if (chunk.content) {
          setMessages((prev) => {
            const updated = [...prev]
            const last = updated[updated.length - 1]
            if (last.role === 'assistant') {
              updated[updated.length - 1] = { ...last, content: last.content + chunk.content }
            }
            return updated
          })
        }
        if (chunk.done) {
          setMessages((prev) => {
            const updated = [...prev]
            const last = updated[updated.length - 1]
            if (last.role === 'assistant') {
              updated[updated.length - 1] = {
                ...last,
                isStreaming: false,
                id: chunk.message_id || last.id,
              }
            }
            return updated
          })
          setIsStreaming(false)
        }
      },
      () => {
        setIsStreaming(false)
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsg.id))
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

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === 'user'
    return (
      <View style={[styles.msgRow, isUser && styles.msgRowUser]}>
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAI]}>
          {item.media_urls?.map((url, i) => (
            <Image key={i} source={{ uri: fullUrl(url) }} style={styles.msgImage} resizeMode="cover" />
          ))}
          {/\$[^$]+\$/.test(item.content) && !isUser ? (
            <MathText
              text={item.content}
              fontSize={15}
              lineH={22}
              color={colors.textPrimary}
              backgroundColor={colors.aiBubble}
            />
          ) : (
            <Text style={[styles.msgText, isUser && { color: '#fff' }]}>
              {item.content}
            </Text>
          )}
          {item.isStreaming && <ActivityIndicator size="small" style={{ marginTop: 4 }} />}
        </View>
      </View>
    )
  }

  if (loading) {
    return <ActivityIndicator size="large" style={{ flex: 1 }} color={colors.primary} />
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.messageList}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd()}
      />

      {imageUrls.length > 0 && (
        <View style={styles.imagePreview}>
          {imageUrls.map((url, i) => (
            <Image key={i} source={{ uri: fullUrl(url) }} style={styles.previewThumb} />
          ))}
        </View>
      )}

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
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  messageList: { padding: spacing.lg, paddingBottom: spacing.xl },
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