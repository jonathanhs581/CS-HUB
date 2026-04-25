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
  const isLoading =
    !isClerkReady ||
    (isSignedIn && (userQuery.isPending || (userQuery.isFetching && !userQuery.data)))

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
