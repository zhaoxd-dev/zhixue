import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import { StyleSheet, Dimensions, LayoutChangeEvent, View, Vibration, GestureResponderEvent } from 'react-native'
import Svg, { Circle, Line, Text as SvgText, G, Defs, RadialGradient, Stop } from 'react-native-svg'
import Animated, { useSharedValue, useAnimatedProps } from 'react-native-reanimated'
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler'
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  forceRadial,
  forceX,
  forceY,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from 'd3-force'
import { colors } from '../../theme'
import type { GraphNode, GraphEdge } from '../../types'

interface SimNode extends SimulationNodeDatum {
  id: string
  label: string
  subject: string
  grade: number
  difficulty: number
  mastery_level: number
  radius: number
  parent_id: string | null
  children_count: number
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  id: string
  relation_type: string
}

interface ForceGraphProps {
  nodes: GraphNode[]
  edges: GraphEdge[]
  focusedNodeId?: string | null
  onNodePress?: (nodeId: string) => void
  onNodeLongPress?: (nodeId: string) => void
  onCanvasPress?: () => void
}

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

const RELATION_COLORS: Record<string, string> = {
  prerequisite: '#f59e0b',
  extension: '#6366f1',
  parallel: '#10b981',
  parent_child: '#94a3b8', // Gray color for parent-child hierarchy
}

const MIN_RADIUS = 18
const MAX_RADIUS = 36
const HIT_PADDING = 16

const STAR_PARALLAX = 0.3
const STAR_ZOOM_PARALLAX = 0.5

const STARS = Array.from({ length: 150 }, (_, i) => ({
  id: i,
  cx: Math.random() * 3000,
  cy: Math.random() * 2000,
  r: Math.random() * 1.5 + 0.3,
  opacity: Math.random() * 0.6 + 0.2,
}))

const AnimatedG = Animated.createAnimatedComponent(G)

export default function ForceGraph({ nodes, edges, focusedNodeId, onNodePress, onNodeLongPress, onCanvasPress }: ForceGraphProps) {
  const [dimensions, setDimensions] = useState({ width: Dimensions.get('window').width, height: 400 })
  const [simNodes, setSimNodes] = useState<SimNode[]>([])
  const [simLinks, setSimLinks] = useState<SimLink[]>([])

  // Pan/zoom shared values (updated by gestures)
  const panX = useSharedValue(0)
  const panY = useSharedValue(0)
  const zoomVal = useSharedValue(1)
  const basePanX = useSharedValue(0)
  const basePanY = useSharedValue(0)
  const baseZoom = useSharedValue(1)

  const fgAnimatedProps = useAnimatedProps(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { scale: zoomVal.value },
    ],
  }))

  const starAnimatedProps = useAnimatedProps(() => ({
    transform: [
      { translateX: panX.value * STAR_PARALLAX },
      { translateY: panY.value * STAR_PARALLAX },
      { scale: 1 + (zoomVal.value - 1) * STAR_ZOOM_PARALLAX },
    ],
  }))

  // Node hit-test — reads shared values directly from JS thread
  const hitTestNode = useCallback((screenX: number, screenY: number): string | null => {
    const s = zoomVal.value
    const tx = panX.value
    const ty = panY.value
    const graphX = (screenX - tx) / s
    const graphY = (screenY - ty) / s

    let closestId: string | null = null
    let closestDist = Infinity
    for (const node of simNodes) {
      const dx = (node.x ?? 0) - graphX
      const dy = (node.y ?? 0) - graphY
      const dist = Math.sqrt(dx * dx + dy * dy)
      if (dist < node.radius + HIT_PADDING && dist < closestDist) {
        closestDist = dist
        closestId = node.id
      }
    }
    return closestId
  }, [simNodes])

  // Tap vs long-press detection
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasLongPressRef = useRef(false)
  const hitNodeIdRef = useRef<string | null>(null)
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null)

  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent
    const hitId = hitTestNode(locationX, locationY)
    hitNodeIdRef.current = hitId
    wasLongPressRef.current = false
    touchStartPosRef.current = { x: locationX, y: locationY }

    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }

    if (hitId) {
      longPressTimerRef.current = setTimeout(() => {
        wasLongPressRef.current = true
        longPressTimerRef.current = null
        try { Vibration.vibrate([0, 50, 30, 50]) } catch {}
        onNodeLongPress?.(hitId)
      }, 500)
    }
  }, [hitTestNode, onNodeLongPress])

  const handleTouchEnd = useCallback((e: GestureResponderEvent) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }

    const startPos = touchStartPosRef.current
    const endX = e.nativeEvent.locationX
    const endY = e.nativeEvent.locationY
    const movedTooMuch = startPos && (
      Math.abs(endX - startPos.x) > 20 || Math.abs(endY - startPos.y) > 20
    )

    if (!wasLongPressRef.current && !movedTooMuch) {
      if (hitNodeIdRef.current) {
        onNodePress?.(hitNodeIdRef.current)
      } else {
        onCanvasPress?.()
      }
    }

    hitNodeIdRef.current = null
    wasLongPressRef.current = false
    touchStartPosRef.current = null
  }, [onNodePress, onCanvasPress])

  const handleTouchCancel = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    hitNodeIdRef.current = null
    wasLongPressRef.current = false
    touchStartPosRef.current = null
  }, [])

  // Gesture: pan for drag
  const panGesture = Gesture.Pan()
    .onStart(() => {
      basePanX.value = panX.value
      basePanY.value = panY.value
    })
    .onUpdate((e) => {
      panX.value = basePanX.value + e.translationX
      panY.value = basePanY.value + e.translationY
    })
    .onEnd(() => {
      basePanX.value = panX.value
      basePanY.value = panY.value
    })

  // Gesture: pinch for zoom
  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      const newZoom = Math.min(Math.max(baseZoom.value * e.scale, 0.3), 3)
      zoomVal.value = newZoom
    })
    .onEnd(() => {
      baseZoom.value = zoomVal.value
    })

  const composedGesture = Gesture.Simultaneous(panGesture, pinchGesture)

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    if (width > 0 && height > 0) setDimensions({ width, height })
  }

  useEffect(() => {
    if (nodes.length === 0) {
      setSimNodes([])
      setSimLinks([])
      return
    }

    const nodeMap = new Map(nodes.map((n) => [n.id, n]))

    const sNodes: SimNode[] = nodes.map((n) => {
      // Parent nodes have children, child nodes have parent_id
      // Root nodes (no parent, may have children) get full size
      // Child nodes (has parent) get smaller size
      const isChild = n.parent_id !== null && n.parent_id !== undefined
      const isParent = n.children_count > 0

      // Calculate radius:
      // - Child nodes: smaller (0.7x)
      // - Parent/Root nodes: normal size based on difficulty
      let radius = MIN_RADIUS + (n.difficulty / 5) * (MAX_RADIUS - MIN_RADIUS)
      if (isChild && !isParent) {
        radius = MIN_RADIUS + (n.difficulty / 5) * (MAX_RADIUS - MIN_RADIUS) * 0.7
      }

      return {
        id: n.id,
        label: n.label,
        subject: n.subject,
        grade: n.grade,
        difficulty: n.difficulty,
        mastery_level: n.mastery_level,
        radius,
        parent_id: n.parent_id ? String(n.parent_id) : null,
        children_count: n.children_count,
      }
    })

    const sLinks: SimLink[] = edges
      .filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target))
      .map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        relation_type: e.relation_type,
      }))

    // Add parent-child links for hierarchical layout
    nodes.forEach((n) => {
      if (n.parent_id && nodeMap.has(String(n.parent_id))) {
        const parentId = String(n.parent_id)
        const linkId = `parent-${parentId}-${n.id}`
        // Avoid duplicate links
        if (!sLinks.find((l) => l.source === parentId && l.target === n.id)) {
          sLinks.push({
            id: linkId,
            source: parentId,
            target: n.id,
            relation_type: 'parent_child',
          })
        }
      }
    })

    // Build a map of parent to children for radial layout
    const parentToChildren: Record<string, string[]> = {}
    nodes.forEach((n) => {
      if (n.parent_id) {
        const pid = String(n.parent_id)
        if (!parentToChildren[pid]) parentToChildren[pid] = []
        parentToChildren[pid].push(n.id)
      }
    })

    const simulation = forceSimulation<SimNode>(sNodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(sLinks)
          .id((d) => d.id)
          .distance((d) => {
            // Parent-child links are shorter to keep families together
            const link = d as SimLink
            return link.relation_type === 'parent_child' ? 40 : 120
          })
          .strength((d) => {
            // Parent-child links are stronger
            const link = d as SimLink
            return link.relation_type === 'parent_child' ? 2 : 0.3
          })
      )
      .force('charge', forceManyBody().strength((d) => {
        // Nodes with parents repel less (stay closer to family)
        const node = d as SimNode
        if (node.parent_id) return -100
        if (node.children_count > 0) return -300
        return -200
      }))
      .force('center', forceCenter(dimensions.width / 2, dimensions.height / 2))
      .force('collide', forceCollide<SimNode>().radius((d) => d.radius + 12).strength(1))
      .force('radial', forceRadial((d) => {
        // Child nodes are placed at a specific radius from their parent
        const node = d as SimNode
        if (node.parent_id) return 80
        return 0
      }, dimensions.width / 2, dimensions.height / 2).strength(0.3))
      .stop()

    // More ticks for better convergence
    const ticks = Math.min(400, 80 + nodes.length * 4)
    for (let i = 0; i < ticks; i++) simulation.tick()

    setSimNodes([...sNodes])
    setSimLinks([...sLinks])

    panX.value = 0
    panY.value = 0
    zoomVal.value = 1
    basePanX.value = 0
    basePanY.value = 0
    baseZoom.value = 1
  }, [nodes, edges, dimensions.width, dimensions.height])

  const connectedNodeIds = useMemo(() => {
    if (!focusedNodeId) return new Set<string>()
    const ids = new Set<string>()
    for (const link of simLinks) {
      const sId = typeof link.source === 'object' ? (link.source as SimNode).id : link.source
      const tId = typeof link.target === 'object' ? (link.target as SimNode).id : link.target
      if (sId === focusedNodeId) ids.add(tId as string)
      if (tId === focusedNodeId) ids.add(sId as string)
    }
    return ids
  }, [simLinks, focusedNodeId])

  const resolvedLinks = useMemo(() => {
    const nodeById = new Map(simNodes.map((n) => [n.id, n]))
    return simLinks.map((link) => {
      const s = typeof link.source === 'object' ? link.source : nodeById.get(link.source as string)
      const t = typeof link.target === 'object' ? link.target : nodeById.get(link.target as string)
      return { ...link, sourceNode: s, targetNode: t }
    })
  }, [simNodes, simLinks])

  return (
    <GestureHandlerRootView style={styles.container}>
      <GestureDetector gesture={composedGesture}>
        <View
          style={styles.container}
          onLayout={handleLayout}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
        >
          <Svg width={dimensions.width} height={dimensions.height}>
            <Defs>
              <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#fff" stopOpacity="0.6" />
                <Stop offset="100%" stopColor="#fff" stopOpacity="0" />
              </RadialGradient>
            </Defs>

            {/* Star background — parallax layer */}
            <AnimatedG animatedProps={starAnimatedProps}>
              {STARS.map((star) => (
                <Circle
                  key={`star-${star.id}`}
                  cx={star.cx % (dimensions.width * 2)}
                  cy={star.cy % (dimensions.height * 2)}
                  r={star.r}
                  fill="#fff"
                  opacity={star.opacity}
                />
              ))}
            </AnimatedG>

            {/* Foreground — pan/zoom group */}
            <AnimatedG animatedProps={fgAnimatedProps}>
              {resolvedLinks.map((link) => {
                if (!link.sourceNode || !link.targetNode) return null
                const isRelated = focusedNodeId && (link.sourceNode?.id === focusedNodeId || link.targetNode?.id === focusedNodeId)
                const color = RELATION_COLORS[link.relation_type] || '#d1d5db'
                let strokeOpacity = 0.5
                let strokeWidth = 1.5
                if (focusedNodeId) {
                  if (isRelated) {
                    strokeOpacity = 0.9
                    strokeWidth = 2.5
                  } else {
                    strokeOpacity = 0.08
                  }
                }
                return (
                  <Line
                    key={link.id}
                    x1={link.sourceNode.x}
                    y1={link.sourceNode.y}
                    x2={link.targetNode.x}
                    y2={link.targetNode.y}
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeOpacity={strokeOpacity}
                  />
                )
              })}

              {simNodes.map((node) => {
                const isFocused = focusedNodeId === node.id
                const isConnected = connectedNodeIds.has(node.id)
                const fillColor = SUBJECT_COLORS[node.subject] || colors.primary
                let opacity = 1
                if (focusedNodeId && !isFocused) {
                  opacity = isConnected ? 0.85 : 0.15
                }
                const strokeColor = isFocused ? '#fff' : isConnected && focusedNodeId ? '#fff' : 'transparent'
                const strokeWidth = isFocused ? 3.5 : isConnected && focusedNodeId ? 2 : 0

                const masteryFrac = node.mastery_level / 5
                const ringColor = masteryFrac >= 0.8 ? '#52c41a' : masteryFrac >= 0.4 ? '#faad14' : '#d1d5db'

                // Visual distinction for child nodes
                const isChild = node.parent_id !== null
                const isParent = node.children_count > 0

                return (
                  <React.Fragment key={node.id}>
                    {isFocused && (
                      <Circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 12}
                        fill="url(#glow)"
                        opacity={0.5}
                      />
                    )}
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius + 3}
                      fill="none"
                      stroke={ringColor}
                      strokeWidth={2.5}
                      strokeOpacity={0.7}
                      opacity={opacity}
                    />
                    {/* Main node circle - child nodes get dashed border */}
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius}
                      fill={fillColor}
                      stroke={strokeColor}
                      strokeWidth={strokeWidth}
                      opacity={opacity}
                      strokeDasharray={isChild ? "4,2" : undefined}
                    />
                    {/* Parent indicator - small dot at bottom */}
                    {isParent && (
                      <Circle
                        cx={node.x}
                        cy={node.y! + node.radius - 4}
                        r={3}
                        fill="#fff"
                        opacity={opacity * 0.8}
                      />
                    )}
                    <SvgText
                      x={node.x}
                      y={node.y! + 1}
                      fontSize={node.radius > 24 ? 11 : 9}
                      fill="#fff"
                      textAnchor="middle"
                      alignmentBaseline="central"
                      fontWeight={isParent ? "700" : "600"}
                      opacity={opacity}
                    >
                      {node.label.length > 4 ? node.label.slice(0, 4) + '…' : node.label}
                    </SvgText>
                  </React.Fragment>
                )
              })}
            </AnimatedG>
          </Svg>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a1a' },
})
