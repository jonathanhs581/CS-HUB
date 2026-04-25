import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react'
import { useQuery } from '@tanstack/react-query'

import { getCurrentUser } from '@/features/auth/services'

const currentUserQueryKey = ['auth', 'me'] as const

export function useCurrentUserQuery() {
  const { isLoaded, isSignedIn } = useClerkAuth()
  const { isLoaded: isUserLoaded } = useUser()

  return useQuery({
    enabled: isLoaded && isUserLoaded && isSignedIn,
    queryFn: getCurrentUser,
    queryKey: currentUserQueryKey,
    staleTime: 5 * 60_000,
  })
}
