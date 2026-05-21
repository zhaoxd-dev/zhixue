import { useEffect, useState } from 'react'
import { Row, Col, Card, Statistic, Spin } from 'antd'
import {
  TeamOutlined,
  UserOutlined,
  EyeOutlined,
  SafetyCertificateOutlined,
  BookOutlined,
  FileExclamationOutlined,
  MessageOutlined,
  ExperimentOutlined,
} from '@ant-design/icons'
import { adminService } from '../services/admin'
import type { SystemStats } from '../types'

export default function Dashboard() {
  const [stats, setStats] = useState<SystemStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    adminService.getStats().then(setStats).finally(() => setLoading(false))
  }, [])

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '80px auto' }} />
  if (!stats) return null

  const cards = [
    { title: '注册用户', value: stats.total_users, icon: <TeamOutlined />, color: '#6366f1' },
    { title: '活跃用户', value: stats.active_users, icon: <UserOutlined />, color: '#52c41a' },
    { title: '只读用户', value: stats.readonly_users, icon: <EyeOutlined />, color: '#faad14' },
    { title: '管理员', value: stats.admin_users, icon: <SafetyCertificateOutlined />, color: '#f5222d' },
    { title: '学生档案', value: stats.total_children, icon: <UserOutlined />, color: '#1890ff' },
    { title: '知识点', value: stats.total_knowledge_points, icon: <BookOutlined />, color: '#722ed1' },
    { title: '错题条目', value: stats.total_error_entries, icon: <FileExclamationOutlined />, color: '#eb2f96' },
    { title: 'AI对话', value: stats.total_chat_sessions, icon: <MessageOutlined />, color: '#13c2c2' },
    { title: '练习题', value: stats.total_practice_problems, icon: <ExperimentOutlined />, color: '#fa8c16' },
  ]

  return (
    <div>
      <h2 style={{ marginBottom: 24 }}>系统概览</h2>
      <Row gutter={[16, 16]}>
        {cards.map((c) => (
          <Col xs={24} sm={12} md={8} key={c.title}>
            <Card>
              <Statistic
                title={c.title}
                value={c.value}
                prefix={<span style={{ color: c.color }}>{c.icon}</span>}
              />
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  )
}
