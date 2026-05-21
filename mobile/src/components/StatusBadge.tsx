import React from 'react'
import { StyleSheet } from 'react-native'
import { Chip } from 'react-native-paper'

interface StatusBadgeProps {
  status: 'unresolved' | 'resolved' | 'mastered' | string
  compact?: boolean
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  unresolved: { label: '未解决', bg: '#fff1f0', text: '#cf1322' },
  resolved: { label: '已解决', bg: '#f6ffed', text: '#389e0d' },
  mastered: { label: '已掌握', bg: '#e6f7ff', text: '#4096dd' },
}

export default function StatusBadge({ status, compact = true }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] || { label: status, bg: '#f5f5f5', text: '#333' }

  return (
    <Chip
      compact={compact}
      style={[styles.chip, { backgroundColor: config.bg }]}
      textStyle={[styles.text, { color: config.text }]}
    >
      {config.label}
    </Chip>
  )
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start' },
  text: { fontSize: 11, fontWeight: '500' },
})