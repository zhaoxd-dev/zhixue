import React, { useState, useCallback } from 'react'
import { View, FlatList, StyleSheet, RefreshControl, TouchableOpacity, Alert } from 'react-native'
import { Card, Text, Button, Chip, ProgressBar, FAB, IconButton, Checkbox, Portal, Modal } from 'react-native-paper'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import Share from 'react-native-share'
import RNFS from 'react-native-fs'
import { errorBookService } from '../../services/errorbook'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import type { ErrorBookItem, ErrorBookStats } from '../../types'
import { SUBJECTS, STATUS_LABELS } from '../../types'

const STATUS_COLORS = { unresolved: '#f5222d', resolved: '#52c41a', mastered: '#1890ff' }

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export default function ErrorListScreen() {
  const navigation = useNavigation<any>()
  const activeChild = useChildStore((s) => s.activeChild)
  const [entries, setEntries] = useState<ErrorBookItem[]>([])
  const [stats, setStats] = useState<ErrorBookStats | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined)
  const [filterSubject, setFilterSubject] = useState<string | undefined>(undefined)
  const [subjectPickerVisible, setSubjectPickerVisible] = useState(false)
  const [statusPickerVisible, setStatusPickerVisible] = useState(false)

  // Multi-select state
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    if (!activeChild) return
    const [statsData, entriesData] = await Promise.all([
      errorBookService.getStats(activeChild.id),
      errorBookService.list({
        child_id: activeChild.id,
        status: filterStatus,
        subject: filterSubject,
        limit: 100,
      }),
    ])
    setStats(statsData)
    setEntries(entriesData)
  }, [activeChild?.id, filterStatus, filterSubject])

  useFocusEffect(useCallback(() => { loadData() }, [loadData]))

  const handleRefresh = async () => {
    setRefreshing(true)
    await loadData()
    setRefreshing(false)
  }

  const toggleSelectMode = () => {
    if (selectMode) {
      setSelectMode(false)
      setSelectedIds(new Set())
    } else {
      setSelectMode(true)
      setSelectedIds(new Set())
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === entries.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(entries.map((e) => e.id)))
    }
  }

  const handleExportPdf = async () => {
    if (!activeChild || selectedIds.size === 0) return
    setExporting(true)
    try {
      const buffer = await errorBookService.exportPdf({
        child_id: activeChild.id,
        entry_ids: Array.from(selectedIds),
        include_analysis: true,
      })

      const fileName = `错题本_${activeChild.name}_${selectedIds.size}题.pdf`
      const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`
      const base64 = arrayBufferToBase64(buffer)
      await RNFS.writeFile(filePath, base64, 'base64')

      await Share.open({
        url: `file://${filePath}`,
        type: 'application/pdf',
        filename: fileName,
        title: '导出错题本',
      })

      setSelectMode(false)
      setSelectedIds(new Set())
    } catch (err: any) {
      if (err.message !== 'User did not share') {
        Alert.alert('导出失败', err.response?.data?.detail || err.message || '请稍后重试')
      }
    } finally {
      setExporting(false)
    }
  }

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return
    Alert.alert(
      '确认删除',
      `确定要删除选中的 ${selectedIds.size} 条错题吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true)
            try {
              await errorBookService.batchDelete(Array.from(selectedIds))
              setSelectMode(false)
              setSelectedIds(new Set())
              await loadData()
            } catch (err: any) {
              Alert.alert('删除失败', err.response?.data?.detail || err.message || '请稍后重试')
            } finally {
              setDeleting(false)
            }
          },
        },
      ]
    )
  }

  const renderHeader = () => (
    <View>
      {/* Stats */}
      {stats && (
        <Card style={styles.statsCard}>
          <Card.Content>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statNum}>{stats.unresolved}</Text>
                <Text style={styles.statLabel}>未解决</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statNum}>{stats.resolved}</Text>
                <Text style={styles.statLabel}>已解决</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statNum}>{stats.mastered}</Text>
                <Text style={styles.statLabel}>已掌握</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statNum}>{stats.total}</Text>
                <Text style={styles.statLabel}>总计</Text>
              </View>
            </View>
            <ProgressBar progress={stats.resolution_rate} color={colors.success} style={{ marginTop: spacing.sm }} />
            <Text style={styles.rateText}>解决率 {Math.round(stats.resolution_rate * 100)}%</Text>
          </Card.Content>
        </Card>
      )}

      {/* Filters */}
      <View style={styles.filterRow}>
        <TouchableOpacity onPress={() => setStatusPickerVisible(true)}>
          <Chip compact style={styles.chip} icon="flag">
            {filterStatus ? STATUS_LABELS[filterStatus] : '状态'}
          </Chip>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setSubjectPickerVisible(true)}>
          <Chip compact style={styles.chip} icon="book-open-variant">
            {filterSubject ? SUBJECTS[filterSubject] || filterSubject : '科目'}
          </Chip>
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <IconButton
          icon={selectMode ? 'close' : 'checkbox-multiple-marked-outline'}
          size={22}
          onPress={toggleSelectMode}
          iconColor={selectMode ? colors.danger : colors.textSecondary}
        />
      </View>
    </View>
  )

  const renderItem = ({ item }: { item: ErrorBookItem }) => {
    const isSelected = selectedIds.has(item.id)
    if (selectMode) {
      return (
        <TouchableOpacity
          onPress={() => toggleSelect(item.id)}
          style={[styles.cardRow, isSelected && styles.cardRowSelected]}
        >
          <Checkbox
            status={isSelected ? 'checked' : 'unchecked'}
            onPress={() => toggleSelect(item.id)}
          />
          <Card style={[styles.card, styles.cardFlex]}>
            <Card.Content>
              <View style={styles.cardHeader}>
                <Chip compact textStyle={{ fontSize: 11, color: '#ffffff' }} style={{ backgroundColor: STATUS_COLORS[item.status] }}>
                  {STATUS_LABELS[item.status]}
                </Chip>
                {item.subject && <Chip compact>{SUBJECTS[item.subject] || item.subject}</Chip>}
              </View>
              <Text numberOfLines={2} style={styles.problemText}>
                {item.problem_content || '(图片题目)'}
              </Text>
              {item.knowledge_point_titles?.length > 0 && (
                <View style={styles.tagsRow}>
                  {item.knowledge_point_titles.slice(0, 3).map((t, i) => (
                    <Chip key={i} compact textStyle={{ fontSize: 10 }} style={styles.kpChip}>{t}</Chip>
                  ))}
                </View>
              )}
            </Card.Content>
          </Card>
        </TouchableOpacity>
      )
    }

    return (
      <Card style={styles.card} onPress={() => navigation.navigate('ErrorDetail', { entry: item })}>
        <Card.Content>
          <View style={styles.cardHeader}>
            <Chip compact textStyle={{ fontSize: 11, color: '#ffffff' }} style={{ backgroundColor: STATUS_COLORS[item.status] }}>
              {STATUS_LABELS[item.status]}
            </Chip>
            {item.subject && <Chip compact>{SUBJECTS[item.subject] || item.subject}</Chip>}
          </View>
          <Text numberOfLines={2} style={styles.problemText}>
            {item.problem_content || '(图片题目)'}
          </Text>
          {item.knowledge_point_titles?.length > 0 && (
            <View style={styles.tagsRow}>
              {item.knowledge_point_titles.slice(0, 3).map((t, i) => (
                <Chip key={i} compact textStyle={{ fontSize: 10 }} style={styles.kpChip}>{t}</Chip>
              ))}
            </View>
          )}
        </Card.Content>
      </Card>
    )
  }

  return (
    <View style={styles.wrapper}>
      <FlatList
        style={styles.container}
        data={entries}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={[styles.list, selectMode && { paddingBottom: 80 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[colors.primary]} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>暂无错题记录</Text>
        }
      />

      {/* FAB — hidden in select mode */}
      {!selectMode && (
        <FAB
          icon="plus"
          style={styles.fab}
          color="#fff"
          onPress={() => navigation.navigate('ErrorCreate')}
        />
      )}

      {/* Bottom action bar in select mode */}
      {selectMode && (
        <View style={styles.bottomBar}>
          <Button compact onPress={toggleSelectAll}>
            {selectedIds.size === entries.length ? '取消全选' : '全选'}
          </Button>
          <Text style={styles.selectedCount}>{selectedIds.size} 项已选</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              mode="contained"
              icon="delete"
              onPress={handleBatchDelete}
              loading={deleting}
              disabled={selectedIds.size === 0 || deleting}
              buttonColor={colors.danger}
              compact
            >
              删除
            </Button>
            <Button
              mode="contained"
              icon="file-pdf-box"
              onPress={handleExportPdf}
              loading={exporting}
              disabled={selectedIds.size === 0 || exporting}
              buttonColor={colors.primary}
              compact
            >
              导出PDF
            </Button>
          </View>
        </View>
      )}

      {/* Status picker modal */}
      <Portal>
        <Modal
          visible={statusPickerVisible}
          onDismiss={() => setStatusPickerVisible(false)}
          contentContainerStyle={styles.pickerModal}
        >
          <Text variant="titleMedium" style={styles.pickerTitle}>选择状态</Text>
          {['unresolved', 'resolved', 'mastered'].map((s) => (
            <TouchableOpacity
              key={s}
              style={styles.pickerItem}
              onPress={() => {
                setFilterStatus(filterStatus === s ? undefined : s)
                setStatusPickerVisible(false)
              }}
            >
              <View style={[styles.radioButton, filterStatus === s && styles.radioButtonActive]}>
                {filterStatus === s && <View style={styles.radioButtonInner} />}
              </View>
              <View style={styles.radioButtonLabel}>
                <Text>{STATUS_LABELS[s]}</Text>
              </View>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.pickerItem}
            onPress={() => {
              setFilterStatus(undefined)
              setStatusPickerVisible(false)
            }}
          >
            <View style={[styles.radioButton, filterStatus === undefined && styles.radioButtonActive]}>
              {filterStatus === undefined && <View style={styles.radioButtonInner} />}
            </View>
            <Text style={styles.radioButtonLabel}>全部状态</Text>
          </TouchableOpacity>
          <View style={styles.pickerActions}>
            <Button onPress={() => setStatusPickerVisible(false)}>取消</Button>
          </View>
        </Modal>
      </Portal>

      {/* Subject picker modal */}
      <Portal>
        <Modal
          visible={subjectPickerVisible}
          onDismiss={() => setSubjectPickerVisible(false)}
          contentContainerStyle={styles.pickerModal}
        >
          <Text variant="titleMedium" style={styles.pickerTitle}>选择科目</Text>
          {Object.entries(SUBJECTS).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={styles.pickerItem}
              onPress={() => {
                setFilterSubject(filterSubject === key ? undefined : key)
                setSubjectPickerVisible(false)
              }}
            >
              <View style={[styles.radioButton, filterSubject === key && styles.radioButtonActive]}>
                {filterSubject === key && <View style={styles.radioButtonInner} />}
              </View>
              <Text style={styles.radioButtonLabel}>{label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.pickerItem}
            onPress={() => {
              setFilterSubject(undefined)
              setSubjectPickerVisible(false)
            }}
          >
            <View style={[styles.radioButton, filterSubject === undefined && styles.radioButtonActive]}>
              {filterSubject === undefined && <View style={styles.radioButtonInner} />}
            </View>
            <Text style={styles.radioButtonLabel}>全部科目</Text>
          </TouchableOpacity>
          <View style={styles.pickerActions}>
            <Button onPress={() => setSubjectPickerVisible(false)}>取消</Button>
          </View>
        </Modal>
      </Portal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg },
  statsCard: { marginBottom: spacing.lg, backgroundColor: colors.surface },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  statItem: { alignItems: 'center' },
  statNum: { fontSize: 22, fontWeight: '700' },
  statLabel: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rateText: { fontSize: 12, color: colors.textSecondary, textAlign: 'right', marginTop: 4 },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg, gap: spacing.sm },
  chip: { marginBottom: 2 },
  card: { marginBottom: spacing.md, backgroundColor: colors.surface },
  cardFlex: { flex: 1 },
  cardRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md, gap: spacing.xs },
  cardRowSelected: { borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: spacing.xs, backgroundColor: 'rgba(99,102,241,0.05)', borderRadius: 8 },
  cardHeader: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  problemText: { color: colors.textPrimary, lineHeight: 20 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  kpChip: { backgroundColor: '#e8e4fc' },
  empty: { textAlign: 'center', color: colors.textSecondary, marginTop: 40 },
  wrapper: { flex: 1, backgroundColor: colors.background },
  fab: { position: 'absolute', bottom: 24, right: 24, backgroundColor: colors.primary },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    elevation: 8,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  selectedCount: { fontSize: 13, color: colors.textSecondary },
  pickerModal: { backgroundColor: colors.surface, margin: 20, padding: 20, borderRadius: 12, maxHeight: '80%' },
  pickerTitle: { marginBottom: spacing.lg },
  pickerItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.sm },
  pickerActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md },
  radioButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioButtonActive: { borderColor: colors.primary },
  radioButtonInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  radioButtonLabel: { fontSize: 14, color: colors.textPrimary },
})