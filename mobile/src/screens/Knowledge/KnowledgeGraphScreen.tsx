import React, { useState, useCallback, useMemo, useEffect } from 'react'
import { View, StyleSheet, Alert, ScrollView, TouchableOpacity, TouchableWithoutFeedback, Keyboard } from 'react-native'
import {
  Text,
  Chip,
  FAB,
  Portal,
  Modal,
  TextInput,
  Button,
  IconButton,
  Card,
  ProgressBar,
  Checkbox,
} from 'react-native-paper'
import { useFocusEffect, useRoute, useNavigation } from '@react-navigation/native'
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'
import Share from 'react-native-share'
import RNFS from 'react-native-fs'
import { knowledgeService } from '../../services/knowledge'
import { errorBookService } from '../../services/errorbook'
import { uploadService } from '../../services/upload'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import type { KnowledgeGraph, GraphNode, RecognizedPoint, ErrorBookItem, ErrorBookBrief } from '../../types'
import { SUBJECTS, GRADE_LABELS } from '../../types'
import ForceGraph from './ForceGraph'
import FormulaInput from '../../components/FormulaInput'

const SUBJECT_COLORS: Record<string, string> = {
  math: '#6366f1',
  chinese: '#ec4899',
  english: '#3b82f6',
  physics: '#f59e0b',
  chemistry: '#10b981',
  biology: '#84cc16',
  history: '#8b5cf6',
  geography: '#06b6d4',
  politics: '#ef4444',
}

type OperationType = 'create' | 'edit' | 'connect' | 'delete' | 'recognize' | null

export default function KnowledgeGraphScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const activeChild = useChildStore((s) => s.activeChild)
  const [graph, setGraph] = useState<KnowledgeGraph>({ nodes: [], edges: [] })
  const [filterSubject, setFilterSubject] = useState<string | undefined>()
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [operationType, setOperationType] = useState<OperationType>(null)
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null)
  const [fabOpen, setFabOpen] = useState(false)

  // Error list for selected node
  const [nodeErrors, setNodeErrors] = useState<ErrorBookBrief[]>([])
  const [nodeErrorsVisible, setNodeErrorsVisible] = useState(false)

  // Edit form: add content (感悟)
  const [formContent, setFormContent] = useState('')

  // Create / Edit form state
  const [formTitle, setFormTitle] = useState('')
  const [formSubject, setFormSubject] = useState('math')
  const [formDifficulty, setFormDifficulty] = useState(3)

  // Connect form state
  const [connectTarget, setConnectTarget] = useState('')
  const [connectType, setConnectType] = useState<'prerequisite' | 'extension' | 'parallel'>('prerequisite')
  const [connectDescription, setConnectDescription] = useState('')
  const [connectErrorIds, setConnectErrorIds] = useState<number[]>([])

  // Recognize state
  const [recognizeResults, setRecognizeResults] = useState<RecognizedPoint[]>([])
  const [recognizeSelected, setRecognizeSelected] = useState<Set<string>>(new Set())  // Use path like "0-1-2"
  const [recognizeEdited, setRecognizeEdited] = useState<Record<string, string>>({})  // path -> title
  const [recognizeFormulas, setRecognizeFormulas] = useState<Record<string, string[]>>({})  // path -> formulas
  const [recognizeExpanded, setRecognizeExpanded] = useState<Set<string>>(new Set())  // expanded nodes
  const [recognizeBusy, setRecognizeBusy] = useState(false)

  // Create/Edit form state with formulas
  const [formFormulas, setFormFormulas] = useState<string[]>([])

  // Error book picker state
  const [errorEntries, setErrorEntries] = useState<ErrorBookItem[]>([])
  const [errorPickerVisible, setErrorPickerVisible] = useState(false)

  // Export busy state
  const [exportBusy, setExportBusy] = useState(false)

  const loadGraph = useCallback(async () => {
    if (!activeChild) return
    const data = await knowledgeService.getGraph(activeChild.id, {
      subject: filterSubject,
    })
    setGraph(data)
  }, [activeChild?.id, filterSubject])

  useFocusEffect(useCallback(() => { loadGraph() }, [loadGraph]))

  // Handle focusKpId route param
  useEffect(() => {
    const focusKpId = route.params?.focusKpId
    if (focusKpId && graph.nodes.length > 0) {
      const node = graph.nodes.find((n) => n.id === String(focusKpId))
      if (node) {
        setFocusedId(node.id)
        setSelectedNode(node)
      }
      // Clear the param so it doesn't re-trigger
      navigation.setParams({ focusKpId: undefined })
    }
  }, [route.params?.focusKpId, graph.nodes])

  // Load errors for a selected node
  const loadNodeErrors = useCallback(async (pointId: number) => {
    if (!activeChild) return
    try {
      const errors = await knowledgeService.getPointErrors(pointId, activeChild.id)
      setNodeErrors(errors)
      setNodeErrorsVisible(true)
    } catch {
      Alert.alert('提示', '无法加载关联错题')
    }
  }, [activeChild?.id])

  // Tap → show info panel only, NO highlighting
  const handleNodePress = (nodeId: string) => {
    setFocusedId(null)
    if (selectedNode?.id === nodeId) {
      setSelectedNode(null)
    } else {
      const node = graph.nodes.find((n) => n.id === nodeId) || null
      setSelectedNode(node)
    }
  }

  // Long press → highlight node + connected, NO info panel
  const handleNodeLongPress = (nodeId: string) => {
    if (focusedId === nodeId) {
      setFocusedId(null)
    } else {
      setFocusedId(nodeId)
    }
  }

  // Tap on empty canvas → clear both highlight and info panel
  const handleCanvasPress = () => {
    setFocusedId(null)
    setSelectedNode(null)
  }

  // ============ Create / Edit ============

  const openCreate = () => {
    setOperationType('create')
    setFormTitle('')
    setFormSubject('math')
    setFormDifficulty(3)
    setFormFormulas([])
  }

  const openEdit = () => {
    if (!selectedNode) return
    setOperationType('edit')
    setFormTitle(selectedNode.label)
    setFormSubject(selectedNode.subject)
    setFormDifficulty(selectedNode.difficulty)
    setFormContent(selectedNode.content || '')
    setFormFormulas(selectedNode.formulas || [])
  }

  const handleSave = async () => {
    if (!formTitle.trim()) return
    if (!activeChild) return
    try {
      if (operationType === 'edit' && selectedNode) {
        await knowledgeService.updatePoint(Number(selectedNode.id), {
          title: formTitle.trim(),
          difficulty: formDifficulty,
          subject: formSubject,
          content: formContent.trim() || undefined,
          formulas: formFormulas.filter(f => f.trim()),
        })
      } else {
        await knowledgeService.createPoint({
          subject: formSubject,
          grade: activeChild.grade || 7,
          title: formTitle.trim(),
          difficulty: formDifficulty,
          parent_id: selectedNode ? Number(selectedNode.id) : undefined,
          formulas: formFormulas.filter(f => f.trim()),
        })
      }
      setFormTitle('')
      setFormFormulas([])
      setOperationType(null)
      loadGraph()
    } catch (err: any) {
      Alert.alert('操作失败', err.response?.data?.detail || err.message || '请稍后重试')
    }
  }

  // ============ Delete ============

  const handleDelete = async () => {
    if (!selectedNode) return
    Alert.alert('删除确认', `确定要删除「${selectedNode.label}」吗? 所有关联关系也会被删除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await knowledgeService.deletePoint(Number(selectedNode.id))
          setFocusedId(null)
          setSelectedNode(null)
          loadGraph()
        },
      },
    ])
  }

  // ============ Connect ============

  // Recursive render for recognition tree
  const renderRecognizeTree = (items: RecognizedPoint[], prefix: string = '', depth: number = 0): React.ReactNode => {
    return items.map((item, idx) => {
      const path = prefix ? `${prefix}-${idx}` : String(idx)
      const isExpanded = recognizeExpanded.has(path)
      const hasChildren = item.children && item.children.length > 0
      const formulas = recognizeFormulas[path] || item.formulas || []

      return (
        <View key={path}>
          <View style={[styles.recognizeItem, { marginLeft: depth * 20 }]}>
            <Checkbox
              status={recognizeSelected.has(path) ? 'checked' : 'unchecked'}
              onPress={() => toggleRecognizeSelect(path)}
            />
            <View style={styles.recognizeContent}>
              <View style={styles.recognizeRow}>
                {hasChildren && (
                  <IconButton
                    icon={isExpanded ? 'chevron-down' : 'chevron-right'}
                    size={20}
                    onPress={() => toggleRecognizeExpanded(path)}
                    style={styles.expandButton}
                  />
                )}
                <TextInput
                  value={recognizeEdited[path] ?? item.title}
                  onChangeText={(t) => updateRecognizeTitle(path, t)}
                  mode="outlined"
                  dense
                  style={[styles.recognizeInput, { flex: 1 }]}
                />
              </View>
              <View style={styles.recognizeMeta}>
                <Text style={styles.infoText}>置信度 {(item.confidence * 100).toFixed(0)}%</Text>
                {item.is_new ? (
                  <Chip compact textStyle={{ fontSize: 10 }} style={{ backgroundColor: '#fef3c7' }}>新知识点</Chip>
                ) : (
                  <Chip compact textStyle={{ fontSize: 10 }} style={{ backgroundColor: '#dcfce7' }}>已存在</Chip>
                )}
                {formulas.length > 0 && (
                  <Chip compact textStyle={{ fontSize: 10 }} style={{ backgroundColor: '#e0f2fe' }}>
                    {formulas.length}个公式
                  </Chip>
                )}
              </View>
              {/* Formula editing */}
              {isExpanded && (
                <View style={styles.formulaSection}>
                  <Text style={styles.formulaLabel}>相关公式:</Text>
                  {formulas.map((formula, fidx) => (
                    <View key={fidx} style={styles.formulaRow}>
                      <FormulaInput
                        value={formula}
                        onChangeText={(text) => {
                          const newFormulas = [...formulas]
                          newFormulas[fidx] = text
                          updateRecognizeFormulas(path, newFormulas)
                        }}
                      />
                      <IconButton
                        icon="delete"
                        size={20}
                        onPress={() => {
                          const newFormulas = formulas.filter((_, i) => i !== fidx)
                          updateRecognizeFormulas(path, newFormulas)
                        }}
                      />
                    </View>
                  ))}
                  <Button
                    mode="outlined"
                    onPress={() => updateRecognizeFormulas(path, [...formulas, ''])}
                    style={styles.addFormulaBtn}
                  >
                    + 添加公式
                  </Button>
                </View>
              )}
            </View>
          </View>
          {/* Render children */}
          {hasChildren && isExpanded && renderRecognizeTree(item.children!, path, depth + 1)}
        </View>
      )
    })
  }

  const openConnect = () => {
    setOperationType('connect')
    setConnectTarget('')
    setConnectType('prerequisite')
    setConnectDescription('')
    setConnectErrorIds([])
  }

  const handleConnect = async () => {
    if (!selectedNode || !connectTarget.trim()) return
    const target = graph.nodes.find(
      (n) => n.label === connectTarget.trim() || n.id === connectTarget.trim()
    )
    if (!target) {
      Alert.alert('未找到', '找不到指定的知识点，请检查名称')
      return
    }
    try {
      await knowledgeService.createRelation({
        from_point_id: Number(selectedNode.id),
        to_point_id: Number(target.id),
        relation_type: connectType,
        description: connectDescription.trim() || undefined,
        linked_error_book_ids: connectErrorIds.length > 0 ? connectErrorIds : undefined,
      })
      setConnectTarget('')
      setOperationType(null)
      loadGraph()
    } catch (err: any) {
      Alert.alert('连接失败', err.response?.data?.detail || err.message || '请稍后重试')
    }
  }

  const handleDisconnect = async (relationId: string) => {
    Alert.alert('断开连接', '确定要断开这个连接吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '断开',
        style: 'destructive',
        onPress: async () => {
          try {
            await knowledgeService.deleteRelation(Number(relationId))
            loadGraph()
          } catch (err: any) {
            Alert.alert('断开失败', err.response?.data?.detail || err.message || '请稍后重试')
          }
        },
      },
    ])
  }

  const openErrorPicker = async () => {
    if (!activeChild) return
    try {
      const entries = await errorBookService.list({ child_id: activeChild.id, limit: 100, offset: 0 })
      setErrorEntries(entries)
      setErrorPickerVisible(true)
    } catch {
      Alert.alert('提示', '无法加载错题列表')
    }
  }

  const toggleErrorSelection = (id: number) => {
    setConnectErrorIds((prev) =>
      prev.includes(id) ? prev.filter((eid) => eid !== id) : [...prev, id]
    )
  }

  // ============ Image Recognition ============

  const handleRecognizeImage = async (source: 'camera' | 'gallery') => {
    if (!activeChild) return

    // Android 13+ requires runtime permission for camera
    if (source === 'camera') {
      try {
        const { PermissionsAndroid } = require('react-native')
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: '相机权限',
            message: '知学需要使用相机拍照来识别知识点',
            buttonNeutral: '稍后再问',
            buttonNegative: '拒绝',
            buttonPositive: '允许',
          }
        )
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('提示', '需要相机权限才能拍照识别')
          return
        }
      } catch {
        // permission request failed, try anyway
      }
    }

    const picker = source === 'camera' ? launchCamera : launchImageLibrary
    picker({ mediaType: 'photo', quality: 0.8 }, async (res: any) => {
      if (res.didCancel) return
      if (res.errorCode) {
        Alert.alert('提示', '无法打开' + (source === 'camera' ? '相机' : '相册'))
        return
      }
      if (!res.assets?.[0]?.uri) return
      setRecognizeBusy(true)
      try {
        const asset = res.assets[0]
        const uploaded = await uploadService.uploadImage(asset.uri, asset.fileName || 'photo.jpg')
        const result = await knowledgeService.recognizeImage(
          uploaded.url,
          filterSubject,
        )
        setRecognizeResults(result.recognized)
        // Initialize selection with all root items (using path "0", "1", etc.)
        const allPaths = new Set<string>()
        const collectPaths = (items: RecognizedPoint[], prefix: string = '') => {
          items.forEach((_, i) => {
            const path = prefix ? `${prefix}-${i}` : String(i)
            allPaths.add(path)
            if (_.children) collectPaths(_.children, path)
          })
        }
        collectPaths(result.recognized)
        setRecognizeSelected(allPaths)
        setRecognizeEdited({})
        setRecognizeFormulas({})
        setRecognizeExpanded(new Set())
        setOperationType('recognize')
      } catch (err: any) {
        Alert.alert('识别失败', err.response?.data?.detail || err.message || '请稍后重试')
      } finally {
        setRecognizeBusy(false)
      }
    })
  }

  // Toggle selection for a node and all its children
  const toggleRecognizeSelect = (path: string) => {
    setRecognizeSelected((prev) => {
      const next = new Set(prev)
      const isSelected = next.has(path)

      // Toggle this node
      if (isSelected) {
        next.delete(path)
      } else {
        next.add(path)
      }

      // Also toggle all descendants
      const toggleDescendants = (items: RecognizedPoint[], currentPath: string) => {
        items.forEach((_, i) => {
          const childPath = `${currentPath}-${i}`
          if (isSelected) {
            next.delete(childPath)
          } else {
            next.add(childPath)
          }
          if (_.children) toggleDescendants(_.children, childPath)
        })
      }

      // Find the item at this path and toggle its children
      const findAndToggle = (items: RecognizedPoint[], currentPath: string, targetPath: string): boolean => {
        if (currentPath === targetPath) {
          if (items) toggleDescendants(items, currentPath)
          return true
        }
        for (let i = 0; i < items.length; i++) {
          const childPath = currentPath ? `${currentPath}-${i}` : String(i)
          if (findAndToggle(items[i].children || [], childPath, targetPath)) {
            return true
          }
        }
        return false
      }

      findAndToggle(recognizeResults, '', path)
      return next
    })
  }

  const updateRecognizeTitle = (path: string, title: string) => {
    setRecognizeEdited((prev) => ({ ...prev, [path]: title }))
  }

  const updateRecognizeFormulas = (path: string, formulas: string[]) => {
    setRecognizeFormulas((prev) => ({ ...prev, [path]: formulas }))
  }

  const toggleRecognizeExpanded = (path: string) => {
    setRecognizeExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  // Recursive function to add recognized points with hierarchy
  const addRecognizedRecursive = async (
    items: RecognizedPoint[],
    parentId: number | null = null,
    prefix: string = ''
  ): Promise<void> => {
    if (!activeChild) return

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const path = prefix ? `${prefix}-${i}` : String(i)

      // Skip if not selected
      if (!recognizeSelected.has(path)) continue

      const title = recognizeEdited[path] || item.title
      const formulas = recognizeFormulas[path] || item.formulas || []

      let createdId: number | null = null

      if (item.is_new) {
        // Create new point
        const result = await knowledgeService.createPoint({
          subject: filterSubject || 'other',
          grade: activeChild.grade || 7,
          title,
          difficulty: 3,
          parent_id: parentId,
          formulas,
        })
        createdId = result.id
      } else if (item.matched_point_id) {
        // Update existing point with formulas if provided
        createdId = item.matched_point_id
        if (formulas.length > 0) {
          try {
            await knowledgeService.updatePoint(createdId, { formulas })
          } catch {
            // Ignore update errors
          }
        }
      }

      // Recursively add children
      if (item.children && createdId) {
        await addRecognizedRecursive(item.children, createdId, path)
      }
    }
  }

  const handleAddRecognized = async () => {
    if (!activeChild) return

    if (recognizeSelected.size === 0) {
      setOperationType(null)
      return
    }

    try {
      await addRecognizedRecursive(recognizeResults)
      setOperationType(null)
      setRecognizeResults([])
      setRecognizeSelected(new Set())
      setRecognizeEdited({})
      setRecognizeFormulas({})
      loadGraph()
    } catch (err: any) {
      Alert.alert('添加失败', err.response?.data?.detail || err.message || '请稍后重试')
    }
  }

  // ============ Export ============

  const handleExport = async () => {
    if (!activeChild) return
    setExportBusy(true)
    try {
      const buffer = await knowledgeService.exportXmind(activeChild.id, filterSubject)

      const fileName = `知识图谱_${activeChild.name}${filterSubject ? '_' + SUBJECTS[filterSubject] : ''}.xmind`
      const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`
      const base64 = arrayBufferToBase64(buffer)
      await RNFS.writeFile(filePath, base64, 'base64')

      await Share.open({
        url: `file://${filePath}`,
        type: 'application/octet-stream',
        filename: fileName,
        title: '导出思维导图',
      })
    } catch (err: any) {
      if (err.message !== 'User did not share') {
        Alert.alert('导出失败', err.response?.data?.detail || err.message || '请稍后重试')
      }
    } finally {
      setExportBusy(false)
    }
  }

  // ============ Node info panel ============

  const nodeInfo = useMemo(() => {
    if (!selectedNode) return null
    const connectedEdges = graph.edges.filter(
      (e) => e.source === selectedNode.id || e.target === selectedNode.id
    )
    // Find child nodes (nodes that have this node as parent)
    const childNodes = graph.nodes.filter(
      (n) => n.parent_id === Number(selectedNode.id)
    )
    return { node: selectedNode, connections: connectedEdges, children: childNodes }
  }, [selectedNode, graph.edges, graph.nodes])

  return (
    <View style={styles.container}>
      {/* Subject filter chips + export */}
      <View style={styles.filterBar}>
        <View style={styles.filterChips}>
          <Chip selected={!filterSubject} onPress={() => setFilterSubject(undefined)} compact style={styles.chip}>
            全部
          </Chip>
          {Object.entries(SUBJECTS).slice(0, 5).map(([key, label]) => (
            <Chip
              key={key}
              selected={filterSubject === key}
              onPress={() => setFilterSubject(filterSubject === key ? undefined : key)}
              compact
              style={styles.chip}
            >
              {label}
            </Chip>
          ))}
        </View>
        <IconButton
          icon="download"
          size={20}
          onPress={handleExport}
          loading={exportBusy}
          disabled={exportBusy}
          iconColor="#fff"
        />
      </View>

      {/* Force graph */}
      <ForceGraph
        nodes={graph.nodes}
        edges={graph.edges}
        focusedNodeId={focusedId}
        onNodePress={handleNodePress}
        onNodeLongPress={handleNodeLongPress}
        onCanvasPress={handleCanvasPress}
      />

      {/* Selected node info panel */}
      {nodeInfo && (
        <Card style={styles.infoPanel}>
          <Card.Content>
            <View style={styles.infoPanelHeader}>
              <Text variant="titleMedium" style={{ flex: 1 }}>{nodeInfo.node.label}</Text>
              <IconButton icon="close" size={18} onPress={() => { setFocusedId(null); setSelectedNode(null) }} />
            </View>
            <View style={styles.infoRow}>
              <Chip compact>{SUBJECTS[nodeInfo.node.subject] || nodeInfo.node.subject}</Chip>
              <Text style={styles.infoText}>难度 {nodeInfo.node.difficulty}/5</Text>
              <Text style={styles.infoText}>连接 {nodeInfo.connections.length}</Text>
              {nodeInfo.node.error_count > 0 && (
                <TouchableOpacity onPress={() => loadNodeErrors(Number(nodeInfo.node.id))}>
                  <Chip compact textStyle={{ color: '#f59e0b' }} icon="book-alert">错题 {nodeInfo.node.error_count}</Chip>
                </TouchableOpacity>
              )}
            </View>
            {nodeInfo.node.content && (
              <View style={styles.contentRow}>
                <Text style={styles.contentLabel}>感悟</Text>
                <Text style={styles.contentText}>{nodeInfo.node.content}</Text>
              </View>
            )}
            {/* Formulas display */}
            {nodeInfo.node.formulas && nodeInfo.node.formulas.length > 0 && (
              <View style={styles.formulasDisplay}>
                <Text style={styles.formulasDisplayLabel}>相关公式</Text>
                {nodeInfo.node.formulas.map((formula, idx) => (
                  <Text key={idx} style={styles.formulaDisplayText}>{formula}</Text>
                ))}
              </View>
            )}
            <View style={styles.masteryRow}>
              <Text style={styles.infoText}>掌握度</Text>
              <ProgressBar
                progress={nodeInfo.node.mastery_level / 5}
                color={nodeInfo.node.mastery_level >= 4 ? colors.success : colors.primary}
                style={styles.masteryBar}
              />
              <Text style={styles.infoText}>{nodeInfo.node.mastery_level}/5</Text>
            </View>

            {/* Children nodes list */}
            {nodeInfo.children.length > 0 && (
              <View style={styles.childrenSection}>
                <Text style={styles.sectionLabel}>子知识点 ({nodeInfo.children.length})</Text>
                {nodeInfo.children.map((child) => (
                  <TouchableOpacity
                    key={child.id}
                    style={styles.childItem}
                    onPress={() => {
                      setSelectedNode(child)
                      setFocusedId(child.id)
                    }}
                  >
                    <View style={styles.childRow}>
                      <View style={[styles.childDot, { backgroundColor: SUBJECT_COLORS[child.subject] || colors.primary }]} />
                      <Text style={styles.childText}>{child.label}</Text>
                      <Chip compact style={styles.childChip}>{SUBJECTS[child.subject] || child.subject}</Chip>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Connection descriptions & errors */}
            {nodeInfo.connections.length > 0 && (
              <View style={styles.connectionSection}>
                {nodeInfo.connections.map((edge) => {
                  const otherId = edge.source === selectedNode?.id ? edge.target : edge.source
                  const otherNode = graph.nodes.find((n) => n.id === otherId)
                  const relLabel = { prerequisite: '前置', extension: '拓展', parallel: '平行', parent_child: '父子' }[edge.relation_type] || edge.relation_type
                  return (
                    <View key={edge.id} style={styles.connectionItem}>
                      <View style={styles.connectionRow}>
                        <Text style={styles.connectionText}>
                          {relLabel} → {otherNode?.label || otherId}
                        </Text>
                        <TouchableOpacity
                          onPress={() => handleDisconnect(edge.id)}
                          style={styles.disconnectButton}
                        >
                          <Text style={styles.disconnectText}>断开</Text>
                        </TouchableOpacity>
                      </View>
                      {edge.description && (
                        <Text style={styles.connectionDesc}>{edge.description}</Text>
                      )}
                      {edge.linked_error_book_ids && edge.linked_error_book_ids.length > 0 && (
                        <Text style={styles.connectionError}>关联错题 #{edge.linked_error_book_ids.join(', #')}</Text>
                      )}
                    </View>
                  )
                })}
              </View>
            )}

            {/* Actions */}
            <View style={styles.infoActions}>
              <Button compact mode="text" icon="pencil" onPress={openEdit}>编辑</Button>
              <Button compact mode="text" icon="plus" onPress={openCreate}>子节点</Button>
              <Button compact mode="text" icon="link" onPress={openConnect}>连接</Button>
              <Button compact mode="text" icon="delete" textColor={colors.danger} onPress={handleDelete}>删除</Button>
            </View>
          </Card.Content>
        </Card>
      )}

      {/* FAB Group */}
      <FAB.Group
        open={fabOpen}
        visible
        icon={fabOpen ? 'close' : 'plus'}
        actions={[
          { icon: 'plus', label: '创建知识点', onPress: () => { setSelectedNode(null); openCreate() } },
          { icon: 'camera', label: '拍照识别', onPress: () => handleRecognizeImage('camera') },
          { icon: 'image', label: '从相册识别', onPress: () => handleRecognizeImage('gallery') },
          { icon: 'download', label: '导出思维导图', onPress: handleExport },
        ]}
        onStateChange={({ open }) => setFabOpen(open)}
        fabStyle={{ backgroundColor: colors.primary }}
        color="#fff"
      />

      {/* ============ Create / Edit Modal ============ */}
      <Portal>
        <Modal
          visible={operationType === 'create' || operationType === 'edit'}
          onDismiss={() => setOperationType(null)}
          contentContainerStyle={styles.modalScroll}
        >
          <ScrollView
            style={styles.modalScrollView}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
              <View style={{ flex: 1 }}>
                <Text variant="titleMedium" style={styles.modalTitle}>
                {operationType === 'edit'
                  ? `编辑: ${selectedNode?.label}`
                  : selectedNode
                    ? `创建子知识点 (父: ${selectedNode.label})`
                    : '创建知识点'}
              </Text>
              <TextInput
                label="知识点名称"
                value={formTitle}
                onChangeText={setFormTitle}
                mode="outlined"
                style={styles.input}
              />
              <View style={styles.formRow}>
                {['math', 'chinese', 'english', 'physics'].map((s) => (
                  <Chip key={s} selected={formSubject === s} onPress={() => setFormSubject(s)} compact style={styles.chip}>
                    {SUBJECTS[s]}
                  </Chip>
                ))}
              </View>
              <View style={styles.formRow}>
                <Text style={styles.infoText}>难度: </Text>
                {[1, 2, 3, 4, 5].map((d) => (
                  <Chip key={d} selected={formDifficulty === d} onPress={() => setFormDifficulty(d)} compact style={styles.chip}>
                    {d}
                  </Chip>
                ))}
              </View>
              {operationType === 'edit' && (
                <>
                  <TextInput
                    label="感悟（选填）"
                    value={formContent}
                    onChangeText={setFormContent}
                    mode="outlined"
                    multiline
                    numberOfLines={3}
                    style={styles.input}
                    placeholder="记录你对这个知识点的理解..."
                  />
                  {/* Formulas section */}
                  <View style={styles.formulasSection}>
                    <Text style={styles.formulasSectionTitle}>相关公式</Text>
                    {formFormulas.map((formula, idx) => (
                      <FormulaInput
                        key={idx}
                        value={formula}
                        onChangeText={(text) => {
                          const newFormulas = [...formFormulas]
                          newFormulas[idx] = text
                          setFormFormulas(newFormulas)
                        }}
                        label={`公式 ${idx + 1}`}
                        onDelete={() => setFormFormulas(formFormulas.filter((_, i) => i !== idx))}
                      />
                    ))}
                    <Button
                      mode="outlined"
                      onPress={() => setFormFormulas([...formFormulas, ''])}
                      style={styles.addFormulaBtn}
                    >
                      + 添加公式
                    </Button>
                  </View>
                </>
              )}
              <Button mode="contained" onPress={handleSave} buttonColor={colors.primary} style={styles.submitBtn}>
                {operationType === 'edit' ? '保存' : '创建'}
              </Button>
              </View>
            </TouchableWithoutFeedback>
          </ScrollView>
        </Modal>
      </Portal>

      {/* ============ Connect Modal ============ */}
      <Portal>
        <Modal
          visible={operationType === 'connect'}
          onDismiss={() => setOperationType(null)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>
            建立连接 (从: {selectedNode?.label})
          </Text>
          <TextInput
            label="目标知识点名称或ID"
            value={connectTarget}
            onChangeText={setConnectTarget}
            mode="outlined"
            style={styles.input}
          />
          <View style={styles.formRow}>
            {(['prerequisite', 'extension', 'parallel'] as const).map((t) => (
              <Chip
                key={t}
                selected={connectType === t}
                onPress={() => setConnectType(t)}
                compact
                style={styles.chip}
              >
                {{ prerequisite: '前置', extension: '拓展', parallel: '平行' }[t]}
              </Chip>
            ))}
          </View>
          <TextInput
            label="感悟 / 说明（选填）"
            value={connectDescription}
            onChangeText={setConnectDescription}
            mode="outlined"
            multiline
            numberOfLines={2}
            style={styles.input}
          />
          <View style={styles.errorLinkRow}>
            <Text style={styles.infoText}>
              {connectErrorIds.length > 0 ? `已关联 ${connectErrorIds.length} 道错题` : '未关联错题'}
            </Text>
            <Button compact mode="outlined" onPress={openErrorPicker}>
              关联错题
            </Button>
          </View>
          <Button mode="contained" onPress={handleConnect} buttonColor={colors.primary} style={styles.submitBtn}>
            连接
          </Button>
        </Modal>
      </Portal>

      {/* ============ Recognize Results Modal ============ */}
      <Portal>
        <Modal
          visible={operationType === 'recognize'}
          onDismiss={() => setOperationType(null)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>识别结果</Text>
          {recognizeBusy ? (
            <Text style={styles.emptyText}>正在识别中...</Text>
          ) : recognizeResults.length === 0 ? (
            <Text style={styles.emptyText}>未识别到知识点</Text>
          ) : (
            <ScrollView
              style={styles.recognizeList}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
                <View style={{ flex: 1 }}>
                  {renderRecognizeTree(recognizeResults)}
                </View>
              </TouchableWithoutFeedback>
            </ScrollView>
          )}
          <View style={styles.modalActions}>
            <Button onPress={() => setOperationType(null)}>取消</Button>
            <Button mode="contained" onPress={handleAddRecognized} buttonColor={colors.primary} disabled={recognizeBusy}>
              添加选中
            </Button>
          </View>
        </Modal>
      </Portal>

      {/* ============ Error Book Picker Modal ============ */}
      <Portal>
        <Modal
          visible={errorPickerVisible}
          onDismiss={() => setErrorPickerVisible(false)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择关联错题</Text>
          <ScrollView style={styles.errorList}>
            {errorEntries.length === 0 ? (
              <Text style={styles.emptyText}>暂无错题</Text>
            ) : (
              errorEntries.map((entry) => (
                <TouchableOpacity
                  key={entry.id}
                  style={[styles.errorItem, connectErrorIds.includes(entry.id) && styles.errorItemSelected]}
                  onPress={() => toggleErrorSelection(entry.id)}
                >
                  <Checkbox
                    status={connectErrorIds.includes(entry.id) ? 'checked' : 'unchecked'}
                    onPress={() => toggleErrorSelection(entry.id)}
                  />
                  <View style={styles.errorItemContent}>
                    <Text numberOfLines={1} style={styles.errorItemText}>
                      {entry.problem_content || '(图片题目)'}
                    </Text>
                    <Text style={styles.infoText}>
                      {entry.subject ? SUBJECTS[entry.subject] || entry.subject : ''} · #{entry.id}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setErrorPickerVisible(false)}>
              确定 ({connectErrorIds.length})
            </Button>
          </View>
        </Modal>
      </Portal>

      {/* ============ Node Errors Modal ============ */}
      <Portal>
        <Modal
          visible={nodeErrorsVisible}
          onDismiss={() => setNodeErrorsVisible(false)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>
            关联错题 ({nodeErrors.length})
          </Text>
          <ScrollView style={styles.errorList}>
            {nodeErrors.length === 0 ? (
              <Text style={styles.emptyText}>暂无关联错题</Text>
            ) : (
              nodeErrors.map((err) => (
                <TouchableOpacity
                  key={err.id}
                  style={styles.errorItem}
                  onPress={() => {
                    setNodeErrorsVisible(false)
                    // Navigate to ErrorDetail — need to fetch full entry first
                    navigation.navigate('ErrorBookTab', {
                      screen: 'ErrorDetail',
                      params: { entry: { id: err.id, problem_content: err.problem_content, subject: err.subject, status: err.status } },
                    })
                  }}
                >
                  <View style={styles.errorItemContent}>
                    <Text numberOfLines={2} style={styles.errorItemText}>
                      {err.problem_content || '(图片题目)'}
                    </Text>
                    <View style={styles.errorItemMeta}>
                      {err.subject && <Chip compact textStyle={{ fontSize: 10 }}>{SUBJECTS[err.subject] || err.subject}</Chip>}
                      <Text style={styles.infoText}>#{err.id}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setNodeErrorsVisible(false)}>关闭</Button>
          </View>
        </Modal>
      </Portal>

      {/* Legend */}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#f59e0b' }]} />
          <Text style={styles.legendText}>前置</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#6366f1' }]} />
          <Text style={styles.legendText}>拓展</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#10b981' }]} />
          <Text style={styles.legendText}>平行</Text>
        </View>
      </View>
    </View>
  )
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a1a' },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10,10,26,0.95)',
    zIndex: 10,
    paddingRight: spacing.xs,
  },
  filterChips: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    padding: spacing.md,
  },
  chip: { marginBottom: 2 },
  infoPanel: {
    position: 'absolute',
    bottom: 100,
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 12,
    elevation: 6,
    maxHeight: 320,
  },
  infoPanelHeader: { flexDirection: 'row', alignItems: 'center' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  infoText: { fontSize: 12, color: colors.textSecondary },
  masteryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  masteryBar: { flex: 1, height: 6, borderRadius: 3 },
  connectionSection: { marginTop: spacing.sm },
  childrenSection: { marginTop: spacing.sm, marginBottom: spacing.sm },
  sectionLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.xs },
  childItem: { paddingVertical: 4 },
  childRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  childDot: { width: 8, height: 8, borderRadius: 4 },
  childText: { fontSize: 12, color: colors.textPrimary, flex: 1 },
  childChip: { backgroundColor: 'transparent' },
  connectionItem: { paddingVertical: 4 },
  connectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  connectionText: { fontSize: 12, color: colors.textPrimary, flex: 1 },
  connectionDesc: { fontSize: 11, color: colors.textSecondary, fontStyle: 'italic', marginTop: 1 },
  connectionError: { fontSize: 11, color: '#f59e0b', marginTop: 1 },
  disconnectButton: { paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 },
  disconnectText: { fontSize: 11, color: '#ef4444' },
  infoActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' },
  modal: { backgroundColor: colors.surface, margin: 20, padding: 20, borderRadius: 12 },
  modalScroll: { backgroundColor: colors.surface, margin: 20, borderRadius: 12, maxHeight: '80%' },
  modalScrollView: { padding: 20 },
  modalWide: { backgroundColor: colors.surface, margin: 16, padding: 16, borderRadius: 12, maxHeight: '80%' },
  modalTitle: { marginBottom: spacing.lg },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.md },
  input: { marginBottom: spacing.md },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  submitBtn: { marginTop: spacing.sm },
  errorLinkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  emptyText: { color: colors.textSecondary, textAlign: 'center', paddingVertical: spacing.lg },
  recognizeList: { maxHeight: 400 },
  recognizeItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, gap: spacing.sm },
  recognizeContent: { flex: 1 },
  recognizeInput: { fontSize: 14 },
  recognizeMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  errorList: { maxHeight: 400 },
  errorItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, gap: spacing.sm, borderRadius: 8, paddingHorizontal: spacing.xs },
  errorItemSelected: { backgroundColor: 'rgba(99,102,241,0.1)' },
  errorItemContent: { flex: 1 },
  errorItemText: { fontSize: 13, color: colors.textPrimary },
  errorItemMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  contentRow: { marginTop: spacing.sm, paddingVertical: spacing.xs },
  contentLabel: { fontSize: 11, color: colors.textSecondary, marginBottom: 2 },
  contentText: { fontSize: 13, color: colors.textPrimary, lineHeight: 18, fontStyle: 'italic' },
  formulasDisplay: { marginTop: spacing.sm, paddingVertical: spacing.xs },
  formulasDisplayLabel: { fontSize: 11, color: colors.textSecondary, marginBottom: 4 },
  formulaDisplayText: { fontSize: 14, color: colors.textPrimary, lineHeight: 20, fontFamily: 'monospace', marginBottom: 2 },
  formulasSection: { marginTop: spacing.sm, width: '100%' },
  formulasSectionTitle: { fontSize: 14, color: colors.textSecondary, marginBottom: spacing.sm },
  addFormulaBtn: { marginTop: spacing.xs },
  recognizeRow: { flexDirection: 'row', alignItems: 'center' },
  expandButton: { margin: 0, marginRight: 4 },
  formulaSection: { marginTop: spacing.sm, paddingLeft: spacing.md },
  formulaLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: 4 },
  formulaRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  legend: {
    position: 'absolute',
    top: 60,
    right: spacing.md,
    flexDirection: 'column',
    gap: 4,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 10, color: '#9ca3af' },
})
