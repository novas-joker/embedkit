import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { BillingPage } from './pages/BillingPage';
import { ComponentsPage } from './pages/ComponentsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FlowBuilderPage } from './pages/FlowBuilderPage';
import { FlowsPage } from './pages/FlowsPage';
import { SettingsPage, TeamPage } from './pages/OrganizationPages';
import { ProjectDetailPage, ProjectsPage } from './pages/ProjectsPage';
import { SandboxPage } from './pages/SandboxPage';
import { SdkCenterPage } from './pages/SdkCenterPage';
import { SessionsPage } from './pages/SessionsPage';
import { ThemesPage } from './pages/ThemesPage';
import { WebhooksPage } from './pages/WebhooksPage';
import { useAppStore } from './store/useAppStore';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, authChecked } = useAppStore();
  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[13px] text-[#6B7280] bg-white">
        Loading EmbedKit...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  const checkAuth = useAppStore((s) => s.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        <Route
          path="/"
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectDetailPage />} />
          <Route path="projects/:projectId/flows" element={<FlowsPage />} />
          <Route path="projects/:projectId/flows/:flowId/builder" element={<FlowBuilderPage />} />
          <Route path="projects/:projectId/components" element={<ComponentsPage />} />
          <Route path="projects/:projectId/themes" element={<ThemesPage />} />
          <Route path="projects/:projectId/integrations" element={<SandboxPage />} />
          <Route path="projects/:projectId/sdk" element={<SdkCenterPage />} />
          <Route path="projects/:projectId/sessions" element={<SessionsPage />} />
          <Route path="projects/:projectId/analytics" element={<AnalyticsPage />} />
          <Route path="projects/:projectId/webhooks" element={<WebhooksPage />} />
          <Route path="projects/:projectId/settings" element={<SettingsPage />} />
          <Route path="organization/team" element={<TeamPage />} />
          <Route path="organization/billing" element={<BillingPage />} />
          <Route path="organization/settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
