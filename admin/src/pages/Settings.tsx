import { useState, useEffect } from 'react'
import { Card, Switch, message, Typography, Space, Divider, Alert } from 'antd'
import { LockOutlined, UnlockOutlined } from '@ant-design/icons'
import { adminService } from '../services/admin'
import type { SystemSettings } from '../types'

const { Title, Text } = Typography

export default function Settings() {
  const [settings, setSettings] = useState<SystemSettings | null>(null)
  const [loading, setLoading] = useState(false)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    loadSettings()
  }, [])

  const loadSettings = async () => {
    setLoading(true)
    try {
      const data = await adminService.getSettings()
      setSettings(data)
    } catch (err: any) {
      message.error(err.response?.data?.detail || '加载设置失败')
    } finally {
      setLoading(false)
    }
  }

  const handleToggleRegistration = async (checked: boolean) => {
    setUpdating(true)
    try {
      const updated = await adminService.updateSettings({ registration_enabled: checked })
      setSettings(updated)
      message.success(checked ? '已开放注册' : '已关闭注册')
    } catch (err: any) {
      message.error(err.response?.data?.detail || '更新失败')
    } finally {
      setUpdating(false)
    }
  }

  return (
    <div style={{ padding: 24 }}>
      <Title level={2}>系统设置</Title>

      <Card loading={loading} style={{ maxWidth: 800 }}>
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <div>
            <Space align="start" size="large">
              <div style={{ fontSize: 40, color: settings?.registration_enabled ? '#52c41a' : '#ff4d4f' }}>
                {settings?.registration_enabled ? <UnlockOutlined /> : <LockOutlined />}
              </div>
              <div style={{ flex: 1 }}>
                <Space direction="vertical" size={4}>
                  <Title level={4} style={{ margin: 0 }}>用户注册</Title>
                  <Text type="secondary">
                    控制是否允许新用户通过注册页面创建账号
                  </Text>
                </Space>
              </div>
              <Switch
                checked={settings?.registration_enabled}
                onChange={handleToggleRegistration}
                loading={updating}
                checkedChildren="开放"
                unCheckedChildren="关闭"
                style={{ minWidth: 60 }}
              />
            </Space>
          </div>

          <Divider />

          {settings?.registration_enabled ? (
            <Alert
              message="注册已开放"
              description="任何人都可以通过前端注册页面创建新账号。如需限制用户注册，请关闭此开关。"
              type="success"
              showIcon
            />
          ) : (
            <Alert
              message="注册已关闭"
              description="新用户无法通过注册页面创建账号。现有用户不受影响。管理员仍可通过后台脚本创建用户。"
              type="warning"
              showIcon
            />
          )}
          
          {settings && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              最后更新: {new Date(settings.updated_at).toLocaleString('zh-CN')}
            </Text>
          )}
        </Space>
      </Card>
    </div>
  )
}
