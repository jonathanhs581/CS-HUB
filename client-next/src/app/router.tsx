import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute'
import { PublicRoute } from '@/features/auth/components/PublicRoute'
import { DashboardRoute } from '@/routes/dashboard-route'
import { LoginRoute } from '@/routes/login-route'
import { NotFoundRoute } from '@/routes/not-found-route'
import { SignUpRoute } from '@/routes/sign-up-route'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicRoute />}>
          <Route path="/login/*" element={<LoginRoute />} />
          <Route path="/sign-up/*" element={<SignUpRoute />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<DashboardRoute />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
        </Route>

        <Route path="*" element={<NotFoundRoute />} />
      </Routes>
    </BrowserRouter>
  )
}
