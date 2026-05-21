import React, { useState } from 'react'
import { View, StyleSheet, KeyboardAvoidingView, Platform, TouchableOpacity } from 'react-native'
import { TextInput, Button, Text, HelperText } from 'react-native-paper'
import { useAuthStore } from '../../stores/authStore'
import { authService } from '../../services/auth'
import { colors, spacing, fontSize } from '../../theme'

export default function LoginScreen() {
  const [isRegister, setIsRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { login, isLoading } = useAuthStore()

  const handleSubmit = async () => {
    const trimmed = username.trim()
    if (!trimmed || !password.trim()) {
      setError('请输入用户名和密码')
      return
    }
    if (isRegister && trimmed.length < 2) {
      setError('用户名至少2个字符')
      return
    }
    if (isRegister && password.length < 6) {
      setError('密码至少6个字符')
      return
    }
    if (isRegister && password !== confirmPassword) {
      setError('两次密码不一致')
      return
    }
    setError('')
    setBusy(true)
    try {
      if (isRegister) {
        await authService.register(trimmed, password, email.trim() || undefined)
        await login(trimmed, password)
      } else {
        await login(trimmed, password)
      }
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message || (isRegister ? '注册失败' : '登录失败'))
    } finally {
      setBusy(false)
    }
  }

  const toggleMode = () => {
    setIsRegister(v => !v)
    setError('')
  }

  const loading = isLoading || busy

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.content}>
        <Text style={styles.title}>知学 ZhiXue</Text>
        <Text style={styles.subtitle}>智能学习助手</Text>

        <TextInput
          label="用户名"
          value={username}
          onChangeText={setUsername}
          mode="outlined"
          style={styles.input}
          autoCapitalize="none"
        />
        <TextInput
          label="密码"
          value={password}
          onChangeText={setPassword}
          mode="outlined"
          secureTextEntry
          style={styles.input}
        />
        {isRegister && (
          <>
            <TextInput
              label="确认密码"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              mode="outlined"
              secureTextEntry
              style={styles.input}
            />
            <TextInput
              label="邮箱（选填）"
              value={email}
              onChangeText={setEmail}
              mode="outlined"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
          </>
        )}

        {error ? <HelperText type="error">{error}</HelperText> : null}

        <Button
          mode="contained"
          onPress={handleSubmit}
          loading={loading}
          disabled={loading}
          style={styles.button}
          buttonColor={colors.primary}
        >
          {isRegister ? '注册' : '登录'}
        </Button>

        <TouchableOpacity onPress={toggleMode} style={styles.switchRow}>
          <Text style={styles.switchText}>
            {isRegister ? '已有账号？去登录' : '没有账号？立即注册'}
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: spacing.xl,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.primary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xxl,
  },
  input: {
    marginBottom: spacing.md,
  },
  button: {
    marginTop: spacing.lg,
    paddingVertical: spacing.xs,
  },
  switchRow: {
    marginTop: spacing.lg,
    alignItems: 'center',
  },
  switchText: {
    color: colors.primary,
    fontSize: fontSize.sm,
  },
})