import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { agentsQueryKey, usersQueryKey } from '@/features/users/queries'

import { currentUserQueryKey } from './queries'
import { updateCurrentUserStatus } from './services'
import type { AppUser } from './types'

export function useUpdateCurrentUserStatusMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateCurrentUserStatus,
    onSuccess: (user: AppUser) => {
      queryClient.setQueryData(currentUserQueryKey, user)
      void queryClient.invalidateQueries({ queryKey: agentsQueryKey })
      void queryClient.invalidateQueries({ queryKey: usersQueryKey })
      void queryClient.invalidateQueries({ queryKey: ['monitoring'] })
      toast.success(`Status changed to ${user.status}`)
    },
    onError: () => {
      toast.error('Failed to update status')
    },
  })
}
