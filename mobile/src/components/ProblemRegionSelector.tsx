import React, { useState, useEffect, useRef, useCallback } from 'react'
import { View, Image, StyleSheet, Dimensions, GestureResponderEvent } from 'react-native'
import { Button, Text } from 'react-native-paper'
import Svg, { Image as SvgImage, Rect, Circle, G } from 'react-native-svg'
import { fullUrl } from '../services/api'
import type { BBox } from '../types'

interface Rect2D {
  x: number
  y: number
  width: number
  height: number
}

type Corner = 'tl' | 'tr' | 'bl' | 'br'

interface Props {
  imageUrl: string
  initialBbox?: BBox  // optional initial selection (default: centered 50%)
  onSelect: (bbox: BBox) => void
  onUseFullImage: () => void
  onCancel?: () => void
  loading?: boolean
}

const PRIMARY = '#6366f1'
const HANDLE_RADIUS = 8
const CORNER_HIT_RADIUS = 24
const MIN_BBOX_PERCENT = 5

const DEFAULT_BBOX: BBox = { x: 10, y: 10, width: 80, height: 80 }

export default function ProblemRegionSelector({ imageUrl, initialBbox, onSelect, onUseFullImage, onCancel, loading }: Props) {
  const [containerW, setContainerW] = useState(Dimensions.get('window').width - 48)
  const containerH = 360
  const [displayRect, setDisplayRect] = useState<Rect2D>({ x: 0, y: 0, width: 0, height: 0 })
  const [editableBbox, setEditableBbox] = useState<BBox>(initialBbox || DEFAULT_BBOX)

  // Refs for touch handlers (avoid stale closures)
  const editableBboxRef = useRef<BBox>(editableBbox)
  const displayRectRef = useRef<Rect2D>(displayRect)
  const draggingCorner = useRef<Corner | null>(null)

  useEffect(() => { editableBboxRef.current = editableBbox }, [editableBbox])
  useEffect(() => { displayRectRef.current = displayRect }, [displayRect])

  const resolvedUrl = fullUrl(imageUrl) || imageUrl

  // Measure image and compute display rect
  useEffect(() => {
    Image.getSize(
      resolvedUrl,
      (nw, nh) => {
        const imgAspect = nw / nh
        const contAspect = containerW / containerH
        let dw: number, dh: number, dx: number, dy: number
        if (imgAspect > contAspect) {
          dw = containerW; dh = containerW / imgAspect; dx = 0; dy = (containerH - dh) / 2
        } else {
          dh = containerH; dw = containerH * imgAspect; dx = (containerW - dw) / 2; dy = 0
        }
        setDisplayRect({ x: dx, y: dy, width: dw, height: dh })
      },
      (err) => {
        console.warn('[RegionSelector] Image.getSize failed:', err)
        setDisplayRect({ x: 0, y: 0, width: containerW, height: containerH })
      },
    )
  }, [resolvedUrl, containerW])

  const bboxToScreen = useCallback((bbox: BBox): Rect2D => {
    const dr = displayRectRef.current
    return {
      x: dr.x + (bbox.x / 100) * dr.width,
      y: dr.y + (bbox.y / 100) * dr.height,
      width: (bbox.width / 100) * dr.width,
      height: (bbox.height / 100) * dr.height,
    }
  }, [])

  const containerRelToBbox = useCallback((relX: number, relY: number): { x: number; y: number } => {
    const dr = displayRectRef.current
    return {
      x: Math.max(0, Math.min(100, ((relX - dr.x) / dr.width) * 100)),
      y: Math.max(0, Math.min(100, ((relY - dr.y) / dr.height) * 100)),
    }
  }, [])

  // Check if a container-relative point is near a corner handle
  const hitTestCorner = useCallback((relX: number, relY: number): Corner | null => {
    const bbox = editableBboxRef.current
    if (!bbox) return null
    const r = bboxToScreen(bbox)
    const corners: { corner: Corner; x: number; y: number }[] = [
      { corner: 'tl', x: r.x, y: r.y },
      { corner: 'tr', x: r.x + r.width, y: r.y },
      { corner: 'bl', x: r.x, y: r.y + r.height },
      { corner: 'br', x: r.x + r.width, y: r.y + r.height },
    ]
    for (const c of corners) {
      const dx = relX - c.x
      const dy = relY - c.y
      if (dx * dx + dy * dy <= CORNER_HIT_RADIUS * CORNER_HIT_RADIUS) {
        return c.corner
      }
    }
    return null
  }, [bboxToScreen])

  // Apply corner drag
  const applyCornerDrag = useCallback((corner: Corner, containerX: number, containerY: number) => {
    const pt = containerRelToBbox(containerX, containerY)
    setEditableBbox(prev => {
      let newX = prev.x, newY = prev.y, newW = prev.width, newH = prev.height

      switch (corner) {
        case 'tl':
          newX = pt.x; newY = pt.y
          newW = prev.x + prev.width - pt.x; newH = prev.y + prev.height - pt.y
          break
        case 'tr':
          newY = pt.y
          newW = pt.x - prev.x; newH = prev.y + prev.height - pt.y
          break
        case 'bl':
          newX = pt.x
          newW = prev.x + prev.width - pt.x; newH = pt.y - prev.y
          break
        case 'br':
          newW = pt.x - prev.x; newH = pt.y - prev.y
          break
      }

      if (newW < MIN_BBOX_PERCENT) {
        if (corner === 'tl' || corner === 'bl') newX = prev.x + prev.width - MIN_BBOX_PERCENT
        newW = MIN_BBOX_PERCENT
      }
      if (newH < MIN_BBOX_PERCENT) {
        if (corner === 'tl' || corner === 'tr') newY = prev.y + prev.height - MIN_BBOX_PERCENT
        newH = MIN_BBOX_PERCENT
      }

      newX = Math.max(0, Math.min(100 - MIN_BBOX_PERCENT, newX))
      newY = Math.max(0, Math.min(100 - MIN_BBOX_PERCENT, newY))
      newW = Math.min(newW, 100 - newX)
      newH = Math.min(newH, 100 - newY)

      const result = { x: newX, y: newY, width: newW, height: newH }
      editableBboxRef.current = result
      return result
    })
  }, [containerRelToBbox])

  // Touch handlers
  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    const relX = e.nativeEvent.locationX
    const relY = e.nativeEvent.locationY

    const corner = hitTestCorner(relX, relY)
    if (corner) {
      draggingCorner.current = corner
      return
    }
  }, [hitTestCorner])

  const handleTouchMove = useCallback((e: GestureResponderEvent) => {
    const corner = draggingCorner.current
    if (!corner) return
    const relX = e.nativeEvent.locationX
    const relY = e.nativeEvent.locationY
    applyCornerDrag(corner, relX, relY)
  }, [applyCornerDrag])

  const handleTouchEnd = useCallback(() => {
    draggingCorner.current = null
  }, [])

  const handleConfirm = () => {
    onSelect(editableBbox)
  }

  const hasDisplay = displayRect.width > 0 && displayRect.height > 0
  const r = bboxToScreen(editableBbox)

  return (
    <View style={styles.container}>
      <Text style={styles.hint}>拖动角点调整选择区域</Text>

      <View
        style={styles.imageContainer}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width
          if (w > 0 && w !== containerW) setContainerW(w)
        }}
      >
        {/* SVG layer: purely visual, does NOT handle touches */}
        {hasDisplay && (
          <Svg
            pointerEvents="none"
            width={containerW}
            height={containerH}
            viewBox={`0 0 ${containerW} ${containerH}`}
            style={styles.svgLayer}
          >
            <SvgImage
              x={displayRect.x}
              y={displayRect.y}
              width={displayRect.width}
              height={displayRect.height}
              href={resolvedUrl}
              xlinkHref={resolvedUrl}
              preserveAspectRatio="xMidYMid meet"
            />

            {/* Dim overlay outside selection */}
            <Rect x={displayRect.x} y={displayRect.y} width={displayRect.width} height={r.y - displayRect.y} fill="black" fillOpacity={0.35} />
            <Rect x={displayRect.x} y={r.y} width={r.x - displayRect.x} height={r.height} fill="black" fillOpacity={0.35} />
            <Rect x={r.x + r.width} y={r.y} width={displayRect.x + displayRect.width - r.x - r.width} height={r.height} fill="black" fillOpacity={0.35} />
            <Rect x={displayRect.x} y={r.y + r.height} width={displayRect.width} height={displayRect.y + displayRect.height - r.y - r.height} fill="black" fillOpacity={0.35} />

            {/* Selection border */}
            <Rect
              x={r.x} y={r.y} width={r.width} height={r.height}
              stroke={PRIMARY}
              strokeWidth={2.5}
              fill="transparent"
              rx={3}
            />

            {/* Corner handles */}
            <G>
              <Circle cx={r.x} cy={r.y} r={HANDLE_RADIUS}
                fill="#fff" stroke={PRIMARY} strokeWidth={2.5} />
              <Circle cx={r.x + r.width} cy={r.y} r={HANDLE_RADIUS}
                fill="#fff" stroke={PRIMARY} strokeWidth={2.5} />
              <Circle cx={r.x} cy={r.y + r.height} r={HANDLE_RADIUS}
                fill="#fff" stroke={PRIMARY} strokeWidth={2.5} />
              <Circle cx={r.x + r.width} cy={r.y + r.height} r={HANDLE_RADIUS}
                fill="#fff" stroke={PRIMARY} strokeWidth={2.5} />
            </G>
          </Svg>
        )}

        {/* Touch overlay: handles ALL touch interaction (above SVG) */}
        {hasDisplay && (
          <View
            style={styles.touchOverlay}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          />
        )}

        {!hasDisplay && (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>加载中...</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {onCancel && (
          <Button mode="outlined" onPress={onCancel} style={styles.btn} textColor="#888">
            取消
          </Button>
        )}
        <Button mode="outlined" onPress={onUseFullImage} style={styles.btn}>
          选择全部（原图）
        </Button>
        <Button
          mode="contained"
          onPress={handleConfirm}
          disabled={loading}
          loading={loading}
          buttonColor={PRIMARY}
          style={styles.btn}
        >
          确认选择
        </Button>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  hint: { color: '#888', fontSize: 13, textAlign: 'center' },
  imageContainer: {
    height: 360,
    position: 'relative',
    backgroundColor: '#1a1a2e',
    borderRadius: 8,
    overflow: 'hidden',
  },
  svgLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  touchOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#888', fontSize: 13 },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  btn: { flex: 1 },
})
