import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { messagesQueryKey } from '@/features/messages/queries'

import { closeTicket, setContactTag } from './services'
import { assignedContactsQueryKey } from './queries'
import type { ContactTag } from './types'

type SetContactTagVariables = {
  jid: string
  sessionId: string
  tag: ContactTag | null
}

type CloseTicketVariables = {
  jid: string
  sessionId: string
}

export function useSetContactTagMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: setContactTag,
    onSuccess: (result, variables: SetContactTagVariables) => {
      if (!result.success) return

      for (const status of ['open', 'closed'] as const) {
        queryClient.setQueryData(
          assignedContactsQueryKey({ sessionId: variables.sessionId, status }),
          (response) => patchContactTag(response, variables),
        )
      }

      toast.success(variables.tag ? 'Tag updated' : 'Tag removed')
    },
    onError: () => {
      toast.error('Failed to update tag')
    },
  })
}

export function useCloseTicketMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: closeTicket,
    onSuccess: (result, variables: CloseTicketVariables) => {
      if (!result.success) return

      void queryClient.invalidateQueries({
        queryKey: assignedContactsQueryKey({
          sessionId: variables.sessionId,
          status: 'open',
        }),
      })
      void queryClient.invalidateQueries({
        queryKey: assignedContactsQueryKey({
          sessionId: variables.sessionId,
          status: 'closed',
        }),
      })
      void queryClient.invalidateQueries({
        queryKey: messagesQueryKey({
          jid: variables.jid,
          sessionId: variables.sessionId,
        }),
      })
      toast.success('Ticket closed')
    },
    onError: () => {
      toast.error('Failed to close ticket')
    },
  })
}

function patchContactTag(
  response: unknown,
  variables: SetContactTagVariables,
) {
  if (!isContactsResponse(response)) return response

  return {
    ...response,
    data: response.data.map((contact) =>
      contact.session_id === variables.sessionId && contact.jid === variables.jid
        ? { ...contact, tag: variables.tag }
        : contact,
    ),
  }
}

function isContactsResponse(
  response: unknown,
): response is { data: Array<{ jid: string; session_id: string; tag?: ContactTag | null }> } {
  return Boolean(
    response &&
      typeof response === 'object' &&
      'data' in response &&
      Array.isArray((response as { data?: unknown }).data),
  )
}
