import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useAuth as useClerkAuth } from '@clerk/clerk-react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import { toast } from 'sonner'

import { API_BASE } from '@/config/env'
import { currentUserQueryKey } from '@/features/auth/queries'
import type { AppUser } from '@/features/auth/types'
import {
  messagesQueryKey,
  type MessagesQueryKeyParams,
} from '@/features/messages/queries'
import type { Message } from '@/features/messages/types'
import { markContactRead } from '@/features/sessions/services'
import { useDashboardStore } from '@/features/sessions/stores/dashboard.store'
import { runAllInBackground, runInBackground } from '@/lib/async'
import { usePreferencesStore } from '@/stores/preferences.store'

import type {
  ConnectionStatusEvent,
  ContactAssignedEvent,
  ContactTaggedEvent,
  HistorySyncEvent,
  MessageErrorEvent,
  MessageSentEvent,
  NewMessageEvent,
  QrEvent,
  RoleChangedEvent,
  TicketClosedEvent,
  UnreadUpdateEvent,
  UserStatusUpdateEvent,
} from '../types'
import {
  appendMessageOnce,
  mapMessageSentEventToMessage,
  mapNewMessageEventToMessage,
} from '../utils'

type RealtimeContextValue = {
  isConnected: boolean
  sendMessage: (payload: {
    jid: string
    sessionId: string
    text: string
  }) => boolean
}

type RealtimeProviderProps = {
  children: ReactNode
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null)

export function RealtimeProvider({ children }: RealtimeProviderProps) {
  const { getToken, isLoaded, isSignedIn, signOut } = useClerkAuth()
  const queryClient = useQueryClient()
  const queryClientRef = useRef(queryClient)
  const socketRef = useRef<Socket | null>(null)
  const connectedRef = useRef(false)
  const [isConnected, setIsConnected] = useState(false)

  queryClientRef.current = queryClient

  const reconnectAttemptsRef = useRef(0)
  const maxReconnectAttempts = 2

  const attemptSessionRecovery = useCallback(async () => {
    const socket = socketRef.current
    if (!socket) return

    try {
      const token = await getToken()
      if (token) {
        socket.auth = { token }
        socket.connect()

        return
      }
    } catch {}

    reconnectAttemptsRef.current += 1

    if (reconnectAttemptsRef.current >= maxReconnectAttempts) {
      toast.error('Session expired', {
        description: 'Your session has expired. Please sign in again.',
        duration: 0,
        action: {
          label: 'Sign in',
          onClick: () => {
            runInBackground(signOut())
          },
        },
      })
    }
  }, [getToken, signOut])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      socketRef.current?.disconnect()
      socketRef.current = null
      connectedRef.current = false
      setIsConnected(false)

      return
    }

    reconnectAttemptsRef.current = 0

    const socket = io(API_BASE, {
      auth: async (callback) => {
        try {
          const token = await getToken()
          callback({ token })
        } catch {
          callback({})
        }
      },
      transports: ['websocket', 'polling'],
    })

    socketRef.current = socket

    socket.on('connect', () => {
      connectedRef.current = true
      setIsConnected(true)
      reconnectAttemptsRef.current = 0
    })

    socket.on('disconnect', (reason) => {
      const wasConnected = connectedRef.current
      connectedRef.current = false
      setIsConnected(false)

      if (wasConnected && reason !== 'io client disconnect') {
        toast.warning('Realtime disconnected', {
          description:
            'Messages and assignments will resume when the connection is restored.',
        })
      }
    })

    socket.on('connect_error', (error) => {
      connectedRef.current = false
      setIsConnected(false)

      if (error.message === 'Unauthorized') {
        runInBackground(attemptSessionRecovery())
      }
    })

    socket.on('new-message', (event: NewMessageEvent) => {
      const message = mapNewMessageEventToMessage(event)
      appendMessageToCache(queryClientRef.current, {
        jid: event.remoteJid,
        message,
        sessionId: event.sessionId,
      })
      runInBackground(markActiveContactRead(event))
      showBrowserNotification(event)
      invalidateAssignedContacts(queryClientRef.current, event.sessionId)
    })

    socket.on('message-sent', (event: MessageSentEvent) => {
      const message = mapMessageSentEventToMessage(event)
      appendMessageToCache(queryClientRef.current, {
        jid: event.remoteJid,
        message,
        sessionId: event.sessionId,
      })
      invalidateAssignedContacts(queryClientRef.current, event.sessionId)
    })

    socket.on('message-error', (event: MessageErrorEvent) => {
      toast.error(event.error ?? 'Failed to send message')
    })

    socket.on('qr', (event: QrEvent) => {
      const dashboardState = useDashboardStore.getState()

      if (dashboardState.qrSessionId !== event.sessionId) return
      if (isSessionConnected(queryClientRef.current, event.sessionId)) {
        dashboardState.closeQrDialog()

        return
      }

      dashboardState.setQrCode(event.qr)
    })

    socket.on('connection-status', (event: ConnectionStatusEvent) => {
      queryClientRef.current.setQueryData(
        ['sessions'],
        (
          sessions:
            | Array<{
                id: string
                name: string
                status: string
                createdAt?: string
              }>
            | undefined
        ) => {
          if (!sessions) return sessions

          return sessions.map((session) => {
            if (session.id !== event.sessionId) return session

            return { ...session, status: event.status }
          })
        }
      )

      const dashboardState = useDashboardStore.getState()
      if (
        event.status === 'connected' &&
        dashboardState.qrSessionId === event.sessionId
      ) {
        dashboardState.closeQrDialog()
      }
    })

    socket.on('history-sync', (event: HistorySyncEvent) => {
      if (event.sessionId) {
        invalidateAssignedContacts(queryClientRef.current, event.sessionId)
      }
    })

    socket.on('unread-update', (event: UnreadUpdateEvent) => {
      if (event?.sessionId) {
        invalidateAssignedContacts(queryClientRef.current, event.sessionId)
      }
    })

    socket.on('contact-assigned', (event: ContactAssignedEvent) => {
      invalidateAssignedContacts(queryClientRef.current, event.sessionId)
    })

    socket.on('contact-tagged', (event: ContactTaggedEvent) => {
      invalidateAssignedContacts(queryClientRef.current, event.sessionId)
    })

    socket.on('ticket-closed', (event: TicketClosedEvent) => {
      invalidateAssignedContacts(queryClientRef.current, event.sessionId)
    })

    socket.on('user-status-update', (event: UserStatusUpdateEvent) => {
      if (!event.userId) return

      const currentUser =
        queryClientRef.current.getQueryData<AppUser>(currentUserQueryKey)

      if (currentUser?.id === event.userId) {
        queryClientRef.current.setQueryData<AppUser>(currentUserQueryKey, {
          ...currentUser,
          status: event.status,
          statusChangedAt: event.changedAt ?? currentUser.statusChangedAt,
        })
      }

      runAllInBackground([
        queryClientRef.current.invalidateQueries({ queryKey: ['users'] }),
        queryClientRef.current.invalidateQueries({ queryKey: ['monitoring'] }),
      ])
    })

    socket.on('session-deleted', () => {
      runInBackground(
        queryClientRef.current.invalidateQueries({
          exact: false,
          queryKey: ['sessions'],
        })
      )
    })

    socket.on('role-changed', (event: RoleChangedEvent) => {
      if (!event.userId) return

      const currentUser =
        queryClientRef.current.getQueryData<AppUser>(currentUserQueryKey)

      if (currentUser?.id === event.userId) {
        queryClientRef.current.setQueryData<AppUser>(currentUserQueryKey, {
          ...currentUser,
          role: event.newRole as AppUser['role'],
        })
        toast.info('Your access role changed', {
          description: 'The workspace is refreshing your permissions.',
        })
        runInBackground(
          queryClientRef.current.invalidateQueries({
            queryKey: currentUserQueryKey,
          })
        )
      }
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
      connectedRef.current = false
      setIsConnected(false)
    }
  }, [attemptSessionRecovery, getToken, isLoaded, isSignedIn])

  const value = useMemo<RealtimeContextValue>(
    () => ({
      isConnected,
      sendMessage: ({ jid, sessionId, text }) => {
        if (!connectedRef.current || !socketRef.current?.connected) {
          toast.error('Realtime disconnected', {
            description: 'Reconnect before sending this message.',
          })

          return false
        }

        socketRef.current.emit('send-message', { jid, sessionId, text })
        return true
      },
    }),
    [isConnected]
  )

  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  )
}

function showBrowserNotification(event: NewMessageEvent) {
  if (event.isFromMe) return
  if (
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible'
  ) {
    const dashboardState = useDashboardStore.getState()
    const activeContactKey = `${event.sessionId}:${event.remoteJid}`

    if (dashboardState.selectedContactKey === activeContactKey) return
  }

  const { notificationsEnabled } = usePreferencesStore.getState()
  if (!notificationsEnabled) return
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return

  const title = event.sender || event.remoteJid.split('@')[0] || 'New message'
  const notification = new Notification(title, {
    body: event.messageText || 'New message',
    tag: `${event.sessionId}:${event.remoteJid}`,
  })

  notification.onclick = () => {
    window.focus()
    notification.close()
  }
}

function isSessionConnected(queryClient: QueryClient, sessionId: string) {
  const sessions = queryClient.getQueryData<
    Array<{ id: string; status: string }>
  >(['sessions'])
  const session = sessions?.find((item) => item.id === sessionId)

  return session?.status === 'connected'
}

async function markActiveContactRead(event: NewMessageEvent) {
  if (event.isFromMe) return

  const dashboardState = useDashboardStore.getState()
  const activeContactKey = `${event.sessionId}:${event.remoteJid}`

  if (dashboardState.selectedContactKey !== activeContactKey) return

  await markContactRead({
    jid: event.remoteJid,
    sessionId: event.sessionId,
  })
}

export function useRealtime() {
  const context = useContext(RealtimeContext)

  if (!context) {
    throw new Error('useRealtime must be used inside RealtimeProvider')
  }

  return context
}

function appendMessageToCache(
  queryClient: QueryClient,
  {
    jid,
    message,
    sessionId,
  }: MessagesQueryKeyParams & {
    message: Message
  }
) {
  queryClient.setQueryData<Message[]>(
    messagesQueryKey({ jid, sessionId }),
    (messages) => appendMessageOnce(messages, message)
  )
}

function invalidateAssignedContacts(
  queryClient: QueryClient,
  sessionId: string
) {
  runInBackground(
    queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'sessions' &&
        query.queryKey[1] === 'assigned-contacts' &&
        isAssignedContactsKeyParams(query.queryKey[2], sessionId),
    })
  )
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
