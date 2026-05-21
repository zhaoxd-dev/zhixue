import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import { Layout, Menu, theme, Avatar, Dropdown, Space, Typography, Select } from 'antd';
import {
  DashboardOutlined,
  UserOutlined,
  LogoutOutlined,
  ApartmentOutlined,
  BookOutlined,
  RobotOutlined,
  FormOutlined,
  FileExclamationOutlined,
  ThunderboltOutlined,
  BarChartOutlined,
} from '@ant-design/icons';
import { useChildStore, useAuthStore } from '../stores';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const menuItems = [
  { key: '/', icon: <DashboardOutlined />, label: '学习概览' },
  { key: '/knowledge', icon: <ApartmentOutlined />, label: '知识体系' },
  { key: '/learning', icon: <BookOutlined />, label: '学习记录' },
  { key: '/tutor', icon: <RobotOutlined />, label: 'AI 辅导' },
  { key: '/homework', icon: <FormOutlined />, label: '作业解析' },
  { key: '/errorbook', icon: <FileExclamationOutlined />, label: '错题记录' },
  { key: '/practice', icon: <ThunderboltOutlined />, label: '举一反三' },
  { key: '/report', icon: <BarChartOutlined />, label: '学习报告' },
  { key: '/profile', icon: <UserOutlined />, label: '孩子档案' },
];

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const { token: themeToken } = theme.useToken();
  const navigate = useNavigate();
  const location = useLocation();
  const { children, activeChild, setActiveChild, fetchChildren } = useChildStore();
  const { user, logout, fetchUser } = useAuthStore();

  useEffect(() => {
    fetchUser();
    fetchChildren();
  }, []);

  const handleMenuClick = ({ key }: { key: string }) => navigate(key);

  const userMenuItems = [
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录',
      onClick: () => {
        logout();
        navigate('/login');
      },
    },
  ];

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        style={{ background: themeToken.colorBgContainer }}
      >
        <div
          style={{
            height: 64,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderBottom: `1px solid ${themeToken.colorBorderSecondary}`,
          }}
        >
          <Text strong style={{ fontSize: collapsed ? 16 : 20, color: themeToken.colorPrimary }}>
            {collapsed ? '知' : '知学 ZhiXue'}
          </Text>
        </div>
        <Menu
          mode="inline"
          selectedKeys={[location.pathname]}
          items={menuItems}
          onClick={handleMenuClick}
          style={{ borderRight: 0 }}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: themeToken.colorBgContainer,
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `1px solid ${themeToken.colorBorderSecondary}`,
          }}
        >
          <Space>
            {children.length > 0 && (
              <Select
                value={activeChild?.id}
                onChange={(id) => {
                  const child = children.find((c) => c.id === id);
                  if (child) setActiveChild(child);
                }}
                style={{ width: 160 }}
                placeholder="选择孩子"
                options={children.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.grade}年级)`,
                }))}
              />
            )}
          </Space>
          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Space style={{ cursor: 'pointer' }}>
              <Avatar icon={<UserOutlined />} />
              <Text>{user?.username}</Text>
            </Space>
          </Dropdown>
        </Header>
        <Content style={{ margin: 24, minHeight: 280 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
