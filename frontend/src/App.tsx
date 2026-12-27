import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { ToastProvider } from './hooks/useToast';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AIAnalysisPage } from './pages/AIAnalysisPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BulkImportPage } from './pages/BulkImportPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ModelManagementPage } from './pages/ModelManagementPage';
import { ModerationQueuePage } from './pages/ModerationQueuePage';
import { MyReportsPage } from './pages/MyReportsPage';
import { PolicyGuidePage } from './pages/PolicyGuidePage';
import { ReportDetailPage } from './pages/ReportDetailPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { UserPortalPage } from './pages/UserPortalPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading session...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RoleHome() {
  const { user } = useAuth();
  if (user?.role === 'user') {
    return <UserPortalPage />;
  }
  if (user?.role === 'moderator') {
    return <Navigate to="/queue" replace />;
  }
  return <DashboardPage />;
}

function PublicLandingOrApp() {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading session...</div>;
  }
  if (!user) {
    return <LandingPage />;
  }
  return <DashboardLayout />;
}

function StaffRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role === 'user') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/overview" element={<LandingPage />} />

      {/* Public Landing Page at "/" when signed out; Authenticated RoleHome inside DashboardLayout when signed in */}
      <Route path="/" element={<PublicLandingOrApp />}>
        <Route index element={<RoleHome />} />
      </Route>

      <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
        <Route path="/bulk-import" element={<BulkImportPage />} />
        <Route path="/my-reports" element={<MyReportsPage />} />
        <Route path="/policies" element={<PolicyGuidePage />} />
        <Route path="/reports" element={<StaffRoute><ReportsPage /></StaffRoute>} />
        <Route path="/reports/:id" element={<StaffRoute><ReportDetailPage /></StaffRoute>} />
        <Route path="/ai-analysis" element={<StaffRoute><AIAnalysisPage /></StaffRoute>} />
        <Route path="/queue" element={<StaffRoute><ModerationQueuePage /></StaffRoute>} />
        <Route path="/analytics" element={<StaffRoute><AnalyticsPage /></StaffRoute>} />
        <Route path="/audit-logs" element={<StaffRoute><AuditLogsPage /></StaffRoute>} />
        <Route path="/models" element={<StaffRoute><ModelManagementPage /></StaffRoute>} />
        <Route path="/settings" element={<StaffRoute><SettingsPage /></StaffRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
