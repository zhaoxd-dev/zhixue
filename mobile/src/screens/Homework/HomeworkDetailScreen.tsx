import React, { useState, useEffect } from 'react'
import { View, ScrollView, StyleSheet, Image, Alert } from 'react-native'
import { Card, Text, Button, Divider } from 'react-native-paper'
import { useRoute } from '@react-navigation/native'
import { homeworkService } from '../../services/homework'
import { fullUrl } from '../../services/api'
import { colors, spacing, borderRadius } from '../../theme'
import { MathText } from '../../components'
import type { HomeworkEntry, HintResponse } from '../../types'
import { STATUS_LABELS } from '../../types'

export default function HomeworkDetailScreen() {
  const route = useRoute<any>()
  const entryId: number = route.params?.entryId

  const [entry, setEntry] = useState<HomeworkEntry | null>(null)
  const [hints, setHints] = useState<HintResponse[]>([])
  const [analyzing, setAnalyzing] = useState(false)
  const [gettingHint, setGettingHint] = useState(false)

  useEffect(() => {
    loadEntry()
  }, [entryId])

  const loadEntry = async () => {
    const data = await homeworkService.get(entryId)
    setEntry(data)
  }

  const handleAnalyze = async () => {
    setAnalyzing(true)
    try {
      const updated = await homeworkService.analyze(entryId)
      setEntry(updated)
    } catch (err: any) {
      Alert.alert('分析失败', err.response?.data?.detail || err.message)
    } finally {
      setAnalyzing(false)
    }
  }

  const handleGetHint = async () => {
    setGettingHint(true)
    try {
      const hint = await homeworkService.getHint(entryId)
      setHints((prev) => [...prev, hint])
    } catch (err: any) {
      Alert.alert('获取提示失败', err.response?.data?.detail || err.message)
    } finally {
      setGettingHint(false)
    }
  }

  const handleStatus = async (status: string) => {
    const updated = await homeworkService.updateStatus(entryId, status)
    setEntry(updated)
  }

  if (!entry) return null

  // Parse existing hints from analysis text
  const existingHints: string[] = []
  if (entry?.analysis) {
    const regex = /--- 提示 \d+ ---\n([\s\S]*?)(?=--- 提示|\s*$)/g
    let match
    while ((match = regex.exec(entry.analysis)) != null) {
      existingHints.push(match[1].trim())
    }
  }

  const allHints = [...existingHints, ...hints.filter((h) => h.hint_number > existingHints.length).map((h) => h.hint)]
  const analysisText = entry?.analysis?.split('--- 提示')[0].trim() || ''

  // Render text with LaTeX math support
  const renderText = (t: string) => {
    if (/\$[^$]+\$/.test(t)) {
      return <MathText text={t} fontSize={14} lineH={22} color={colors.textPrimary} backgroundColor={colors.surface} />
    }
    return <Text style={styles.bodyText}>{t}</Text>
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Problem */}
      <Card style={styles.card}>
        <Card.Title title="题目" />
        <Card.Content>
          {entry?.problem_image_url && (
            <Image source={{ uri: fullUrl(entry.problem_image_url) }} style={styles.image} resizeMode="contain" />
          )}
          {entry.problem_content && (
            <Text style={styles.bodyText}>{entry?.problem_content}</Text>
          )}
        </Card.Content>
      </Card>

      {/* Analysis */}
      {analysisText ? (
        <Card style={styles.card}>
          <Card.Title title="AI 分析" />
          <Card.Content>
            {renderText(analysisText)}
          </Card.Content>
        </Card>
      ) : (
        <Button
          mode="outlined"
          onPress={handleAnalyze}
          loading={analyzing}
          icon="robot"
          style={styles.actionBtn}
          textColor={colors.primary}
        >
          AI 分析
        </Button>
      )}

      {/* Hints */}
      {allHints.length > 0 && (
        <Card style={styles.card}>
          <Card.Title title="逐步提示" />
          <Card.Content>
            {allHints.map((hint, i) => (
              <View key={i} style={styles.hintItem}>
                <Text style={styles.hintNumber}>{i + 1}</Text>
                {renderText(hint)}
                {i < allHints.length - 1 && <Divider style={{ marginVertical: spacing.sm }} />}
              </View>
            ))}
          </Card.Content>
        </Card>
      )}

      {allHints.length < 5 && entry?.analysis && (
        <Button
          mode="outlined"
          onPress={handleGetHint}
          loading={gettingHint}
          icon="lightbulb-outline"
          style={styles.actionBtn}
        >
          需要更多提示
        </Button>
      )}

      {/* Status actions */}
      <View style={styles.statusBar}>
        {entry?.status === 'unresolved' && (
          <Button mode="contained" onPress={() => handleStatus('resolved')} icon="check" buttonColor={colors.success}>
            标记已解决
          </Button>
        )}
        {entry?.status === 'resolved' && (
          <Button mode="contained" onPress={() => handleStatus('mastered')} icon="trophy" buttonColor="#1890ff">
            标记已掌握
          </Button>
        )}
        <Text style={styles.statusText}>当前状态: {STATUS_LABELS[entry.status]}</Text>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  card: { marginBottom: spacing.lg, backgroundColor: colors.surface },
  image: { width: '100%', height: 200, borderRadius: borderRadius.md, marginBottom: spacing.md },
  bodyText: { fontSize: 14, lineHeight: 22, color: colors.textPrimary },
  actionBtn: { marginBottom: spacing.lg },
  hintItem: { marginBottom: spacing.sm },
  hintNumber: { fontWeight: '600', color: colors.primary, marginRight: 2 },
  statusBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  statusText: { color: colors.textSecondary },
})