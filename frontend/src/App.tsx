import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/Login';
import DashboardPage from './pages/Dashboard';
import KnowledgePage from './pages/Knowledge';
import ProfilePage from './pages/Profile';
import LearningPage from './pages/Learning';
import TutorPage from './pages/Tutor';
import HomeworkPage from './pages/Homework';
import ErrorBookPage from './pages/ErrorBook';
import PracticePage from './pages/Practice';
import ReportPage from './pages/Report';
import { useAuthStore } from './stores';

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#6366f1',
          borderRadius: 8,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
        },
      }}
    >
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <PrivateRoute>
                <AppLayout />
              </PrivateRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="knowledge" element={<KnowledgePage />} />
            <Route path="learning" element={<LearningPage />} />
            <Route path="tutor" element={<TutorPage />} />
            <Route path="homework" element={<HomeworkPage />} />
            <Route path="errorbook" element={<ErrorBookPage />} />
            <Route path="practice" element={<PracticePage />} />
            <Route path="report" element={<ReportPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ConfigProvider>
  );
}

export default App;
