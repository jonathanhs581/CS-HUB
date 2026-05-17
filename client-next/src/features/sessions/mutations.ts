import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { messagesQueryKey } from '@/features/messages/queries'
import { runAllInBackground, runInBackground } from '@/lib/async'

import { useDashboardStore } from './stores/dashboard.store'

import {
  assignContact,
  closeTicket,
  createSession,
  deleteSession,
  reconnectSession,
  renameSession,
  requestNewSessionQr,
  setContactTag,
  transferContact,
} from './services'
import { assignedContactsQueryKey, sessionsQueryKey } from './queries'
import type { Contact, ContactTag, Session } from './types'

type SetContactTagVariables = {
  jid: string
  sessionId: string
  tag: ContactTag | null
}

type CloseTicketVariables = {
  jid: string
  sessionId: string
}

type AssignContactVariables = {
  jid: string
  sessionId: string
  userId: string | null
}

type TransferContactVariables = {
  jid: string
  sessionId: string
  userId: string
}

type CreateSessionVariables = {
  name: string
}

type SessionIdVariables = {
  sessionId: string
}

type RenameSessionVariables = SessionIdVariables & {
  name: string
}

export function useCreateSessionMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createSession,
    onSuccess: (session, variables: CreateSessionVariables) => {
      if (!session.id) return

      queryClient.setQueryData<Session[]>(sessionsQueryKey, (sessions) => [
        ...(sessions ?? []),
        session,
      ])
      toast.success(`${variables.name} created`)
    },
    onError: () => {
      toast.error('Failed to create session')
    },
  })
}

export function useDeleteSessionMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteSession,
    onSuccess: (result, variables: SessionIdVariables) => {
      if (!result.success) return

      queryClient.setQueryData<Session[]>(sessionsQueryKey, (sessions) =>
        sessions?.filter((session) => session.id !== variables.sessionId) ?? [],
      )
      const dashboardState = useDashboardStore.getState()
      if (dashboardState.selectedSessionId === variables.sessionId) {
        dashboardState.setSelectedSessionId(null)
      }
      const sessionsInvalidation = queryClient.invalidateQueries({
        queryKey: ['sessions'],
      })

      runInBackground(sessionsInvalidation)
      toast.success('Session deleted')
    },
    onError: () => {
      toast.error('Failed to delete session')
    },
  })
}

export function useReconnectSessionMutation() {
  return useMutation({
    mutationFn: reconnectSession,
    onSuccess: () => {
      toast.success('Reconnect requested')
    },
    onError: () => {
      toast.error('Failed to reconnect session')
    },
  })
}

export function useRequestNewSessionQrMutation() {
  return useMutation({
    mutationFn: requestNewSessionQr,
    onSuccess: () => {
      toast.success('QR requested')
    },
    onError: () => {
      toast.error('Failed to request QR')
    },
  })
}

export function useRenameSessionMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: renameSession,
    onSuccess: (result, variables: RenameSessionVariables) => {
      if (!result.success) return

      queryClient.setQueryData<Session[]>(sessionsQueryKey, (sessions) => {
        if (!sessions) return []

        return sessions.map((session) => {
          if (session.id !== variables.sessionId) return session

          return { ...session, name: result.name }
        })
      })
      toast.success('Session renamed')
    },
    onError: () => {
      toast.error('Failed to rename session')
    },
  })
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

      runAllInBackground([
        queryClient.invalidateQueries({
          queryKey: assignedContactsQueryKey({
            sessionId: variables.sessionId,
            status: 'open',
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: assignedContactsQueryKey({
            sessionId: variables.sessionId,
            status: 'closed',
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: messagesQueryKey({
            jid: variables.jid,
            sessionId: variables.sessionId,
          }),
        }),
      ])
      toast.success('Ticket closed')
    },
    onError: () => {
      toast.error('Failed to close ticket')
    },
  })
}

export function useAssignContactMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: assignContact,
    onSuccess: (contact: Contact, variables: AssignContactVariables) => {
      invalidateContactLists(queryClient, variables.sessionId)
      queryClient.setQueryData(
        assignedContactsQueryKey({
          sessionId: variables.sessionId,
          status: 'open',
        }),
        (response) => patchAssignedContact(response, contact),
      )
      toast.success(variables.userId ? 'Chat assigned' : 'Assignment removed')
    },
    onError: () => {
      toast.error('Failed to assign chat')
    },
  })
}

export function useTransferContactMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: transferContact,
    onSuccess: (result, variables: TransferContactVariables) => {
      if (!result.success) return

      invalidateContactLists(queryClient, variables.sessionId)
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: messagesQueryKey({
            jid: variables.jid,
            sessionId: variables.sessionId,
          }),
        }),
      )
      useDashboardStore.getState().setSelectedContactKey(null)
      toast.success('Chat transferred')
    },
    onError: () => {
      toast.error('Failed to transfer chat')
    },
  })
}

function invalidateContactLists(queryClient: QueryClient, sessionId: string) {
  runAllInBackground([
    queryClient.invalidateQueries({
      predicate: (query) => {
        const params = query.queryKey[2]

        return (
          query.queryKey[0] === 'sessions' &&
          query.queryKey[1] === 'assigned-contacts' &&
          isAssignedContactsKeyParams(params, sessionId)
        )
      },
    }),
  ])
}

function isAssignedContactsKeyParams(value: unknown, sessionId: string) {
  if (!value || typeof value !== 'object') return false

  const params = value as { sessionId?: unknown }
  return (
    params.sessionId === sessionId ||
    params.sessionId === null ||
    params.sessionId === 'all'
  )
}

function patchAssignedContact(response: unknown, contact: Contact) {
  if (!isContactsResponse(response)) return response

  const exists = response.data.some(
    (item) => item.session_id === contact.session_id && item.jid === contact.jid,
  )

  if (!exists) {
    return {
      ...response,
      data: [contact, ...response.data],
    }
  }

  return {
    ...response,
    data: response.data.map((item) => {
      const isMatchingContact =
        item.session_id === contact.session_id && item.jid === contact.jid

      if (!isMatchingContact) return item

      return contact
    }),
  }
}

function patchContactTag(
  response: unknown,
  variables: SetContactTagVariables,
) {
  if (!isContactsResponse(response)) return response

  return {
    ...response,
    data: response.data.map((contact) => {
      const isMatchingContact =
        contact.session_id === variables.sessionId && contact.jid === variables.jid

      if (!isMatchingContact) return contact

      return { ...contact, tag: variables.tag }
    }),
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
