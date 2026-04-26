import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { agentsQueryKey, usersQueryKey } from '@/features/users/queries'
import { runAllInBackground } from '@/lib/async'

import { currentUserQueryKey } from './queries'
import { updateCurrentUserStatus } from './services'
import type { AppUser } from './types'

export function useUpdateCurrentUserStatusMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateCurrentUserStatus,
    onSuccess: (user: AppUser) => {
      queryClient.setQueryData(currentUserQueryKey, user)
      runAllInBackground([
        queryClient.invalidateQueries({ queryKey: agentsQueryKey }),
        queryClient.invalidateQueries({ queryKey: usersQueryKey }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ])
      toast.success(`Status changed to ${user.status}`)
    },
    onError: () => {
      toast.error('Failed to update status')
    },
  })
}
