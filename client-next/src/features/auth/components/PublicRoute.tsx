import { LoaderCircleIcon } from 'lucide-react'
import { Navigate, Outlet } from 'react-router-dom'

import { useAppAuth } from '@/features/auth/hooks/useAppAuth'

import { AuthStatusScreen } from './AuthStatusScreen'

export function PublicRoute() {
  const { isLoading, isSignedIn } = useAppAuth()

  if (isLoading) {
    return (
      <AuthStatusScreen
        animateIcon
        description="Loading your Clerk session before the authentication screens mount."
        eyebrow="Authentication"
        icon={LoaderCircleIcon}
        title="Preparing sign-in"
      />
    )
  }

  if (isSignedIn) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
