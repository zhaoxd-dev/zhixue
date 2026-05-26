import React, { useState, useCallback } from 'react'
import { View, StyleSheet, ScrollView, Alert } from 'react-native'
import { TextInput, Button, Chip, Card, Text, IconButton, Portal, Modal, Checkbox } from 'react-native-paper'
import { useNavigation, useRoute } from '@react-navigation/native'
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'
import { errorBookService } from '../../services/errorbook'
import { knowledgeService } from '../../services/knowledge'
import { uploadService } from '../../services/upload'
import { fullUrl } from '../../services/api'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import { ProblemRegionSelector, ZoomableImage } from '../../components'
import type { KnowledgePoint, RecognizedPoint, BBox } from '../../types'
import { SUBJECTS } from '../../types'

export default function ErrorCreateScreen() {
  const navigation = useNavigation<any>()
  const activeChild = useChildStore((s) => s.activeChild)

  const [content, setContent] = useState('')
  const [subject, setSubject] = useState('math')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [selectedKpIds, setSelectedKpIds] = useState<number[]>([])
  const [kpSearch, setKpSearch] = useState('')
  const [kpResults, setKpResults] = useState<KnowledgePoint[]>([])
  const [saving, setSaving] = useState(false)

  // AI analysis state
  const [analyzing, setAnalyzing] = useState(false)
  const [recognizedPoints, setRecognizedPoints] = useState<RecognizedPoint[]>([])
  const [recognizedSelected, setRecognizedSelected] = useState<Set<number>>(new Set())
  const [recognizedEdited, setRecognizedEdited] = useState<Record<number, string>>({})
  const [showRecognizeModal, setShowRecognizeModal] = useState(false)

  // Region selection state
  const [showRegionSelector, setShowRegionSelector] = useState(false)
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null)
  const [cropping, setCropping] = useState(false)

  const searchKnowledgePoints = useCallback(async () => {
    if (!kpSearch.trim()) return
    try {
      const points = await knowledgeService.listPoints({ subject, limit: 20 })
      const filtered = points.filter((p) =>
        p.title.includes(kpSearch.trim())
      )
      setKpResults(filtered)
    } catch {
      setKpResults([])
    }
  }, [kpSearch, subject])

  const toggleKp = (id: number) => {
    setSelectedKpIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    )
  }

  const handlePickImage = async (source: 'camera' | 'gallery') => {
    if (source === 'camera') {
      try {
        const { PermissionsAndroid } = require('react-native')
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: '相机权限',
            message: '知学需要使用相机拍照来上传题目图片',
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
      if (res.didCancel || res.errorCode) return
      if (!res.assets?.[0]?.uri) return
      try {
        const asset = res.assets[0]
        const uploaded = await uploadService.uploadImage(asset.uri, asset.fileName || 'photo.jpg')
        // Show region selector for user to manually select the problem area
        setOriginalImageUrl(uploaded.url)
        setImageUrl(uploaded.url)
        setShowRegionSelector(true)
      } catch (err: any) {
        Alert.alert('上传失败', err.message || '请稍后重试')
      }
    })
  }

  // AI analysis
  const handleAnalyzeKnowledge = async () => {
    if (!activeChild) return
    if (!content.trim() && !imageUrl) {
      Alert.alert('提示', '请先输入题目内容或上传图片')
      return
    }
    setAnalyzing(true)
    try {
      const result = await errorBookService.analyzeKnowledge({
        child_id: activeChild.id,
        problem_content: content.trim() || undefined,
        problem_image_url: imageUrl || undefined,
        subject,
      })
      if (result.recognized.length === 0) {
        Alert.alert('提示', result.raw_text === 'AI服务暂不可用' ? 'AI服务暂不可用' : '未识别到知识点')
        return
      }
      setRecognizedPoints(result.recognized)
      setRecognizedSelected(new Set(result.recognized.map((_, i) => i)))
      setRecognizedEdited({})
      setShowRecognizeModal(true)
    } catch (err: any) {
      Alert.alert('分析失败', err.response?.data?.detail || err.message || '请稍后重试')
    } finally {
      setAnalyzing(false)
    }
  }

  const toggleRecognizeSelect = (idx: number) => {
    setRecognizedSelected((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const updateRecognizeTitle = (idx: number, title: string) => {
    setRecognizedEdited((prev) => ({ ...prev, [idx]: title }))
  }

  const handleAddRecognized = async () => {
    if (!activeChild) return
    const toAdd = recognizedPoints
      .map((r, i) => ({ ...r, _idx: i }))
      .filter((r) => recognizedSelected.has(r._idx))

    if (toAdd.length === 0) {
      setShowRecognizeModal(false)
      return
    }

    const newIds: number[] = []
    try {
      for (const item of toAdd) {
        const title = recognizedEdited[item._idx] || item.title
        if (item.is_new) {
          const created = await knowledgeService.createPoint({
            subject,
            grade: activeChild.grade || 7,
            title,
            difficulty: 3,
          })
          newIds.push(created.id)
        } else if (item.matched_point_id) {
          newIds.push(item.matched_point_id)
        }
      }
      // Merge into selectedKpIds (deduplicate)
      setSelectedKpIds((prev) => {
        const merged = new Set([...prev, ...newIds])
        return Array.from(merged)
      })
      setShowRecognizeModal(false)
      setRecognizedPoints([])
    } catch (err: any) {
      Alert.alert('添加失败', err.response?.data?.detail || err.message || '请稍后重试')
    }
  }

  const handleSave = async () => {
    if (!activeChild) return
    if (!content.trim() && !imageUrl) {
      Alert.alert('提示', '请输入题目内容或上传图片')
      return
    }
    setSaving(true)
    try {
      await errorBookService.create({
        child_id: activeChild.id,
        problem_content: content.trim() || undefined,
        problem_image_url: imageUrl || undefined,
        subject,
        knowledge_point_ids: selectedKpIds.length > 0 ? selectedKpIds : undefined,
      })
      navigation.goBack()
    } catch (err: any) {
      Alert.alert('保存失败', err.response?.data?.detail || err.message || '请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  const selectedKpNames = kpResults.filter((kp) => selectedKpIds.includes(kp.id))

  const handleRegionSelect = async (bbox: BBox) => {
    if (!originalImageUrl) return
    setCropping(true)
    try {
      const result = await uploadService.cropImage(originalImageUrl, bbox)
      setImageUrl(result.url)
    } catch (err: any) {
      const detail = err?.response?.data?.detail || err?.response?.data || err?.message
      console.error('[CropImage] failed:', detail, 'status:', err?.response?.status)
      Alert.alert('裁剪失败', detail || '将使用原图继续')
    } finally {
      setCropping(false)
      setShowRegionSelector(false)
    }
  }

  const handleUseFullImage = () => {
    // Keep original imageUrl, just close the selector
    setShowRegionSelector(false)
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Problem content */}
      <TextInput
        label="题目内容"
        value={content}
        onChangeText={setContent}
        mode="outlined"
        multiline
        numberOfLines={4}
        style={styles.input}
      />

      {/* Image */}
      <Card style={styles.card}>
        <Card.Title title="题目图片" />
        <Card.Content>
          {imageUrl ? (
            <View style={styles.imagePreviewContainer}>
              <ZoomableImage
                uri={fullUrl(imageUrl) || imageUrl}
                height={200}
                autoRotate
              />
              <IconButton
                icon="close"
                size={18}
                onPress={() => setImageUrl(null)}
                style={styles.imageRemoveBtn}
              />
            </View>
          ) : (
            <View style={styles.imageRow}>
              <Button compact mode="outlined" icon="camera" onPress={() => handlePickImage('camera')}>拍照</Button>
              <Button compact mode="outlined" icon="image" onPress={() => handlePickImage('gallery')}>相册</Button>
            </View>
          )}
        </Card.Content>
      </Card>

      {/* Subject */}
      <Text style={styles.sectionLabel}>科目</Text>
      <View style={styles.chipRow}>
        {Object.entries(SUBJECTS).slice(0, 6).map(([key, label]) => (
          <Chip
            key={key}
            selected={subject === key}
            onPress={() => setSubject(key)}
            compact
            style={styles.chip}
          >
            {label}
          </Chip>
        ))}
      </View>

      {/* Knowledge points */}
      <Text style={styles.sectionLabel}>关联知识点</Text>
      {selectedKpIds.length > 0 && (
        <View style={styles.chipRow}>
          {selectedKpNames.map((kp) => (
            <Chip key={kp.id} onClose={() => toggleKp(kp.id)} compact style={styles.chip}>
              {kp.title}
            </Chip>
          ))}
          {selectedKpIds.filter((id) => !kpResults.find((kp) => kp.id === id)).map((id) => (
            <Chip key={id} onClose={() => toggleKp(id)} compact style={styles.chip}>
              #{id}
            </Chip>
          ))}
        </View>
      )}

      {/* AI analyze button */}
      <Button
        mode="outlined"
        icon="robot"
        onPress={handleAnalyzeKnowledge}
        loading={analyzing}
        disabled={analyzing || (!content.trim() && !imageUrl)}
        style={styles.aiBtn}
        textColor={colors.primary}
      >
        AI分析知识点
      </Button>

      {/* Manual search */}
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
      {kpResults.length > 0 && (
        <View style={styles.chipRow}>
          {kpResults.map((kp) => (
            <Chip
              key={kp.id}
              selected={selectedKpIds.includes(kp.id)}
              onPress={() => toggleKp(kp.id)}
              compact
              style={styles.chip}
            >
              {kp.title}
            </Chip>
          ))}
        </View>
      )}

      {/* Save */}
      <Button
        mode="contained"
        onPress={handleSave}
        loading={saving}
        disabled={saving}
        buttonColor={colors.primary}
        style={styles.saveBtn}
      >
        保存错题
      </Button>

      {/* AI Recognition Results Modal */}
      <Portal>
        <Modal
          visible={showRecognizeModal}
          onDismiss={() => setShowRecognizeModal(false)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>AI 识别结果</Text>
          <ScrollView style={styles.recognizeList}>
            {recognizedPoints.map((item, idx) => (
              <View key={idx} style={styles.recognizeItem}>
                <Checkbox
                  status={recognizedSelected.has(idx) ? 'checked' : 'unchecked'}
                  onPress={() => toggleRecognizeSelect(idx)}
                />
                <View style={styles.recognizeContent}>
                  <TextInput
                    value={recognizedEdited[idx] ?? item.title}
                    onChangeText={(t) => updateRecognizeTitle(idx, t)}
                    mode="outlined"
                    dense
                    style={styles.recognizeInput}
                  />
                  <View style={styles.recognizeMeta}>
                    <Text style={styles.infoText}>置信度 {(item.confidence * 100).toFixed(0)}%</Text>
                    {item.is_new ? (
                      <Chip compact textStyle={{ fontSize: 10 }} style={{ backgroundColor: '#fef3c7' }}>新知识点</Chip>
                    ) : (
                      <Chip compact textStyle={{ fontSize: 10 }} style={{ backgroundColor: '#dcfce7' }}>已存在</Chip>
                    )}
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setShowRecognizeModal(false)}>取消</Button>
            <Button mode="contained" onPress={handleAddRecognized} buttonColor={colors.primary}>
              添加选中
            </Button>
          </View>
        </Modal>
      </Portal>

      {/* Region Selector Modal */}
      <Portal>
        <Modal
          visible={showRegionSelector}
          onDismiss={() => setShowRegionSelector(false)}
          dismissable={false}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择题目区域</Text>
          <Text style={styles.regionHint}>拖动角点框选要记录的题目</Text>
          <ProblemRegionSelector
            imageUrl={originalImageUrl || ''}
            onSelect={handleRegionSelect}
            onUseFullImage={handleUseFullImage}
            onCancel={() => setShowRegionSelector(false)}
            loading={cropping}
          />
        </Modal>
      </Portal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  input: { marginBottom: spacing.md },
  card: { marginBottom: spacing.md, backgroundColor: colors.surface },
  imagePreviewContainer: {
    position: 'relative',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#f5f5f5',
  },
  imageRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.4)',
    margin: 0,
  },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionLabel: { color: colors.textSecondary, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.xs },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  chip: { marginBottom: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  searchInput: { flex: 1 },
  saveBtn: { marginTop: spacing.lg, paddingVertical: spacing.xs },
  aiBtn: { marginBottom: spacing.md, borderColor: colors.primary },
  modalWide: { backgroundColor: colors.surface, margin: 16, padding: 16, borderRadius: 12, maxHeight: '80%' },
  modalTitle: { marginBottom: spacing.lg },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.md },
  recognizeList: { maxHeight: 400 },
  recognizeItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, gap: spacing.sm },
  recognizeContent: { flex: 1 },
  recognizeInput: { fontSize: 14 },
  recognizeMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  infoText: { fontSize: 12, color: colors.textSecondary },
  regionHint: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.sm },
})
