import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { assignedContactsQueryKey } from '@/features/sessions/queries'

import { messagesQueryKey } from './queries'
import { sendMediaMessage } from './services'

type SendMediaVariables = {
  caption?: string
  file: File
  jid: string
  sessionId: string
}

export function useSendMediaMessageMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: sendMediaMessage,
    onSuccess: (result, variables: SendMediaVariables) => {
      if (!result.messageId) return

      void queryClient.invalidateQueries({
        queryKey: messagesQueryKey({
          jid: variables.jid,
          sessionId: variables.sessionId,
        }),
      })
      void queryClient.invalidateQueries({
        queryKey: assignedContactsQueryKey({
          sessionId: variables.sessionId,
          status: 'open',
        }),
      })
      toast.success('Media sent')
    },
    onError: () => {
      toast.error('Failed to send media')
    },
  })
}
