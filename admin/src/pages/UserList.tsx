import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Table, Input, Select, Space, Tag, Switch, Button, Popconfirm, message } from 'antd'
import { SearchOutlined, DeleteOutlined } from '@ant-design/icons'
import { adminService } from '../services/admin'
import type { User } from '../types'

const ROLE_COLORS: Record<string, string> = {
  admin: 'red',
  parent: 'blue',
  readonly: 'orange',
  child: 'default',
}

const ROLE_LABELS: Record<string, string> = {
  admin: '管理员',
  parent: '正常用户',
  readonly: '只读',
  child: '子账号',
}

export default function UserList() {
  const navigate = useNavigate()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<string | undefined>()

  const loadUsers = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminService.listUsers({
        search: search || undefined,
        role: roleFilter,
        limit: 200,
      })
      setUsers(data)
    } finally {
      setLoading(false)
    }
  }, [search, roleFilter])

  useEffect(() => { loadUsers() }, [loadUsers])

  const handleRoleChange = async (userId: number, role: string) => {
    try {
      await adminService.updateRole(userId, role)
      message.success('角色已更新')
      loadUsers()
    } catch (err: any) {
      message.error(err.response?.data?.detail || '更新失败')
    }
  }

  const handleActiveToggle = async (userId: number, active: boolean) => {
    try {
      await adminService.updateActive(userId, active)
      message.success(active ? '已启用' : '已禁用')
      loadUsers()
    } catch (err: any) {
      message.error(err.response?.data?.detail || '操作失败')
    }
  }

  const handleDelete = async (userId: number) => {
    try {
      await adminService.deleteUser(userId)
      message.success('用户已删除')
      loadUsers()
    } catch (err: any) {
      message.error(err.response?.data?.detail || '删除失败')
    }
  }

  const columns = [
    {
      title: 'ID',
      dataIndex: 'id',
      width: 60,
    },
    {
      title: '用户名',
      dataIndex: 'username',
      render: (text: string, record: User) => (
        <a onClick={() => navigate(`/users/${record.id}`)}>{text}</a>
      ),
    },
    {
      title: '邮箱',
      dataIndex: 'email',
      render: (v: string | null) => v || '-',
    },
    {
      title: '角色',
      dataIndex: 'role',
      width: 140,
      render: (role: string, record: User) => (
        <Select
          value={role}
          size="small"
          style={{ width: 120 }}
          onChange={(v) => handleRoleChange(record.id, v)}
          options={[
            { value: 'admin', label: '管理员' },
            { value: 'parent', label: '正常用户' },
            { value: 'readonly', label: '只读' },
          ]}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      width: 80,
      render: (active: boolean, record: User) => (
        <Switch
          checked={active}
          size="small"
          onChange={(v) => handleActiveToggle(record.id, v)}
        />
      ),
    },
    {
      title: '子女数',
      dataIndex: 'children_count',
      width: 80,
    },
    {
      title: '注册时间',
      dataIndex: 'created_at',
      width: 120,
      render: (v: string) => new Date(v).toLocaleDateString('zh-CN'),
    },
    {
      title: '操作',
      width: 80,
      render: (_: unknown, record: User) => (
        <Popconfirm
          title="确认删除该用户？所有数据将被清除。"
          onConfirm={() => handleDelete(record.id)}
          okText="删除"
          okType="danger"
        >
          <Button type="text" danger icon={<DeleteOutlined />} size="small" />
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <h2 style={{ marginBottom: 16 }}>用户管理</h2>
      <Space style={{ marginBottom: 16 }}>
        <Input
          placeholder="搜索用户名/邮箱"
          prefix={<SearchOutlined />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ width: 240 }}
        />
        <Select
          placeholder="全部角色"
          value={roleFilter}
          onChange={setRoleFilter}
          allowClear
          style={{ width: 140 }}
          options={[
            { value: 'admin', label: '管理员' },
            { value: 'parent', label: '正常用户' },
            { value: 'readonly', label: '只读' },
          ]}
        />
      </Space>
      <Table
        dataSource={users}
        columns={columns}
        rowKey="id"
        loading={loading}
        pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 用户` }}
        size="middle"
      />
    </div>
  )
}
