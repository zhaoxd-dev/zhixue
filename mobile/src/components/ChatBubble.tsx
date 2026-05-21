import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Text, ActivityIndicator } from 'react-native-paper'
import { colors, spacing, borderRadius } from '../theme'

interface ChatBubbleProps {
  role: 'user' | 'assistant'
  content: string
  isStreaming?: boolean
}

export default function ChatBubble({ role, content, isStreaming }: ChatBubbleProps) {
  const isUser = role === 'user'

  return (
    <View style={[styles.container, isUser ? styles.userContainer : styles.aiContainer]}>
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}>
        <Text style={[styles.text, isUser ? styles.userText : styles.aiText]}>
          {content}
        </Text>
        {isStreaming && (
          <ActivityIndicator size={12} color={colors.primary} style={styles.spinner} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { marginVertical: spacing.xs, paddingHorizontal: spacing.md },
  userContainer: { alignItems: 'flex-end' },
  aiContainer: { alignItems: 'flex-start' },
  bubble: { maxWidth: '80%', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: borderRadius.lg },
  userBubble: { backgroundColor: colors.userBubble, borderBottomRightRadius: borderRadius.sm },
  aiBubble: { backgroundColor: colors.aiBubble, borderBottomLeftRadius: borderRadius.sm },
  text: { fontSize: 14, lineHeight: 21 },
  userText: { color: '#fff' },
  aiText: { color: colors.textPrimary },
  spinner: { marginTop: spacing.xs, alignSelf: 'flex-start' },
})