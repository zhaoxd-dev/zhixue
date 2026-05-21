import React, { useState, useCallback } from 'react'
import { View, ScrollView, StyleSheet, Alert } from 'react-native'
import { Avatar, Text, Card, Button, Chip, Divider, List, TextInput, Portal, Dialog } from 'react-native-paper'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useAuthStore } from '../../stores/authStore'
import { useChildStore } from '../../stores/childStore'
import { colors, spacing } from '../../theme'
import { SUBJECTS, GRADE_LABELS } from '../../types'

const GRADE_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1)
const SUBJECT_KEYS = Object.keys(SUBJECTS)

export default function ProfileScreen() {
  const navigation = useNavigation<any>()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const { children, activeChild, setActiveChild, fetchChildren, addChild, updateChild, removeChild } = useChildStore()

  const [dialogVisible, setDialogVisible] = useState(false)
  const [editingChild, setEditingChild] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [grade, setGrade] = useState(1)
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(['math', 'chinese', 'english'])
  const [busy, setBusy] = useState(false)

  useFocusEffect(useCallback(() => { fetchChildren() }, []))

  const openAddDialog = () => {
    setEditingChild(null)
    setName('')
    setGrade(1)
    setSelectedSubjects(['math', 'chinese', 'english'])
    setDialogVisible(true)
  }

  const openEditDialog = (child: typeof children[0]) => {
    setEditingChild(child.id)
    setName(child.name)
    setGrade(child.grade)
    setSelectedSubjects(child.subjects || [])
    setDialogVisible(true)
  }

  const toggleSubject = (key: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]
    )
  }

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('提示', '请输入孩子姓名')
      return
    }
    setBusy(true)
    try {
      if (editingChild) {
        await updateChild(editingChild, { name: name.trim(), grade, subjects: selectedSubjects })
      } else {
        await addChild({ name: name.trim(), grade, subjects: selectedSubjects })
      }
      setDialogVisible(false)
    } catch (err: any) {
      Alert.alert('操作失败', err.response?.data?.detail || err.message || '请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = (child: typeof children[0]) => {
    Alert.alert('删除确认', `确定要删除"${child.name}"的档案吗？相关数据将一并删除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeChild(child.id)
          } catch (err: any) {
            Alert.alert('删除失败', err.response?.data?.detail || err.message || '请稍后重试')
          }
        },
      },
    ])
  }

  const handleLogout = () => {
    Alert.alert('退出登录', '确定要退出登录吗?', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: () => logout(),
      },
    ])
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* User info */}
      <Card style={styles.card}>
        <Card.Content style={styles.userSection}>
          <Avatar.Text
            size={56}
            label={user?.username?.slice(0, 1)?.toUpperCase() || 'U'}
            style={{ backgroundColor: colors.primary }}
          />
          <View style={styles.userInfo}>
            <Text variant="titleLarge">{user?.username || '用户'}</Text>
            <Text style={styles.subText}>{user?.email || '未设置邮箱'}</Text>
            <Chip compact style={styles.roleChip}>
              {{ admin: '管理员', parent: '家长', readonly: '只读' }[user?.role || 'parent'] || user?.role}
            </Chip>
          </View>
        </Card.Content>
      </Card>

      {/* Children profiles */}
      <Card style={styles.card}>
        <Card.Title
          title="孩子档案"
          right={() => (
            <Button compact onPress={openAddDialog} icon="plus">
              添加
            </Button>
          )}
        />
        <Card.Content>
          {children.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptyText}>还没有孩子档案</Text>
              <Button mode="outlined" onPress={openAddDialog} style={styles.addBtn}>
                添加孩子
              </Button>
            </View>
          ) : (
            children.map((child) => (
              <View key={child.id}>
                <List.Item
                  title={child.name}
                  description={`${GRADE_LABELS[child.grade] || `${child.grade}年级`}${child.subjects?.length ? ' · ' + child.subjects.map((s) => SUBJECTS[s] || s).join(', ') : ''}`}
                  left={(props) => (
                    <Avatar.Text
                      {...props}
                      size={40}
                      label={child.name.slice(0, 1)}
                      style={{
                        backgroundColor: activeChild?.id === child.id ? colors.primary : colors.border,
                      }}
                    />
                  )}
                  right={() => (
                    <View style={styles.childActions}>
                      {activeChild?.id === child.id && (
                        <Chip compact style={styles.activeChip} textStyle={{ color: '#fff', fontSize: 11 }}>
                          当前
                        </Chip>
                      )}
                    </View>
                  )}
                  onPress={() => setActiveChild(child)}
                  onLongPress={() => {
                    Alert.alert(child.name, '请选择操作', [
                      { text: '编辑', onPress: () => openEditDialog(child) },
                      { text: '删除', style: 'destructive', onPress: () => handleDelete(child) },
                      { text: '取消', style: 'cancel' },
                    ])
                  }}
                  style={styles.childItem}
                />
                <Divider />
              </View>
            ))
          )}
        </Card.Content>
      </Card>

      {/* Active child detail */}
      {activeChild && (
        <Card style={styles.card}>
          <Card.Title
            title={`${activeChild.name}的信息`}
            right={() => (
              <Button compact onPress={() => openEditDialog(activeChild)} icon="pencil">
                编辑
              </Button>
            )}
          />
          <Card.Content>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>年级</Text>
              <Text>{GRADE_LABELS[activeChild.grade] || `${activeChild.grade}年级`}</Text>
            </View>
            <Divider style={styles.divider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>关注科目</Text>
              <View style={styles.subjectsRow}>
                {(activeChild.subjects || []).map((s) => (
                  <Chip key={s} compact>{SUBJECTS[s] || s}</Chip>
                ))}
                {(!activeChild.subjects || activeChild.subjects.length === 0) && (
                  <Text style={styles.subText}>未设置</Text>
                )}
              </View>
            </View>
            <Divider style={styles.divider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>创建时间</Text>
              <Text>{new Date(activeChild.created_at).toLocaleDateString('zh-CN')}</Text>
            </View>
          </Card.Content>
        </Card>
      )}

      {/* Settings */}
      <Card style={styles.card}>
        <Card.Content>
          <List.Item
            title="关于知学"
            description="K-12 AI辅导学习平台"
            left={(props) => <List.Icon {...props} icon="information-outline" />}
          />
          <Divider />
          <List.Item
            title="退出登录"
            titleStyle={{ color: colors.danger }}
            left={(props) => <List.Icon {...props} icon="logout" color={colors.danger} />}
            onPress={handleLogout}
          />
        </Card.Content>
      </Card>

      {/* Add/Edit Child Dialog */}
      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)}>
          <Dialog.Title>{editingChild ? '编辑孩子' : '添加孩子'}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label="姓名"
              value={name}
              onChangeText={setName}
              mode="outlined"
              style={styles.dialogInput}
            />
            <Text style={styles.dialogLabel}>年级</Text>
            <View style={styles.chipRow}>
              {GRADE_OPTIONS.map((g) => (
                <Chip
                  key={g}
                  selected={grade === g}
                  onPress={() => setGrade(g)}
                  style={styles.chip}
                  compact
                >
                  {GRADE_LABELS[g]}
                </Chip>
              ))}
            </View>
            <Text style={styles.dialogLabel}>关注科目</Text>
            <View style={styles.chipRow}>
              {SUBJECT_KEYS.map((key) => (
                <Chip
                  key={key}
                  selected={selectedSubjects.includes(key)}
                  onPress={() => toggleSubject(key)}
                  style={styles.chip}
                  compact
                >
                  {SUBJECTS[key]}
                </Chip>
              ))}
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDialogVisible(false)}>取消</Button>
            <Button onPress={handleSave} loading={busy} disabled={busy}>
              保存
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  card: { marginBottom: spacing.lg, backgroundColor: colors.surface },
  userSection: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  userInfo: { flex: 1 },
  subText: { color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  roleChip: { alignSelf: 'flex-start', marginTop: spacing.sm },
  emptySection: { alignItems: 'center', paddingVertical: spacing.lg },
  emptyText: { color: colors.textSecondary, marginBottom: spacing.md },
  addBtn: { borderColor: colors.primary },
  childItem: { paddingVertical: spacing.sm },
  childActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  activeChip: { backgroundColor: colors.primary, alignSelf: 'center' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm },
  detailLabel: { color: colors.textSecondary },
  subjectsRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  divider: { marginVertical: 2 },
  dialogInput: { marginBottom: spacing.md },
  dialogLabel: { color: colors.textSecondary, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.xs },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { marginBottom: 2 },
})
