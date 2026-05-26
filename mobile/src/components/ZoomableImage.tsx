import React, { useRef, useCallback, useState, useEffect } from 'react'
import { View, Image, StyleSheet, GestureResponderEvent, Image as RNImage, LayoutChangeEvent, TouchableOpacity } from 'react-native'
import { IconButton } from 'react-native-paper'

interface Props {
  uri: string
  height?: number
  /** Auto-rotate portrait images (height > width) to landscape for better readability */
  autoRotate?: boolean
}

/**
 * Zoomable/pannable image preview.
 * - Pinch to zoom in/out
 * - Drag to pan when zoomed
 * - Double-tap to toggle between 1x and 2.5x
 * - Bounces back to fit when zoomed out below 1x
 * - Captures touch responder to prevent ScrollView scrolling while interacting
 * - Optionally auto-rotate portrait images to landscape
 * - Manual rotation button when autoRotate is active
 */
export default function ZoomableImage({ uri, height = 200, autoRotate = false }: Props) {
  const innerRef = useRef<View>(null)
  const [needsRotation, setNeedsRotation] = useState(false)
  const [imgAspect, setImgAspect] = useState(1)
  const [containerWidth, setContainerWidth] = useState(0)
  // Manual rotation: 0, 90, 180, 270 degrees. When autoRotate detects portrait, starts at 90.
  const [rotationDeg, setRotationDeg] = useState(0)

  // Detect image dimensions and determine if rotation is needed
  useEffect(() => {
    if (!uri) return
    RNImage.getSize(uri, (width, imgHeight) => {
      setImgAspect(width / imgHeight)
      if (autoRotate && imgHeight > width * 1.2) {
        setNeedsRotation(true)
        setRotationDeg(90)
      } else {
        setNeedsRotation(false)
        setRotationDeg(0)
      }
    }, () => {})
  }, [uri, autoRotate])

  const scale = useRef(1)
  const translateX = useRef(0)
  const translateY = useRef(0)
  const lastTranslateX = useRef(0)
  const lastTranslateY = useRef(0)
  const gestureStart = useRef({ x: 0, y: 0 })
  const initialDistance = useRef(0)
  const initialScale = useRef(1)
  const isPinching = useRef(false)
  const isTouching = useRef(false)
  const tapCount = useRef(0)
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const getDistance = (t1: { x: number; y: number }, t2: { x: number; y: number }) => {
    const dx = t1.x - t2.x
    const dy = t1.y - t2.y
    return Math.sqrt(dx * dx + dy * dy)
  }

  const getMidpoint = (t1: { x: number; y: number }, t2: { x: number; y: number }) => ({
    x: (t1.x + t2.x) / 2,
    y: (t1.y + t2.y) / 2,
  })

  const applyTransform = useCallback(() => {
    const s = scale.current
    const maxPanX = 200 * s
    const maxPanY = height * s
    const tx = Math.max(-maxPanX, Math.min(maxPanX, translateX.current))
    const ty = Math.max(-maxPanY, Math.min(maxPanY, translateY.current))
    translateX.current = tx
    translateY.current = ty

    innerRef.current?.setNativeProps({
      style: {
        transform: [
          { scale: s },
          { translateX: tx },
          { translateY: ty },
        ],
      },
    })
  }, [height])

  const resetTouchState = useCallback(() => {
    isTouching.current = false
    isPinching.current = false
    if (scale.current < 1) {
      scale.current = 1
      translateX.current = 0
      translateY.current = 0
      applyTransform()
    }
  }, [applyTransform])

  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    isTouching.current = true
    const touches = e.nativeEvent.touches
    if (touches.length >= 2) {
      isPinching.current = true
      const t1 = { x: touches[0].pageX, y: touches[0].pageY }
      const t2 = { x: touches[1].pageX, y: touches[1].pageY }
      initialDistance.current = getDistance(t1, t2)
      initialScale.current = scale.current
      const mid = getMidpoint(t1, t2)
      gestureStart.current = { x: mid.x, y: mid.y }
      lastTranslateX.current = translateX.current
      lastTranslateY.current = translateY.current
    } else if (touches.length === 1) {
      isPinching.current = false
      gestureStart.current = { x: touches[0].pageX, y: touches[0].pageY }
      lastTranslateX.current = translateX.current
      lastTranslateY.current = translateY.current
    }
  }, [])

  const handleTouchMove = useCallback((e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches

    if (touches.length >= 2 && isPinching.current) {
      const t1 = { x: touches[0].pageX, y: touches[0].pageY }
      const t2 = { x: touches[1].pageX, y: touches[1].pageY }
      const dist = getDistance(t1, t2)
      const newScale = initialScale.current * (dist / initialDistance.current)
      scale.current = Math.max(0.5, Math.min(5, newScale))

      const mid = getMidpoint(t1, t2)
      translateX.current = lastTranslateX.current + (mid.x - gestureStart.current.x)
      translateY.current = lastTranslateY.current + (mid.y - gestureStart.current.y)

      applyTransform()
    } else if (touches.length === 1 && !isPinching.current && scale.current > 1.01) {
      translateX.current = lastTranslateX.current + (touches[0].pageX - gestureStart.current.x)
      translateY.current = lastTranslateY.current + (touches[0].pageY - gestureStart.current.y)
      applyTransform()
    }
  }, [applyTransform])

  const handleTouchEnd = useCallback(() => {
    resetTouchState()
  }, [resetTouchState])

  // Responder: claim touch so ScrollView doesn't scroll
  const handleStartShouldSetResponder = useCallback(() => true, [])

  const handleResponderTerminationRequest = useCallback((_e: GestureResponderEvent) => false, [])

  const handleResponderRelease = useCallback(() => {
    // Double-tap detection
    tapCount.current++
    if (tapCount.current === 1) {
      tapTimer.current = setTimeout(() => {
        tapCount.current = 0
      }, 300)
    } else if (tapCount.current >= 2) {
      if (tapTimer.current) clearTimeout(tapTimer.current)
      tapCount.current = 0

      if (scale.current > 1.01) {
        scale.current = 1
        translateX.current = 0
        translateY.current = 0
      } else {
        scale.current = 2.5
        translateX.current = 0
        translateY.current = 0
      }
      applyTransform()
    }

    resetTouchState()
  }, [applyTransform, resetTouchState])

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    setContainerWidth(e.nativeEvent.layout.width)
  }, [])

  const handleRotate = useCallback(() => {
    setRotationDeg(prev => (prev + 90) % 360)
  }, [])

  // Compute container height based on rotation
  // When rotated 90 or 270, portrait image becomes landscape and vice versa
  const isSideways = rotationDeg === 90 || rotationDeg === 270
  let containerHeight = height
  if (isSideways && containerWidth > 0) {
    const rotatedDisplayHeight = containerWidth * imgAspect
    containerHeight = Math.min(Math.max(rotatedDisplayHeight, height * 0.6), 300)
  }

  return (
    <View style={[styles.container, { height: containerHeight }]} onLayout={handleLayout}>
      <View
        style={styles.touchArea}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <View
          ref={innerRef}
          style={styles.imageWrapper}
          onStartShouldSetResponder={handleStartShouldSetResponder}
          onMoveShouldSetResponder={() => isTouching.current}
          onResponderTerminationRequest={handleResponderTerminationRequest}
          onResponderRelease={handleResponderRelease}
        >
          <Image
            source={{ uri }}
            style={[
              styles.image,
              rotationDeg !== 0 && {
                transform: [{ rotate: `${rotationDeg}deg` }],
              },
            ]}
            resizeMode="contain"
          />
        </View>
      </View>
      {/* Rotation button — only shown when autoRotate is active and image is portrait */}
      {needsRotation && (
        <TouchableOpacity
          style={styles.rotateButton}
          onPress={handleRotate}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <IconButton
            icon="rotate-right"
            size={18}
            iconColor="#fff"
            style={styles.rotateIcon}
          />
        </TouchableOpacity>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#f5f5f5',
  },
  touchArea: {
    flex: 1,
    overflow: 'hidden',
  },
  imageWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  rotateButton: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  rotateIcon: {
    margin: 0,
  },
})
