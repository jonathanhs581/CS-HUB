import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  assignedContactsQueryKey,
  sessionsQueryKey,
} from '@/features/sessions/queries'
import { runInBackground } from '@/lib/async'

import { assignQueueTicket, resetMonitoringUnread } from './services'

export function useAssignQueueTicketMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: assignQueueTicket,
    onSuccess: (result, variables) => {
      if (!result) return

      runInBackground(queryClient.invalidateQueries({ queryKey: ['monitoring'] }))
      runInBackground(queryClient.invalidateQueries({
        queryKey: assignedContactsQueryKey({
          sessionId: variables.sessionId,
          status: 'open',
        }),
      }))
      toast.success('Ticket assigned')
    },
    onError: () => {
      toast.error('Failed to assign ticket')
    },
  })
}

export function useResetMonitoringUnreadMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: resetMonitoringUnread,
    onSuccess: (result) => {
      if (!result.success) return

      runInBackground(queryClient.invalidateQueries({ queryKey: ['monitoring'] }))
      runInBackground(queryClient.invalidateQueries({ queryKey: sessionsQueryKey }))
      runInBackground(queryClient.invalidateQueries({ queryKey: ['sessions'], exact: false }))
      toast.success('Unread counts reset')
    },
    onError: () => {
      toast.error('Failed to reset unread counts')
    },
  })
}
