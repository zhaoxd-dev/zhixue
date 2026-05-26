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
  const [filterSubject, setFilterSubject] = useState<string | undefined>('math')
  const [filterGrade, setFilterGrade] = useState<number | undefined>(activeChild?.grade)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [operationType, setOperationType] = useState<OperationType>(null)
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null)
  const [fabOpen, setFabOpen] = useState(false)

  // Focus mode state for hierarchical browsing
  const [focusMode, setFocusMode] = useState<'root' | 'node'>('root')
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null)
  const [visibleDepth, setVisibleDepth] = useState(2)
  const [focusHistory, setFocusHistory] = useState<string[]>([])

  // Error list for selected node
  const [nodeErrors, setNodeErrors] = useState<ErrorBookBrief[]>([])
  const [nodeErrorsVisible, setNodeErrorsVisible] = useState(false)

  // Edit form: add content (感悟)
  const [formContent, setFormContent] = useState('')

  // Create / Edit form state
  const [formTitle, setFormTitle] = useState('')
  const [formSubject, setFormSubject] = useState('math')
  const [formGrade, setFormGrade] = useState<number>(7)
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

  // Recognize children from image state
  const [recognizeChildrenModalVisible, setRecognizeChildrenModalVisible] = useState(false)
  const [recognizedChildren, setRecognizedChildren] = useState<RecognizedPoint[]>([])
  const [recognizedChildrenSelected, setRecognizedChildrenSelected] = useState<Set<number>>(new Set())
  const [recognizedChildrenEdited, setRecognizedChildrenEdited] = useState<Record<number, string>>({})
  const [recognizeChildrenBusy, setRecognizeChildrenBusy] = useState(false)
  const [recognizeChildrenParent, setRecognizeChildrenParent] = useState<GraphNode | null>(null)

  // Create/Edit form state with formulas
  const [formFormulas, setFormFormulas] = useState<string[]>([])

  // Parent selection state for creating knowledge points
  const [formParentId, setFormParentId] = useState<number | null>(null)
  const [formParentSearch, setFormParentSearch] = useState('')
  const [parentSearchResults, setParentSearchResults] = useState<GraphNode[]>([])
  const [showParentPicker, setShowParentPicker] = useState(false)

  // Error book picker state
  const [errorEntries, setErrorEntries] = useState<ErrorBookItem[]>([])
  const [errorPickerVisible, setErrorPickerVisible] = useState(false)

  // Grade picker state
  const [gradePickerVisible, setGradePickerVisible] = useState(false)
  const [subjectPickerVisible, setSubjectPickerVisible] = useState(false)

  // Export busy state
  const [exportBusy, setExportBusy] = useState(false)

  const loadGraph = useCallback(async () => {
    if (!activeChild) return null
    const data = await knowledgeService.getGraph(activeChild.id, {
      subject: filterSubject,
      grade: filterGrade,
    })
    setGraph(data)

    // 如果当前有选中的节点，更新 selectedNode 为新的节点对象
    // 这样 info panel 和徽章都会自动刷新
    // 注意：这里使用函数式更新，避免依赖 selectedNode
    setSelectedNode(prevNode => {
      if (prevNode) {
        const updatedNode = data.nodes.find(n => n.id === prevNode.id)
        return updatedNode || prevNode
      }
      return prevNode
    })

    return data
  }, [activeChild?.id, activeChild?.grade, filterSubject, filterGrade])

  // Compute visible nodes based on focus mode
  const visibleGraph = useMemo(() => {
    if (focusMode === 'root') {
      // Root view: show only top-level nodes (no parent) and their connections
      const rootNodes = graph.nodes.filter(n => n.parent_id === null || n.parent_id === undefined)
      const rootNodeIds = new Set(rootNodes.map(n => n.id))

      // Include connections between root nodes
      const visibleEdges = graph.edges.filter(e =>
        rootNodeIds.has(e.source) && rootNodeIds.has(e.target)
      )

      return { nodes: rootNodes, edges: visibleEdges }
    } else if (focusNodeId) {
      // Focus view: show focus node + children + related connections
      const visibleIds = new Set<string>()

      // Add focus node
      visibleIds.add(focusNodeId)

      // Recursively add children to specified depth
      const addChildren = (parentId: string, depth: number) => {
        if (depth >= visibleDepth) return

        const children = graph.nodes.filter(n => n.parent_id === Number(parentId))
        children.forEach(child => {
          visibleIds.add(child.id)
          addChildren(child.id, depth + 1)
        })
      }
      addChildren(focusNodeId, 0)

      // Add nodes connected to visible nodes
      const connectedIds = new Set<string>()
      graph.edges.forEach(edge => {
        if (visibleIds.has(edge.source) || visibleIds.has(edge.target)) {
          connectedIds.add(edge.source)
          connectedIds.add(edge.target)
        }
      })

      // Merge visible and connected nodes
      const allVisibleIds = new Set([...visibleIds, ...connectedIds])

      // Filter nodes and edges
      const nodes = graph.nodes.filter(n => allVisibleIds.has(n.id))
      const edges = graph.edges.filter(e =>
        allVisibleIds.has(e.source) && allVisibleIds.has(e.target)
      )

      return { nodes, edges }
    }
    return graph
  }, [graph.nodes, graph.edges, focusMode, focusNodeId, visibleDepth])

  useFocusEffect(useCallback(() => { loadGraph() }, [loadGraph]))

  // Update default grade when activeChild changes
  useEffect(() => {
    if (activeChild?.grade && filterGrade === undefined) {
      setFilterGrade(activeChild.grade)
    }
  }, [activeChild?.id, activeChild?.grade])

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

  // Tap → show info panel; if node has children, enter focus mode
  const handleNodePress = (nodeId: string) => {
    const node = graph.nodes.find((n) => n.id === nodeId) || null

    if (node && node.children_count > 0) {
      // Clicking a parent node (with children) enters focus mode
      enterFocusMode(nodeId)
    } else {
      // Leaf node - just show info panel
      setFocusedId(null)
      if (selectedNode?.id === nodeId) {
        setSelectedNode(null)
      } else {
        setSelectedNode(node)
      }
    }
  }

  // Long press → edit parent nodes (with children), otherwise highlight
  const handleNodeLongPress = (nodeId: string) => {
    const node = graph.nodes.find((n) => n.id === nodeId)
    if (node && node.children_count > 0) {
      // Long press parent node → open edit
      setSelectedNode(node)
      openEdit()
    } else {
      // Long press leaf node → highlight
      if (focusedId === nodeId) {
        setFocusedId(null)
      } else {
        setFocusedId(nodeId)
      }
    }
  }

  // Tap on empty canvas → clear both highlight and info panel
  const handleCanvasPress = () => {
    setFocusedId(null)
    setSelectedNode(null)
  }

  // Focus mode navigation functions
  const enterFocusMode = (nodeId: string) => {
    if (focusNodeId) {
      setFocusHistory(prev => [...prev, focusNodeId])
    }
    setFocusNodeId(nodeId)
    setFocusMode('node')
    setFocusedId(nodeId)
    setSelectedNode(null)
  }

  const exitToRoot = () => {
    setFocusMode('root')
    setFocusNodeId(null)
    setFocusHistory([])
    setFocusedId(null)
    setSelectedNode(null)
  }

  const goBack = () => {
    if (focusHistory.length > 0) {
      const prevNodeId = focusHistory[focusHistory.length - 1]
      setFocusHistory(prev => prev.slice(0, -1))
      setFocusNodeId(prevNodeId)
      setFocusedId(prevNodeId)
    } else {
      exitToRoot()
    }
    setSelectedNode(null)
  }

  const getFocusNodeLabel = () => {
    if (!focusNodeId) return ''
    const node = graph.nodes.find(n => n.id === focusNodeId)
    return node?.label || ''
  }

  // ============ Create / Edit ============

  const openCreate = () => {
    setOperationType('create')
    setFormTitle('')
    setFormSubject('math')
    setFormGrade(filterGrade || activeChild?.grade || 7)
    setFormDifficulty(3)
    setFormFormulas([])
    // Default parent: if a node is selected, use it as parent; otherwise null (top-level)
    setFormParentId(selectedNode ? Number(selectedNode.id) : null)
    setFormParentSearch('')
    setParentSearchResults([])
    setShowParentPicker(false)
  }

  // Search for parent nodes
  const searchParentNodes = useCallback((query: string) => {
    if (!query.trim()) {
      setParentSearchResults([])
      return
    }
    const results = graph.nodes
      .filter(n => n.label.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 10)
    setParentSearchResults(results)
  }, [graph.nodes])

  // Get node label by ID
  const getNodeLabel = (id: number | null): string => {
    if (id === null) return ''
    const node = graph.nodes.find(n => Number(n.id) === id)
    return node?.label || '未知节点'
  }

  // Get node path (hierarchy) for display
  const getNodePath = (node: GraphNode): string => {
    const path: string[] = [node.label]
    let current: GraphNode | undefined = node
    while (current?.parent_id) {
      const parent = graph.nodes.find(n => Number(n.id) === current!.parent_id)
      if (!parent) break
      path.unshift(parent.label)
      current = parent
    }
    return path.join(' > ')
  }

  const openEdit = () => {
    if (!selectedNode) return
    setOperationType('edit')
    setFormTitle(selectedNode.label)
    setFormSubject(selectedNode.subject)
    setFormGrade(selectedNode.grade)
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
          grade: formGrade,
          content: formContent.trim() || undefined,
          formulas: formFormulas.filter(f => f.trim()),
        })
      } else {
        await knowledgeService.createPoint({
          subject: formSubject,
          grade: formGrade,
          title: formTitle.trim(),
          difficulty: formDifficulty,
          parent_id: formParentId ?? undefined, // null means top-level
          formulas: formFormulas.filter(f => f.trim()),
        })
      }
      setFormTitle('')
      setFormFormulas([])
      setFormParentId(null)
      setOperationType(null)

      // loadGraph 会自动刷新 selectedNode，不需要额外处理
      await loadGraph()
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
          parent_id: parentId ?? undefined,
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

  // ============ Recognize Children from Image ============

  const openRecognizeChildren = (parentNode: GraphNode) => {
    setRecognizeChildrenParent(parentNode)
    setRecognizedChildren([])
    setRecognizedChildrenSelected(new Set())
    setRecognizedChildrenEdited({})
    setRecognizeChildrenModalVisible(true)
  }

  const handleRecognizeChildrenImage = async (source: 'camera' | 'library') => {
    if (!recognizeChildrenParent) return

    if (Platform.OS === 'android') {
      try {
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

      setRecognizeChildrenBusy(true)
      try {
        const asset = res.assets[0]
        const result = await knowledgeService.recognizeChildrenFromImage(
          Number(recognizeChildrenParent.id),
          asset.uri
        )
        setRecognizedChildren(result.recognized)
        // 扁平化所有节点并默认全选
        const flattenAndSelect = (items: RecognizedPoint[], startIndex: number = 0): number[] => {
          const indices: number[] = []
          let currentIndex = startIndex
          for (const item of items) {
            indices.push(currentIndex)
            if (item.children && item.children.length > 0) {
              const childIndices = flattenAndSelect(item.children, currentIndex + 1)
              indices.push(...childIndices)
            }
            currentIndex += 1 + (item.children?.length || 0)
          }
          return indices
        }
        const allIndices = flattenAndSelect(result.recognized)
        setRecognizedChildrenSelected(new Set(allIndices))
        setRecognizedChildrenEdited({})
      } catch (err: any) {
        Alert.alert('识别失败', err.response?.data?.detail || err.message || '请稍后重试')
      } finally {
        setRecognizeChildrenBusy(false)
      }
    })
  }

  const toggleRecognizedChildSelect = (index: number) => {
    setRecognizedChildrenSelected((prev) => {
      const next = new Set(prev)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const updateRecognizedChildTitle = (index: number, title: string) => {
    setRecognizedChildrenEdited((prev) => ({ ...prev, [index]: title }))
  }

  const handleCreateRecognizedChildren = async () => {
    if (!recognizeChildrenParent || recognizedChildrenSelected.size === 0) {
      setRecognizeChildrenModalVisible(false)
      return
    }

    try {
      // 递归构建选中项的层级结构
      const buildHierarchy = (items: RecognizedPoint[], startIndex: number = 0): { index: number; item: RecognizedPoint; children: any[] }[] => {
        const result: { index: number; item: RecognizedPoint; children: any[] }[] = []
        let currentIndex = startIndex
        for (const item of items) {
          const isSelected = recognizedChildrenSelected.has(currentIndex)
          const children: any[] = []

          // 递归处理子节点
          if (item.children && item.children.length > 0) {
            const childResults = buildHierarchy(item.children, currentIndex + 1)
            // 只包含被选中的子节点
            children.push(...childResults.filter(c => recognizedChildrenSelected.has(c.index) || c.children.length > 0))
          }

          // 如果当前节点被选中，或者它有被选中的子节点，则包含它
          if (isSelected || children.length > 0) {
            result.push({ index: currentIndex, item, children })
          }

          currentIndex += 1 + (item.children?.length || 0)
        }
        return result
      }

      // 构建顶层选中项的层级结构
      const hierarchy = buildHierarchy(recognizedChildren)

      // 只保留被选中的顶层节点（或者包含被选中子节点的节点）
      const selectedHierarchy = hierarchy.filter(h => recognizedChildrenSelected.has(h.index) || h.children.length > 0)

      // 转换为 API 需要的格式，保持层级
      const buildApiData = (nodes: typeof selectedHierarchy): any[] => {
        return nodes.map(({ index, item, children }) => ({
          title: recognizedChildrenEdited[index] || item.title,
          formulas: item.formulas || [],
          children: children.length > 0 ? buildApiData(children) : undefined,
        }))
      }

      const selectedChildren = buildApiData(selectedHierarchy)

      await knowledgeService.batchCreateChildren(
        Number(recognizeChildrenParent.id),
        selectedChildren
      )

      setRecognizeChildrenModalVisible(false)
      setRecognizedChildren([])
      setRecognizedChildrenSelected(new Set())
      setRecognizedChildrenEdited({})
      setRecognizeChildrenParent(null)

      // loadGraph 会自动刷新 selectedNode，不需要额外处理
      await loadGraph()

      Alert.alert('成功', `已添加 ${selectedChildren.length} 个子知识点`)
    } catch (err: any) {
      Alert.alert('创建失败', err.response?.data?.detail || err.message || '请稍后重试')
    }
  }

  // ============ Export ============

  const handleExport = async () => {
    if (!activeChild) return
    setExportBusy(true)
    try {
      const buffer = await knowledgeService.exportXmind(activeChild.id, filterSubject, filterGrade)

      const fileName = `知识图谱_${activeChild.name}${filterSubject ? '_' + SUBJECTS[filterSubject] : ''}${filterGrade ? `_${GRADE_LABELS[filterGrade]}` : ''}.xmind`
      const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`
      const base64 = arrayBufferToBase64(buffer)
      await RNFS.writeFile(filePath, base64, 'base64')

      await Share.open({
        url: `file://${filePath}`,
        type: 'application/zip',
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

  const handleExportPdf = async () => {
    if (!activeChild) return
    setExportBusy(true)
    try {
      const buffer = await knowledgeService.exportPdf(activeChild.id, filterSubject, filterGrade)

      const fileName = `知识图谱_${activeChild.name}${filterSubject ? '_' + SUBJECTS[filterSubject] : ''}${filterGrade ? `_${GRADE_LABELS[filterGrade]}` : ''}.pdf`
      const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`
      const base64 = arrayBufferToBase64(buffer)
      await RNFS.writeFile(filePath, base64, 'base64')

      await Share.open({
        url: `file://${filePath}`,
        type: 'application/pdf',
        filename: fileName,
        title: '导出PDF',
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
      {/* Focus mode navigation bar */}
      <View style={styles.focusBar}>
        {focusMode === 'root' ? (
          <View style={styles.focusBarContent}>
            <Chip compact style={styles.focusChip} icon="sitemap">
              根视图
            </Chip>
            <Text style={styles.focusText}>全部顶层知识点</Text>
          </View>
        ) : (
          <View style={styles.focusBarContent}>
            <IconButton
              icon="arrow-left"
              size={20}
              onPress={goBack}
              iconColor="#fff"
            />
            <Chip compact style={styles.focusChip} icon="target">
              {getFocusNodeLabel()}
            </Chip>
            <Button
              compact
              mode="text"
              onPress={exitToRoot}
              textColor="#fff"
            >
              返回根视图
            </Button>
          </View>
        )}
        {/* Depth selector (only in focus mode) */}
        {focusMode === 'node' && (
          <View style={styles.depthSelector}>
            <Text style={styles.depthLabel}>深度:</Text>
            {[1, 2, 3].map((d) => (
              <TouchableOpacity
                key={d}
                style={[
                  styles.depthButton,
                  visibleDepth === d && styles.depthButtonActive,
                ]}
                onPress={() => setVisibleDepth(d)}
              >
                <Text style={[
                  styles.depthButtonText,
                  visibleDepth === d && styles.depthButtonTextActive,
                ]}>
                  {d}层
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Subject + Grade selectors + export */}
      <View style={styles.filterBar}>
        <TouchableOpacity onPress={() => setSubjectPickerVisible(true)}>
          <Chip compact style={styles.chip} icon="book-open-variant">
            {filterSubject ? SUBJECTS[filterSubject] || filterSubject : '科目'}
          </Chip>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setGradePickerVisible(true)}>
          <Chip compact style={styles.chip} icon="school">
            {filterGrade !== undefined ? GRADE_LABELS[filterGrade] : '年级'}
          </Chip>
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <IconButton
          icon="file-pdf-box"
          size={20}
          onPress={handleExportPdf}
          loading={exportBusy}
          disabled={exportBusy}
          iconColor="#fff"
        />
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
        nodes={visibleGraph.nodes}
        edges={visibleGraph.edges}
        focusedNodeId={focusedId}
        focusNodeId={focusNodeId}
        visibleDepth={visibleDepth}
        filterGrade={filterGrade}
        filterSubject={filterSubject}
        onNodePress={handleNodePress}
        onNodeLongPress={handleNodeLongPress}
        onCanvasPress={handleCanvasPress}
      />

      {/* Selected node info panel */}
      {nodeInfo && (
        <View style={styles.infoPanel}>
            <View style={styles.infoPanelHeader}>
              <Text variant="titleMedium" numberOfLines={2} style={{ flex: 1, marginRight: spacing.xs }}>{nodeInfo.node.label}</Text>
              <IconButton icon="close" size={20} onPress={() => { setFocusedId(null); setSelectedNode(null) }} />
            </View>
          <ScrollView style={styles.infoPanelScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.infoPanelInner}>
              <View style={styles.infoRow}>
                <Chip compact>{SUBJECTS[nodeInfo.node.subject] || nodeInfo.node.subject}</Chip>
                <Chip compact>{GRADE_LABELS[nodeInfo.node.grade] || `年级${nodeInfo.node.grade}`}</Chip>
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
                <Button compact mode="text" icon="camera" onPress={() => openRecognizeChildren(selectedNode)}>识别</Button>
                <Button compact mode="text" icon="link" onPress={openConnect}>连接</Button>
                <Button compact mode="text" icon="delete" textColor={colors.danger} onPress={handleDelete}>删除</Button>
              </View>
          </ScrollView>
        </View>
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
          { icon: 'file-pdf-box', label: '导出PDF', onPress: handleExportPdf },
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
                  : '创建知识点'}
              </Text>
              <TextInput
                label="知识点名称"
                value={formTitle}
                onChangeText={setFormTitle}
                mode="outlined"
                style={styles.input}
              />

              {/* Parent selection (only for create mode) */}
              {operationType === 'create' && (
                <View style={styles.parentSection}>
                  <Text style={styles.sectionLabel}>父节点</Text>

                  {/* Option 1: Top-level node */}
                  <TouchableOpacity
                    style={styles.parentOption}
                    onPress={() => setFormParentId(null)}
                  >
                    <View style={[styles.radioButton, formParentId === null && styles.radioButtonActive]}>
                      {formParentId === null && <View style={styles.radioButtonInner} />}
                    </View>
                    <Text style={styles.parentOptionText}>作为顶层知识点（无父节点）</Text>
                  </TouchableOpacity>

                  {/* Option 2: Currently selected node */}
                  {selectedNode && (
                    <TouchableOpacity
                      style={styles.parentOption}
                      onPress={() => setFormParentId(Number(selectedNode.id))}
                    >
                      <View style={[styles.radioButton, formParentId === Number(selectedNode.id) && styles.radioButtonActive]}>
                        {formParentId === Number(selectedNode.id) && <View style={styles.radioButtonInner} />}
                      </View>
                      <Text style={styles.parentOptionText}>{selectedNode.label} (当前选中)</Text>
                    </TouchableOpacity>
                  )}

                  {/* Option 3: Other node */}
                  <TouchableOpacity
                    style={styles.parentOption}
                    onPress={() => setShowParentPicker(true)}
                  >
                    <View style={[styles.radioButton, formParentId !== null && (!selectedNode || formParentId !== Number(selectedNode.id)) && styles.radioButtonActive]}>
                      {formParentId !== null && (!selectedNode || formParentId !== Number(selectedNode.id)) && <View style={styles.radioButtonInner} />}
                    </View>
                    <Text style={styles.parentOptionText}>
                      {formParentId !== null && (!selectedNode || formParentId !== Number(selectedNode.id))
                        ? `已选择: ${getNodeLabel(formParentId)}`
                        : '选择其他节点...'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.formRow}>
                {['math', 'chinese', 'english', 'physics'].map((s) => (
                  <Chip key={s} selected={formSubject === s} onPress={() => setFormSubject(s)} compact style={styles.chip}>
                    {SUBJECTS[s]}
                  </Chip>
                ))}
              </View>

              {/* Grade selector */}
              <View style={styles.formRow}>
                <Text style={styles.infoText}>年级: </Text>
                {[7, 8, 9, 10, 11, 12].map((g) => (
                  <Chip key={g} selected={formGrade === g} onPress={() => setFormGrade(g)} compact style={styles.chip}>
                    {GRADE_LABELS[g]}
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

      {/* ============ Recognize Children Modal ============ */}
      <Portal>
        <Modal
          visible={recognizeChildrenModalVisible}
          onDismiss={() => setRecognizeChildrenModalVisible(false)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>
            {recognizeChildrenParent ? `为 "${recognizeChildrenParent.label}" 添加子节点` : '添加子节点'}
          </Text>

          {recognizedChildren.length === 0 ? (
            <View style={styles.recognizeChildrenEmpty}>
              <Text style={styles.emptyText}>选择图片来源</Text>
              <View style={styles.recognizeChildrenButtons}>
                <Button
                  mode="contained"
                  icon="camera"
                  onPress={() => handleRecognizeChildrenImage('camera')}
                  style={styles.recognizeChildrenBtn}
                  disabled={recognizeChildrenBusy}
                >
                  拍照
                </Button>
                <Button
                  mode="contained"
                  icon="image"
                  onPress={() => handleRecognizeChildrenImage('library')}
                  style={styles.recognizeChildrenBtn}
                  disabled={recognizeChildrenBusy}
                >
                  相册
                </Button>
              </View>
              {recognizeChildrenBusy && (
                <Text style={styles.recognizingText}>正在识别...</Text>
              )}
            </View>
          ) : (
            <ScrollView
              style={styles.recognizeList}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recognizeHint}>
                    已识别 {recognizedChildren.length} 个顶层知识点，请选择要添加的：
                  </Text>
                  {(() => {
                    // 递归渲染所有节点
                    const renderItems = (items: RecognizedPoint[], startIndex: number = 0, depth: number = 0): { element: JSX.Element; nextIndex: number }[] => {
                      const result: { element: JSX.Element; nextIndex: number }[] = []
                      let currentIndex = startIndex

                      for (let i = 0; i < items.length; i++) {
                        const item = items[i]
                        const index = currentIndex

                        result.push({
                          element: (
                            <View key={index} style={[styles.recognizedChildItem, { marginLeft: depth * 20 }]}>
                              <Checkbox
                                status={recognizedChildrenSelected.has(index) ? 'checked' : 'unchecked'}
                                onPress={() => toggleRecognizedChildSelect(index)}
                              />
                              <View style={styles.recognizedChildContent}>
                                <TextInput
                                  value={recognizedChildrenEdited[index] || item.title}
                                  onChangeText={(text) => updateRecognizedChildTitle(index, text)}
                                  mode="flat"
                                  style={styles.recognizedChildInput}
                                  dense
                                />
                                {item.formulas && item.formulas.length > 0 && (
                                  <Text style={styles.recognizedChildFormulas}>
                                    公式: {item.formulas.join(', ')}
                                  </Text>
                                )}
                              </View>
                            </View>
                          ),
                          nextIndex: currentIndex
                        })

                        // 递归渲染子节点
                        if (item.children && item.children.length > 0) {
                          const childResults = renderItems(item.children, currentIndex + 1, depth + 1)
                          result.push(...childResults)
                        }

                        currentIndex += 1 + (item.children?.length || 0)
                      }

                      return result
                    }

                    return renderItems(recognizedChildren).map(r => r.element)
                  })()}
                </View>
              </TouchableWithoutFeedback>
            </ScrollView>
          )}

          <View style={styles.modalActions}>
            <Button onPress={() => setRecognizeChildrenModalVisible(false)}>
              取消
            </Button>
            {recognizedChildren.length > 0 && (
              <Button
                mode="contained"
                onPress={handleCreateRecognizedChildren}
                buttonColor={colors.primary}
                disabled={recognizedChildrenSelected.size === 0}
              >
                添加 ({recognizedChildrenSelected.size})
              </Button>
            )}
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

      {/* ============ Parent Picker Modal ============ */}
      <Portal>
        <Modal
          visible={showParentPicker}
          onDismiss={() => setShowParentPicker(false)}
          contentContainerStyle={styles.modalWide}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择父节点</Text>
          <TextInput
            label="搜索知识点"
            value={formParentSearch}
            onChangeText={(text) => {
              setFormParentSearch(text)
              searchParentNodes(text)
            }}
            mode="outlined"
            style={styles.input}
            placeholder="输入知识点名称搜索..."
          />
          <ScrollView style={styles.parentList}>
            {/* Top-level option */}
            <TouchableOpacity
              style={styles.parentListItem}
              onPress={() => {
                setFormParentId(null)
                setShowParentPicker(false)
              }}
            >
              <View style={[styles.radioButton, formParentId === null && styles.radioButtonActive]}>
                {formParentId === null && <View style={styles.radioButtonInner} />}
              </View>
              <Text style={styles.parentListItemText}>作为顶层知识点（无父节点）</Text>
            </TouchableOpacity>

            {/* Show root nodes section */}
            <Text style={styles.parentSectionHeader}>顶层知识点</Text>
            {graph.nodes
              .filter(n => n.parent_id === null || n.parent_id === undefined)
              .map(node => (
                <TouchableOpacity
                  key={node.id}
                  style={styles.parentListItem}
                  onPress={() => {
                    setFormParentId(Number(node.id))
                    setShowParentPicker(false)
                  }}
                >
                  <View style={[styles.radioButton, formParentId === Number(node.id) && styles.radioButtonActive]}>
                    {formParentId === Number(node.id) && <View style={styles.radioButtonInner} />}
                  </View>
                  <View style={styles.parentListItemContent}>
                    <Text style={styles.parentListItemText}>{node.label}</Text>
                    <Chip compact textStyle={{ fontSize: 10 }}>{SUBJECTS[node.subject] || node.subject}</Chip>
                  </View>
                </TouchableOpacity>
              ))}

            {/* Search results */}
            {formParentSearch && parentSearchResults.length > 0 && (
              <>
                <Text style={styles.parentSectionHeader}>搜索结果</Text>
                {parentSearchResults.map(node => (
                  <TouchableOpacity
                    key={node.id}
                    style={styles.parentListItem}
                    onPress={() => {
                      setFormParentId(Number(node.id))
                      setShowParentPicker(false)
                    }}
                  >
                    <View style={[styles.radioButton, formParentId === Number(node.id) && styles.radioButtonActive]}>
                      {formParentId === Number(node.id) && <View style={styles.radioButtonInner} />}
                    </View>
                    <View style={styles.parentListItemContent}>
                      <Text style={styles.parentListItemText}>{node.label}</Text>
                      <Text style={styles.parentPathText}>{getNodePath(node)}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </>
            )}

            {formParentSearch && parentSearchResults.length === 0 && (
              <Text style={styles.emptyText}>未找到匹配的知识点</Text>
            )}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setShowParentPicker(false)}>取消</Button>
          </View>
        </Modal>
      </Portal>

      {/* ============ Grade Picker Modal ============ */}
      <Portal>
        <Modal
          visible={gradePickerVisible}
          onDismiss={() => setGradePickerVisible(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择年级</Text>
          <ScrollView style={{ maxHeight: 400 }}>
            {/* 全部年级选项 */}
            <TouchableOpacity
              style={styles.parentListItem}
              onPress={() => {
                setFilterGrade(undefined)
                setGradePickerVisible(false)
              }}
            >
              <View style={[styles.radioButton, filterGrade === undefined && styles.radioButtonActive]}>
                {filterGrade === undefined && <View style={styles.radioButtonInner} />}
              </View>
              <Text style={styles.parentListItemText}>全部年级</Text>
            </TouchableOpacity>

            {/* 小学 */}
            <Text style={styles.parentSectionHeader}>小学</Text>
            {[1, 2, 3, 4, 5, 6].map((g) => (
              <TouchableOpacity
                key={g}
                style={styles.parentListItem}
                onPress={() => {
                  setFilterGrade(g)
                  setGradePickerVisible(false)
                }}
              >
                <View style={[styles.radioButton, filterGrade === g && styles.radioButtonActive]}>
                  {filterGrade === g && <View style={styles.radioButtonInner} />}
                </View>
                <Text style={styles.parentListItemText}>{GRADE_LABELS[g]}</Text>
              </TouchableOpacity>
            ))}

            {/* 初中 */}
            <Text style={styles.parentSectionHeader}>初中</Text>
            {[7, 8, 9].map((g) => (
              <TouchableOpacity
                key={g}
                style={styles.parentListItem}
                onPress={() => {
                  setFilterGrade(g)
                  setGradePickerVisible(false)
                }}
              >
                <View style={[styles.radioButton, filterGrade === g && styles.radioButtonActive]}>
                  {filterGrade === g && <View style={styles.radioButtonInner} />}
                </View>
                <Text style={styles.parentListItemText}>{GRADE_LABELS[g]}</Text>
              </TouchableOpacity>
            ))}

            {/* 高中 */}
            <Text style={styles.parentSectionHeader}>高中</Text>
            {[10, 11, 12].map((g) => (
              <TouchableOpacity
                key={g}
                style={styles.parentListItem}
                onPress={() => {
                  setFilterGrade(g)
                  setGradePickerVisible(false)
                }}
              >
                <View style={[styles.radioButton, filterGrade === g && styles.radioButtonActive]}>
                  {filterGrade === g && <View style={styles.radioButtonInner} />}
                </View>
                <Text style={styles.parentListItemText}>{GRADE_LABELS[g]}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setGradePickerVisible(false)}>取消</Button>
          </View>
        </Modal>
      </Portal>

      {/* ============ Subject Picker Modal ============ */}
      <Portal>
        <Modal
          visible={subjectPickerVisible}
          onDismiss={() => setSubjectPickerVisible(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleMedium" style={styles.modalTitle}>选择科目</Text>
          <ScrollView style={{ maxHeight: 400 }}>
            <TouchableOpacity
              style={styles.parentListItem}
              onPress={() => {
                setFilterSubject(undefined)
                setSubjectPickerVisible(false)
              }}
            >
              <View style={[styles.radioButton, filterSubject === undefined && styles.radioButtonActive]}>
                {filterSubject === undefined && <View style={styles.radioButtonInner} />}
              </View>
              <Text style={styles.parentListItemText}>全部科目</Text>
            </TouchableOpacity>
            {(activeChild?.subjects && activeChild.subjects.length > 0
              ? activeChild.subjects
              : ['math', 'chinese', 'english', 'physics', 'chemistry', 'biology', 'history', 'geography', 'politics']
            ).map((key) => (
              <TouchableOpacity
                key={key}
                style={styles.parentListItem}
                onPress={() => {
                  setFilterSubject(key)
                  setSubjectPickerVisible(false)
                }}
              >
                <View style={[styles.radioButton, filterSubject === key && styles.radioButtonActive]}>
                  {filterSubject === key && <View style={styles.radioButtonInner} />}
                </View>
                <Text style={styles.parentListItemText}>{SUBJECTS[key] || key}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.modalActions}>
            <Button onPress={() => setSubjectPickerVisible(false)}>取消</Button>
          </View>
        </Modal>
      </Portal>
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
  focusBar: {
    backgroundColor: 'rgba(10,10,26,0.95)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    zIndex: 11,
  },
  focusBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  focusChip: {
    backgroundColor: 'rgba(99,102,241,0.3)',
  },
  focusText: {
    fontSize: 12,
    color: '#9ca3af',
    flex: 1,
  },
  depthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  depthLabel: {
    fontSize: 12,
    color: '#9ca3af',
  },
  depthButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  depthButtonActive: {
    backgroundColor: '#6366f1',
  },
  depthButtonText: {
    fontSize: 11,
    color: '#9ca3af',
  },
  depthButtonTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10,10,26,0.95)',
    zIndex: 10,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  gradeSelector: {
    marginLeft: spacing.xs,
  },
  chip: { marginBottom: 2 },
  infoPanel: {
    position: 'absolute',
    bottom: 100,
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 12,
    elevation: 8,
    maxHeight: 380,
    zIndex: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
  infoPanelHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.md, paddingTop: spacing.sm },
  infoPanelScroll: {
    flex: 1,
  },
  infoPanelInner: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
  },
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
  // Parent selection styles
  parentSection: { marginBottom: spacing.md },
  parentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  parentOptionText: { fontSize: 14, color: colors.textPrimary },
  radioButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioButtonActive: {
    borderColor: colors.primary,
  },
  radioButtonInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  parentList: { maxHeight: 400 },
  parentListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    borderRadius: 8,
    paddingHorizontal: spacing.xs,
  },
  parentListItemContent: { flex: 1 },
  parentListItemText: { fontSize: 14, color: colors.textPrimary },
  parentPathText: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  parentSectionHeader: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    fontWeight: '600',
  },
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
  // Recognize children styles
  recognizeChildrenEmpty: { padding: spacing.lg, alignItems: 'center' },
  recognizeChildrenButtons: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  recognizeChildrenBtn: { flex: 1 },
  recognizingText: { marginTop: spacing.md, color: colors.textSecondary },
  recognizeHint: { marginBottom: spacing.md, color: colors.textSecondary, fontSize: 14 },
  recognizedChildItem: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing.xs, gap: spacing.sm },
  recognizedChildContent: { flex: 1 },
  recognizedChildInput: { backgroundColor: 'transparent', fontSize: 14 },
  recognizedChildFormulas: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
})
