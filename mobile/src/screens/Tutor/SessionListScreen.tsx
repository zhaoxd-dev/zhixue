import React, { useState, useCallback } from 'react'
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native'
import { Card, Text, IconButton, FAB } from 'react-native-paper'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { tutorService } from '../../services/tutor'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import type { ChatSession } from '../../types'
import dayjs from 'dayjs'

export default function SessionListScreen() {
  const navigation = useNavigation<any>()
  const activeChild = useChildStore((s) => s.activeChild)
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [refreshing, setRefreshing] = useState(false)

  const loadSessions = useCallback(async () => {
    if (!activeChild) return
    try {
      const data = await tutorService.listSessions(activeChild.id)
      setSessions(data)
    } catch {
      // handle error
    }
  }, [activeChild?.id])

  useFocusEffect(
    useCallback(() => {
      loadSessions()
    }, [loadSessions])
  )

  const handleRefresh = async () => {
    setRefreshing(true)
    await loadSessions()
    setRefreshing(false)
  }

  const handleNewChat = async () => {
    if (!activeChild) return
    try {
      const session = await tutorService.createSession({ child_id: activeChild.id })
      navigation.navigate('Chat', { sessionId: session.id })
    } catch {
      // handle error
    }
  }

  const handleDelete = async (sessionId: number) => {
    await tutorService.deleteSession(sessionId)
    loadSessions()
  }

  const renderItem = ({ item }: { item: ChatSession }) => (
    <Card
      style={styles.card}
      onPress={() => navigation.navigate('Chat', { sessionId: item.id })}
    >
      <Card.Content style={styles.cardContent}>
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" numberOfLines={1}>
            {item.title || '新对话'}
          </Text>
          <Text variant="bodySmall" style={styles.meta}>
            {dayjs(item.updated_at).format('MM-DD HH:mm')} · {item.message_count} 条消息
          </Text>
        </View>
        <IconButton
          icon="delete-outline"
          size={20}
          onPress={() => handleDelete(item.id)}
        />
      </Card.Content>
    </Card>
  )

  return (
    <View style={styles.container}>
      <FlatList
        data={sessions}
        renderItem={renderItem}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[colors.primary]} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>还没有对话，点击右下角开始提问</Text>
        }
      />
      <FAB
        icon="plus"
        style={styles.fab}
        onPress={handleNewChat}
        color="#fff"
        customSize={56}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg },
  card: { marginBottom: spacing.md, backgroundColor: colors.surface },
  cardContent: { flexDirection: 'row', alignItems: 'center' },
  meta: { color: colors.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: colors.textSecondary, marginTop: 60 },
  fab: { position: 'absolute', right: 16, bottom: 16, backgroundColor: colors.primary },
})