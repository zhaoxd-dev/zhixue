import React, { useState, useEffect, useLayoutEffect } from 'react'
import { ScrollView, View, StyleSheet, Text, Alert, TouchableOpacity } from 'react-native'
import { Card, Text as PaperText, Button, Chip, TextInput, Portal, Modal, IconButton } from 'react-native-paper'
import { useNavigation, useRoute } from '@react-navigation/native'
import { errorBookService } from '../../services/errorbook'
import { knowledgeService } from '../../services/knowledge'
import { fullUrl } from '../../services/api'
import { colors, spacing, borderRadius } from '../../theme'
import { MathText, ZoomableImage } from '../../components'
import type { ErrorBookItem, KnowledgePoint } from '../../types'
import { STATUS_LABELS, SUBJECTS } from '../../types'

export default function ErrorDetailScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const [entry, setEntry] = useState<ErrorBookItem>(route.params?.entry)
  const [loading, setLoading] = useState(false)
  const [editingReflection, setEditingReflection] = useState(false)
  const [reflectionText, setReflectionText] = useState(entry.stuck_points || '')
  const [kpPickerVisible, setKpPickerVisible] = useState(false)
  const [kpSearchResults, setKpSearchResults] = useState<KnowledgePoint[]>([])

  // Set header with back button
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <IconButton
          icon="arrow-left"
          size={24}
          onPress={() => navigation.goBack()}
        />
      ),
    })
  }, [navigation])

  // Load full entry data when coming from external navigation (e.g. knowledge graph)
  // that only provides a partial entry object.
  useEffect(() => {
    const partial = route.params?.entry as ErrorBookItem | undefined
    if (!partial?.id) return
    // ErrorBookBrief from knowledge graph lacks created_at; full ErrorBookItem has it.
    const needsFetch = !partial.created_at
    if (!needsFetch) return

    setLoading(true)
    errorBookService.get(partial.id)
      .then((full) => setEntry(full))
      .catch(() => { /* keep partial data on error */ })
      .finally(() => setLoading(false))
  }, [route.params?.entry?.id])
  const [kpSearch, setKpSearch] = useState('')

  const renderMathText = (t: string) => {
    if (/\$[^$]+\$/.test(t)) {
      return <MathText text={t} fontSize={14} lineH={22} color={colors.textPrimary} backgroundColor={colors.surface} />
    }
    return <PaperText style={styles.bodyText}>{t}</PaperText>
  }

  const handleStatus = async (status: string) => {
    await errorBookService.batchUpdateStatus([entry.id], status)
    setEntry({ ...entry, status: status as any })
  }

  const handleSaveReflection = async () => {
    try {
      const updated = await errorBookService.update(entry.id, {
        stuck_points: reflectionText.trim() || undefined,
      })
      setEntry({ ...entry, stuck_points: updated.stuck_points })
      setEditingReflection(false)
    } catch (err: any) {
      Alert.alert('保存失败', err.message || '请稍后重试')
    }
  }

  const handleNavigateToKp = (kpId: number) => {
    navigation.navigate('KnowledgeTab', {
      screen: 'KnowledgeGraph',
      params: { focusKpId: String(kpId) },
    })
  }

  const searchKnowledgePoints = async () => {
    if (!kpSearch.trim()) return
    try {
      const points = await knowledgeService.listPoints({ limit: 30 })
      const filtered = points.filter((p) => p.title.includes(kpSearch.trim()))
      setKpSearchResults(filtered)
    } catch {
      setKpSearchResults([])
    }
  }

  const toggleKpAssociation = async (kpId: number) => {
    const currentIds = entry.knowledge_point_ids || []
    let newIds: number[]
    if (currentIds.includes(kpId)) {
      newIds = currentIds.filter((id) => id !== kpId)
    } else {
      newIds = [...currentIds, kpId]
    }
    try {
      const updated = await errorBookService.update(entry.id, {
        knowledge_point_ids: newIds,
      })
      setEntry({ ...entry, knowledge_point_ids: updated.knowledge_point_ids, knowledge_point_titles: updated.knowledge_point_titles })
    } catch (err: any) {
      Alert.alert('操作失败', err.message || '请稍后重试')
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Status + Subject */}
      <View style={styles.headerRow}>
        <Chip compact>{STATUS_LABELS[entry.status]}</Chip>
        {entry.subject && <Chip compact>{SUBJECTS[entry.subject] || entry.subject}</Chip>}
      </View>

      {/* Problem */}
      <Card style={styles.card}>
        <Card.Title title="题目" />
        <Card.Content>
          {entry.problem_image_url && (
            <ZoomableImage
              uri={fullUrl(entry.problem_image_url) || entry.problem_image_url}
              height={200}
              autoRotate
            />
          )}
          {entry.problem_content && renderMathText(entry.problem_content)}
        </Card.Content>
      </Card>

      {/* My attempt */}
      {entry.child_attempt || entry.child_attempt_image_url ? (
        <Card style={styles.card}>
          <Card.Title title="我的解答" />
          <Card.Content>
            {entry.child_attempt_image_url && (
              <ZoomableImage
                uri={fullUrl(entry.child_attempt_image_url) || entry.child_attempt_image_url}
                height={200}
                autoRotate
              />
            )}
            {entry.child_attempt && renderMathText(entry.child_attempt)}
          </Card.Content>
        </Card>
      ) : null}

      {/* Analysis */}
      {entry.analysis && (
        <Card style={styles.card}>
          <Card.Title title="AI 分析" />
          <Card.Content>
            {renderMathText(entry.analysis.split('--- 提示')[0].trim())}
          </Card.Content>
        </Card>
      )}

      {/* Correct solution */}
      {entry.correct_solution && (
        <Card style={styles.card}>
          <Card.Title title="正确解法" />
          <Card.Content>
            {renderMathText(entry.correct_solution)}
          </Card.Content>
        </Card>
      )}

      {/* Knowledge points — clickable to navigate */}
      <Card style={styles.card}>
        <Card.Title
          title="关联知识点"
          right={() => (
            <IconButton icon="pencil" size={18} onPress={() => setKpPickerVisible(true)} />
          )}
        />
        <Card.Content>
          {entry.knowledge_point_titles?.length > 0 ? (
            <View style={styles.tagsRow}>
              {entry.knowledge_point_titles.map((t, i) => {
                const kpId = entry.knowledge_point_ids?.[i]
                return (
                  <TouchableOpacity key={i} onPress={() => kpId && handleNavigateToKp(kpId)}>
                    <Chip compact style={styles.kpChip} icon="graph">{t}</Chip>
                  </TouchableOpacity>
                )
              })}
            </View>
          ) : (
            <PaperText style={styles.emptyText}>未关联知识点</PaperText>
          )}
        </Card.Content>
      </Card>

      {/* Reflection (stuck_points / 感悟) */}
      <Card style={styles.card}>
        <Card.Title
          title="感悟"
          right={() => (
            <IconButton icon="pencil" size={18} onPress={() => { setReflectionText(entry.stuck_points || ''); setEditingReflection(true) }} />
          )}
        />
        <Card.Content>
          {entry.stuck_points ? (
            <PaperText style={styles.bodyText}>{entry.stuck_points}</PaperText>
          ) : (
            <PaperText style={styles.emptyText}>点击编辑添加感悟</PaperText>
          )}
        </Card.Content>
      </Card>

      {/* Status actions */}
      <View style={styles.actions}>
        {entry.status === 'unresolved' && (
          <Button mode="contained" onPress={() => handleStatus('resolved')} icon="check" buttonColor={colors.success}>
            标记已解决
          </Button>
        )}
        {entry.status === 'resolved' && (
          <Button mode="contained" onPress={() => handleStatus('mastered')} icon="trophy" buttonColor="#1890ff">
            标记已掌握
          </Button>
        )}
      </View>

      {/* Edit reflection modal */}
      <Portal>
        <Modal visible={editingReflection} onDismiss={() => setEditingReflection(false)} contentContainerStyle={styles.modal}>
          <Text variant="titleMedium" style={styles.modalTitle}>编辑感悟</Text>
          <TextInput
            value={reflectionText}
            onChangeText={setReflectionText}
            mode="outlined"
            multiline
            numberOfLines={4}
            style={styles.modalInput}
            placeholder="记录你对这道题的思考..."
          />
          <View style={styles.modalActions}>
            <Button onPress={() => setEditingReflection(false)}>取消</Button>
            <Button mode="contained" onPress={handleSaveReflection} buttonColor={colors.primary}>保存</Button>
          </View>
        </Modal>
      </Portal>

      {/* KP picker modal */}
      <Portal>
        <Modal visible={kpPickerVisible} onDismiss={() => setKpPickerVisible(false)} contentContainerStyle={styles.modal}>
          <Text variant="titleMedium" style={styles.modalTitle}>编辑关联知识点</Text>
          {/* Current associations */}
          {entry.knowledge_point_titles?.length > 0 && (
            <View style={styles.tagsRow}>
              {entry.knowledge_point_titles.map((t, i) => {
                const kpId = entry.knowledge_point_ids?.[i]
                return (
                  <Chip key={i} onClose={() => kpId && toggleKpAssociation(kpId)} compact style={styles.chip}>
                    {t}
                  </Chip>
                )
              })}
            </View>
          )}
          {/* Search */}
          <View style={styles.searchRow}>
            <TextInput
              label="搜索知识点"
              value={kpSearch}
              onChangeText={setKpSearch}
              mode="outlined"
              dense
              style={styles.searchInput}
              onSubmitEditing={searchKnowledgePoints}
            />
            <Button compact mode="contained" onPress={searchKnowledgePoints} buttonColor={colors.primary}>
              搜索
            </Button>
          </View>
          {/* Results */}
          {kpSearchResults.slice(0, 10).map((kp) => (
            <Chip
              key={kp.id}
              selected={entry.knowledge_point_ids?.includes(kp.id)}
              onPress={() => toggleKpAssociation(kp.id)}
              style={styles.chip}
              compact
            >
              {kp.title}
            </Chip>
          ))}
          <View style={styles.modalActions}>
            <Button onPress={() => setKpPickerVisible(false)}>完成</Button>
          </View>
        </Modal>
      </Portal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  card: { marginBottom: spacing.lg, backgroundColor: colors.surface },
  bodyText: { fontSize: 14, lineHeight: 22, color: colors.textPrimary },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kpChip: { backgroundColor: '#e8e4fc' },
  emptyText: { color: colors.textSecondary, fontSize: 13 },
  actions: { marginTop: spacing.md },
  modal: { backgroundColor: colors.surface, margin: 20, padding: 20, borderRadius: 12, maxHeight: '80%' },
  modalTitle: { marginBottom: spacing.lg },
  modalInput: { marginBottom: spacing.md },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.md },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  searchInput: { flex: 1 },
  chip: { marginBottom: 2 },
})
