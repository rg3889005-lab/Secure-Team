import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import AppLayout from '../layouts/AppLayout';
import ProtectedRoute from './ProtectedRoute';
import AdminRoute from './AdminRoute';

// Route-level code splitting for fast initial page loads
const Login = lazy(() => import('../pages/auth/Login'));
const Register = lazy(() => import('../pages/auth/Register'));
const VerifyEmail = lazy(() => import('../pages/auth/VerifyEmail'));
const ForgotPassword = lazy(() => import('../pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/auth/ResetPassword'));

const LandingPage = lazy(() => import('../pages/public/LandingPage'));
const PrivacyPolicy = lazy(() => import('../pages/public/PrivacyPolicy'));
const TermsOfService = lazy(() => import('../pages/public/TermsOfService'));

const Dashboard = lazy(() => import('../pages/user/Dashboard'));
const Projects = lazy(() => import('../pages/user/Projects'));
const ProjectWorkspace = lazy(() => import('../pages/user/ProjectWorkspace'));
const ProjectInvitations = lazy(() => import('../pages/user/ProjectInvitations'));
const Organizations = lazy(() => import('../pages/user/Organizations'));
const AICopilot = lazy(() => import('../pages/user/AICopilot'));
const EnterpriseModules = lazy(() => import('../pages/user/EnterpriseModules'));
const Documents = lazy(() => import('../pages/user/Documents'));
const Whiteboard = lazy(() => import('../pages/user/Whiteboard'));
const Meetings = lazy(() => import('../pages/user/Meetings'));
const DirectMessages = lazy(() => import('../pages/user/DirectMessages'));
const MembersDirectory = lazy(() => import('../pages/user/MembersDirectory'));
const Tasks = lazy(() => import('../pages/user/Tasks'));
const Files = lazy(() => import('../pages/user/Files'));
const Profile = lazy(() => import('../pages/user/Profile'));

const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const SecurityCenter = lazy(() => import('../pages/admin/SecurityCenter'));
const UserManagement = lazy(() => import('../pages/admin/UserManagement'));
const AuditLogs = lazy(() => import('../pages/admin/AuditLogs'));
const AdminAnalytics = lazy(() => import('../pages/admin/AdminAnalytics'));
const Broadcasts = lazy(() => import('../pages/admin/Broadcasts'));

function PageFallback() {
  return (
    <div style={{
      minHeight: '50vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      color: 'var(--text-muted)',
    }}>
      <Loader2 size={28} className="animate-spin" color="var(--primary)" />
      <span style={{ fontSize: '0.85rem' }}>Loading workspace view...</span>
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public Landing Page */}
        <Route path="/" element={<LandingPage />} />

        {/* Public / Authentication Routes */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Route>

        {/* Public Legal Pages */}
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />

        {/* Protected User Workspace Routes */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
          <Route path="/invitations" element={<ProjectInvitations />} />
          <Route path="/organizations" element={<Organizations />} />
          <Route path="/ai" element={<AICopilot />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/whiteboard" element={<Whiteboard />} />
          <Route path="/meetings" element={<Meetings />} />
          <Route path="/enterprise" element={<EnterpriseModules />} />
          <Route path="/messages" element={<DirectMessages />} />
          <Route path="/chat" element={<DirectMessages />} />
          <Route path="/members" element={<MembersDirectory />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/files" element={<Files />} />
          <Route path="/profile" element={<Profile />} />

          {/* Protected Admin Routes */}
          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/admin/security" element={<AdminRoute><SecurityCenter /></AdminRoute>} />
          <Route path="/admin/users" element={<AdminRoute><UserManagement /></AdminRoute>} />
          <Route path="/admin/audit-logs" element={<AdminRoute><AuditLogs /></AdminRoute>} />
          <Route path="/admin/analytics" element={<AdminRoute><AdminAnalytics /></AdminRoute>} />
          <Route path="/admin/broadcasts" element={<AdminRoute><Broadcasts /></AdminRoute>} />
        </Route>

        {/* 404 Fallback */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
