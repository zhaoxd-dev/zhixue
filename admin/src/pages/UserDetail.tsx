import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Card, Descriptions, Tag, Table, Statistic, Row, Col, Button, Spin, Space } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { adminService } from '../services/admin'
import type { UserDetail as UserDetailType } from '../types'

const ROLE_LABELS: Record<string, string> = {
  admin: '管理员',
  parent: '正常用户',
  readonly: '只读',
  child: '子账号',
}

const GRADE_LABELS: Record<number, string> = {
  1: '一年级', 2: '二年级', 3: '三年级', 4: '四年级', 5: '五年级', 6: '六年级',
  7: '初一', 8: '初二', 9: '初三', 10: '高一', 11: '高二', 12: '高三',
}

export default function UserDetail() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const [user, setUser] = useState<UserDetailType | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!userId) return
    adminService.getUserDetail(Number(userId)).then(setUser).finally(() => setLoading(false))
  }, [userId])

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '80px auto' }} />
  if (!user) return <div>用户不存在</div>

  return (
    <div>
      <Button icon={<ArrowLeftOutlined />} type="text" onClick={() => navigate('/users')} style={{ marginBottom: 16 }}>
        返回列表
      </Button>

      <Card title="基本信息" style={{ marginBottom: 16 }}>
        <Descriptions column={2}>
          <Descriptions.Item label="ID">{user.id}</Descriptions.Item>
          <Descriptions.Item label="用户名">{user.username}</Descriptions.Item>
          <Descriptions.Item label="邮箱">{user.email || '-'}</Descriptions.Item>
          <Descriptions.Item label="角色">
            <Tag color={user.role === 'admin' ? 'red' : user.role === 'readonly' ? 'orange' : 'blue'}>
              {ROLE_LABELS[user.role] || user.role}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color={user.is_active ? 'green' : 'default'}>
              {user.is_active ? '正常' : '已禁用'}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="注册时间">
            {new Date(user.created_at).toLocaleString('zh-CN')}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={6}>
          <Card><Statistic title="子女数" value={user.children_count} /></Card>
        </Col>
        <Col span={6}>
          <Card><Statistic title="错题数" value={user.error_count} /></Card>
        </Col>
        <Col span={6}>
          <Card><Statistic title="AI对话数" value={user.session_count} /></Card>
        </Col>
        <Col span={6}>
          <Card><Statistic title="知识点总数" value={user.knowledge_point_count} /></Card>
        </Col>
      </Row>
      
      {user.children.length > 0 && (
        <Card title="子女列表">
          <Table
            dataSource={user.children}
            rowKey="id"
            pagination={false}
            size="small"
            columns={[
              { title: '姓名', dataIndex: 'name' },
              { title: '年级', dataIndex: 'grade', render: (g: number) => GRADE_LABELS[g] || `${g}年级` },
              {
                title: '学科',
                dataIndex: 'subjects',
                render: (s: string[] | null) => (
                  <Space size={4} wrap>
                    {(s || []).map((sub) => <Tag key={sub}>{sub}</Tag>)}
                  </Space>
                ),
              },
              { title: '创建时间', dataIndex: 'created_at', render: (v: string) => new Date(v).toLocaleDateString('zh-CN') },
            ]}
          />
        </Card>
      )}
    </div>
  )
}
