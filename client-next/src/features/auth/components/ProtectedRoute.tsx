import { useEffect, useState } from 'react'
import { AlertTriangleIcon, Clock3Icon, LoaderCircleIcon } from 'lucide-react'
import { Navigate, Outlet } from 'react-router-dom'

import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { runInBackground } from '@/lib/async'

import { AuthStatusScreen } from './AuthStatusScreen'

type ProtectedRouteProps = {
  allowedRoles?: string[]
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { isLoading, isSignedIn, logout, refetchUser, user, userQuery } =
    useAppAuth()
  const [syncTimedOut, setSyncTimedOut] = useState(false)

  useEffect(() => {
    if (!isLoading) {
      setSyncTimedOut(false)

      return
    }

    const timer = window.setTimeout(() => {
      setSyncTimedOut(true)
    }, 5000)

    return () => {
      window.clearTimeout(timer)
    }
  }, [isLoading])

  if (syncTimedOut && isLoading) {
    return (
      <AuthStatusScreen
        actionLabel="Logout"
        description="The backend account sync did not complete in time. Sign out and try the session again."
        eyebrow="Authentication"
        icon={AlertTriangleIcon}
        onAction={() => {
          runInBackground(logout())
        }}
        title="Account sync timed out"
        tone="danger"
      />
    )
  }

  if (isLoading) {
    return (
      <AuthStatusScreen
        animateIcon
        description="Loading your Clerk session and local account role."
        eyebrow="Authentication"
        icon={LoaderCircleIcon}
        title="Preparing your workspace"
      />
    )
  }

  if (!isSignedIn) {
    return <Navigate to="/login" replace />
  }

  if (userQuery.isError) {
    return (
      <AuthStatusScreen
        actionLabel="Retry"
        description="The app could not load your local account from the backend. Retry the request before continuing."
        eyebrow="Authentication"
        icon={AlertTriangleIcon}
        onAction={() => {
          runInBackground(refetchUser())
        }}
        title="Backend account lookup failed"
        tone="danger"
      />
    )
  }

  if (user?.role === 'unset') {
    return (
      <AuthStatusScreen
        actionLabel="Logout"
        description="Your Clerk account exists, but access is still pending approval from an administrator."
        eyebrow="Authentication"
        icon={Clock3Icon}
        onAction={() => {
          runInBackground(logout())
        }}
        title="Waiting for approval"
      />
    )
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
