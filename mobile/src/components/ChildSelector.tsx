import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Chip, Menu, Button, Text } from 'react-native-paper'
import { useChildStore } from '../stores/childStore'
import { colors, spacing } from '../theme'
import { GRADE_LABELS } from '../types'

export default function ChildSelector() {
  const { children, activeChild, setActiveChild } = useChildStore()
  const [visible, setVisible] = useState(false)

  if (children.length <= 1) return null

  return (
    <Menu
      visible={visible}
      onDismiss={() => setVisible(false)}
      anchor={
        <Chip icon="account" onPress={() => setVisible(true)} compact>
          {activeChild?.name || '选择孩子'}
        </Chip>
      }
    >
      {children.map((child) => (
        <Menu.Item
          key={child.id}
          title={`${child.name} (${GRADE_LABELS[child.grade] || child.grade + '年级'})`}
          onPress={() => { setActiveChild(child); setVisible(false) }}
          leadingIcon={activeChild?.id === child.id ? 'check' : undefined}
        />
      ))}
    </Menu>
  )
}