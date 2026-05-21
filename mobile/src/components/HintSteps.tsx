import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Text, Divider } from 'react-native-paper'
import { colors, spacing } from '../theme'

interface HintStepsProps {
  hints: string[]
  visibleCount?: number
}

export default function HintSteps({ hints, visibleCount }: HintStepsProps) {
  const visible = visibleCount !== undefined ? hints.slice(0, visibleCount) : hints

  return (
    <View style={styles.container}>
      {visible.map((hint, index) => (
        <View key={index} style={styles.step}>
          <View style={styles.indicator}>
            <View style={styles.dot}>
              <Text style={styles.dotText}>{index + 1}</Text>
            </View>
            {index < visible.length - 1 && <View style={styles.line} />}
          </View>
          <View style={styles.content}>
            <Text style={styles.hintText}>{hint}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { paddingVertical: spacing.sm },
  step: { flexDirection: 'row', minHeight: 48 },
  indicator: { width: 28, alignItems: 'center' },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dotText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  line: { width: 2, flex: 1, backgroundColor: colors.primaryLight, marginVertical: 2 },
  content: { flex: 1, paddingLeft: spacing.md, paddingBottom: spacing.lg },
  hintText: { fontSize: 14, lineHeight: 21, color: colors.textPrimary },
})