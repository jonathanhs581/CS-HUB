import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute'
import { PublicRoute } from '@/features/auth/components/PublicRoute'
import { AuditLogsRoute } from '@/routes/audit-logs-route'
import { CannedResponsesRoute } from '@/routes/canned-responses-route'
import { DashboardRoute } from '@/routes/dashboard-route'
import { ExecutiveDashboardRoute } from '@/routes/executive-dashboard-route'
import { LoginRoute } from '@/routes/login-route'
import { MonitoringRoute } from '@/routes/monitoring-route'
import { NotFoundRoute } from '@/routes/not-found-route'
import { SettingsRoute } from '@/routes/settings-route'
import { SignUpRoute } from '@/routes/sign-up-route'
import { UsersRoute } from '@/routes/users-route'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicRoute />}>
          <Route path="/login/*" element={<LoginRoute />} />
          <Route path="/sign-up/*" element={<SignUpRoute />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardRoute />} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<AppShell />}>
            <Route path="/audit-logs" element={<AuditLogsRoute />} />
            <Route path="/users" element={<UsersRoute />} />
            <Route path="/settings" element={<SettingsRoute />} />
          </Route>
        </Route>

        <Route
          element={<ProtectedRoute allowedRoles={['super_admin', 'supervisor']} />}
        >
          <Route element={<AppShell />}>
            <Route path="/canned-responses" element={<CannedResponsesRoute />} />
            <Route
              path="/executive-dashboard"
              element={<ExecutiveDashboardRoute />}
            />
            <Route path="/monitoring" element={<MonitoringRoute />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundRoute />} />
      </Routes>
    </BrowserRouter>
  )
}
