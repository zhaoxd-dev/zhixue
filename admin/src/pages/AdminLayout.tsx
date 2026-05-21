import { useEffect } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, Button, Space, Typography } from 'antd'
import {
  DashboardOutlined,
  TeamOutlined,
  LogoutOutlined,
  SettingOutlined,
} from '@ant-design/icons'
import { useAuthStore } from '../stores/authStore'

const { Header, Sider, Content } = Layout
const { Text } = Typography

export default function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { username, logout, checkAuth } = useAuthStore()

  useEffect(() => {
    checkAuth().then((ok) => {
      if (!ok) navigate('/login', { replace: true })
    })
  }, [])

  const menuItems = [
    { key: '/', icon: <DashboardOutlined />, label: '系统概览' },
    { key: '/users', icon: <TeamOutlined />, label: '用户管理' },
    { key: '/settings', icon: <SettingOutlined />, label: '系统设置' },
  ]

  const getSelectedKey = () => {
    if (location.pathname.startsWith('/users')) return '/users'
    if (location.pathname.startsWith('/settings')) return '/settings'
    return '/'
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider theme="dark" width={200}>
        <div style={{ padding: '16px 24px', color: '#fff', fontSize: 18, fontWeight: 600 }}>
          <SettingOutlined /> 知学管理
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[getSelectedKey()]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header style={{ background: '#fff', padding: '0 24px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Space>
            <Text>{username}</Text>
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={() => { logout(); navigate('/login') }}
            >
              退出
            </Button>
          </Space>
        </Header>
        <Content style={{ margin: 24, padding: 24, background: '#fff', borderRadius: 8 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
