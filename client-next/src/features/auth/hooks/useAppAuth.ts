import { useAuth as useClerkAuth, useClerk, useUser } from '@clerk/clerk-react'

import { useCurrentUserQuery } from '@/features/auth/queries'

export function useAppAuth() {
  const clerkAuth = useClerkAuth()
  const clerk = useClerk()
  const { isLoaded: isUserLoaded, user: clerkUser } = useUser()
  const userQuery = useCurrentUserQuery()

  const isSignedIn = Boolean(clerkAuth.isSignedIn)
  const isClerkReady = clerkAuth.isLoaded && isUserLoaded
  const user = isSignedIn ? userQuery.data ?? null : null
  const isInitialUserLoad = userQuery.isPending
  const isRefreshingMissingUser = userQuery.isFetching && !userQuery.data
  const isBackendUserLoading =
    isSignedIn && (isInitialUserLoad || isRefreshingMissingUser)
  const isLoading = !isClerkReady || isBackendUserLoading

  return {
    clerkUser,
    isLoading,
    isSignedIn,
    logout: () => clerk.signOut(),
    refetchUser: userQuery.refetch,
    user,
    userQuery,
  }
}
