import React, { useState, useCallback } from 'react'
import { View, FlatList, StyleSheet, RefreshControl, Alert } from 'react-native'
import { Card, Text, FAB, Portal, Modal, Chip } from 'react-native-paper'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'
import { homeworkService } from '../../services/homework'
import { uploadService } from '../../services/upload'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import { ProblemRegionSelector } from '../../components'
import type { HomeworkEntry, BBox } from '../../types'
import { SUBJECTS, STATUS_LABELS } from '../../types'
import dayjs from 'dayjs'

const STATUS_COLORS = { unresolved: '#f5222d', resolved: '#52c41a', mastered: '#1890ff' }

export default function HomeworkListScreen() {
  const navigation = useNavigation<any>()
  const activeChild = useChildStore(s => s.activeChild)
  const [entries, setEntries] = useState<HomeworkEntry[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [fabOpen, setFabOpen] = useState(false)

  // Region selection state
  const [showRegionSelector, setShowRegionSelector] = useState(false)
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null)
  const [cropping, setCropping] = useState(false)

  const loadEntries = useCallback(async () => {
    if (!activeChild) return
    const data = await homeworkService.list({ child_id: activeChild.id, limit: 50 })
    setEntries(data)
  }, [activeChild?.id])

  useFocusEffect(useCallback(() => { loadEntries() }, [loadEntries]))

  const handleRefresh = async () => {
    setRefreshing(true)
    await loadEntries()
    setRefreshing(false)
  }

  const createHomeworkWithImage = useCallback(async (imageUrl: string) => {
    if (!activeChild) return
    const entry = await homeworkService.create({
      child_id: activeChild.id,
      problem_image_url: imageUrl,
    })
    navigation.navigate('HomeworkDetail', { entryId: entry.id })
  }, [activeChild, navigation])

  const handleUpload = async (source: 'camera' | 'gallery') => {
    if (source === 'camera') {
      try {
        const { PermissionsAndroid } = require('react-native')
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: '相机权限',
            message: '知学需要使用相机拍照来上传作业',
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
    }
    const picker = source === 'camera' ? launchCamera : launchImageLibrary
    picker({ mediaType: 'photo', quality: 0.8 }, async (res: any) => {
      if (!res.assets?.[0]?.uri || !activeChild) return
      try {
        const asset = res.assets[0]
        const uploaded = await uploadService.uploadImage(asset.uri, asset.fileName || 'photo.jpg')
        // Show region selector for user to manually select the problem area
        setPendingImageUrl(uploaded.url)
        setShowRegionSelector(true)
      } catch (err: any) {
        Alert.alert('上传失败', err.message)
      }
    })
  }

  const handleRegionSelect = async (bbox: BBox) => {
    if (!pendingImageUrl) return
    setCropping(true)
    try {
      const result = await uploadService.cropImage(pendingImageUrl, bbox)
      setShowRegionSelector(false)
      setPendingImageUrl(null)
      await createHomeworkWithImage(result.url)
    } catch (err: any) {
      const detail = err?.response?.data?.detail || err?.response?.data || err?.message
      console.error('[CropImage] failed:', detail, 'status:', err?.response?.status)
      Alert.alert('裁剪失败', detail || '请重试')
      // Do not close modal on error so user can try again or cancel
    } finally {
      setCropping(false)
    }
  }

  const handleUseFullImage = async () => {
    const url = pendingImageUrl
    setShowRegionSelector(false)
    if (url) {
      await createHomeworkWithImage(url)
    }
  }

  const renderItem = ({ item }: { item: HomeworkEntry }) => (
    <Card style={styles.card} onPress={() => navigation.navigate('HomeworkDetail', { entryId: item.id })}>
      <Card.Content>
        <View style={styles.cardHeader}>
          <Chip
            compact
            textStyle={{ fontSize: 11, color: '#fff' }}
            style={{ backgroundColor: STATUS_COLORS[item.status] }}
          >
            {STATUS_LABELS[item.status]}
          </Chip>
          {item.subject && <Chip compact>{SUBJECTS[item.subject] || item.subject}</Chip>}
          <Text variant="bodySmall" style={styles.date}>
            {dayjs(item.created_at).format('MM-DD HH:mm')}
          </Text>
        </View>
        <Text numberOfLines={2} style={styles.problemText}>
          {item.problem_content || '(图片题目)'}
        </Text>
      </Card.Content>
    </Card>
  )

  return (
    <View style={styles.container}>
      <FlatList
        data={entries}
        renderItem={renderItem}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[colors.primary]} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.empty}>还没有题目，点击右下角拍照上传</Text>
          </View>
        }
      />
      <FAB.Group
        open={fabOpen}
        visible
        icon={fabOpen ? 'close' : 'camera'}
        actions={[
          { icon: 'camera', label: '拍照', onPress: () => handleUpload('camera') },
          { icon: 'image', label: '从相册选择', onPress: () => handleUpload('gallery') },
        ]}
        onStateChange={({ open }) => setFabOpen(open)}
        fabStyle={{ backgroundColor: colors.primary }}
        color="#fff"
      />

      {/* Region Selector Modal */}
      <Portal>
        <Modal
          visible={showRegionSelector}
          onDismiss={() => {
            setShowRegionSelector(false)
            setPendingImageUrl(null)
          }}
          dismissable={false}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择题目区域</Text>
          <Text style={styles.regionHint}>拖动角点框选要辅导的题目</Text>
          <ProblemRegionSelector
            imageUrl={pendingImageUrl || ''}
            onSelect={handleRegionSelect}
            onUseFullImage={handleUseFullImage}
            onCancel={() => {
              setShowRegionSelector(false)
              setPendingImageUrl(null)
            }}
            loading={cropping}
          />
        </Modal>
      </Portal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg },
  card: { marginBottom: spacing.md, backgroundColor: colors.surface },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  date: { color: colors.textSecondary, marginLeft: 'auto' },
  problemText: { color: colors.textPrimary, lineHeight: 20 },
  emptyContainer: { alignItems: 'center' },
  empty: { textAlign: 'center', color: colors.textSecondary, marginTop: 60 },
  modalWide: { backgroundColor: colors.surface, margin: 16, padding: 16, borderRadius: 12, maxHeight: '85%' },
  modalTitle: { marginBottom: spacing.sm },
  regionHint: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.sm },
})
