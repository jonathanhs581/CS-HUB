import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute'
import { PublicRoute } from '@/features/auth/components/PublicRoute'

const AuditLogsRoute = lazy(() =>
  import('@/routes/audit-logs-route').then((module) => ({
    default: module.AuditLogsRoute,
  })),
)
const CannedResponsesRoute = lazy(() =>
  import('@/routes/canned-responses-route').then((module) => ({
    default: module.CannedResponsesRoute,
  })),
)
const DashboardRoute = lazy(() =>
  import('@/routes/dashboard-route').then((module) => ({
    default: module.DashboardRoute,
  })),
)
const ExecutiveDashboardRoute = lazy(() =>
  import('@/routes/executive-dashboard-route').then((module) => ({
    default: module.ExecutiveDashboardRoute,
  })),
)
const LandingRoute = lazy(() =>
  import('@/routes/landing-route').then((module) => ({
    default: module.LandingRoute,
  })),
)
const LoginRoute = lazy(() =>
  import('@/routes/login-route').then((module) => ({
    default: module.LoginRoute,
  })),
)
const MonitoringRoute = lazy(() =>
  import('@/routes/monitoring-route').then((module) => ({
    default: module.MonitoringRoute,
  })),
)
const NotFoundRoute = lazy(() =>
  import('@/routes/not-found-route').then((module) => ({
    default: module.NotFoundRoute,
  })),
)
const SettingsRoute = lazy(() =>
  import('@/routes/settings-route').then((module) => ({
    default: module.SettingsRoute,
  })),
)
const SignUpRoute = lazy(() =>
  import('@/routes/sign-up-route').then((module) => ({
    default: module.SignUpRoute,
  })),
)
const UsersRoute = lazy(() =>
  import('@/routes/users-route').then((module) => ({
    default: module.UsersRoute,
  })),
)

function RouteFallback() {
  return (
    <div className="grid min-h-48 place-items-center" role="status" aria-label="Loading page">
      <div className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
    </div>
  )
}

function withRouteFallback(element: ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/landing" element={withRouteFallback(<LandingRoute />)} />

        <Route element={<PublicRoute />}>
          <Route path="/login/*" element={withRouteFallback(<LoginRoute />)} />
          <Route path="/sign-up/*" element={withRouteFallback(<SignUpRoute />)} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/" element={withRouteFallback(<DashboardRoute />)} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<AppShell />}>
            <Route
              path="/audit-logs"
              element={withRouteFallback(<AuditLogsRoute />)}
            />
            <Route path="/users" element={withRouteFallback(<UsersRoute />)} />
            <Route path="/settings" element={withRouteFallback(<SettingsRoute />)} />
          </Route>
        </Route>

        <Route
          element={<ProtectedRoute allowedRoles={['super_admin', 'supervisor']} />}
        >
          <Route element={<AppShell />}>
            <Route
              path="/canned-responses"
              element={withRouteFallback(<CannedResponsesRoute />)}
            />
            <Route
              path="/executive-dashboard"
              element={withRouteFallback(<ExecutiveDashboardRoute />)}
            />
            <Route
              path="/monitoring"
              element={withRouteFallback(<MonitoringRoute />)}
            />
          </Route>
        </Route>

        <Route path="*" element={withRouteFallback(<NotFoundRoute />)} />
      </Routes>
    </BrowserRouter>
  )
}
