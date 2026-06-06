import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangleIcon,
  FileTextIcon,
  ListChecksIcon,
  MessageSquareMoreIcon,
  RefreshCwIcon,
  TagIcon,
  UserIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { useSlaSettingsQuery } from '@/features/settings/queries'
import type { Contact } from '@/features/sessions/types'
import {
  extractPhoneFromJid,
  formatContactDisplayName,
  hasRealName,
  isGroupJid,
} from '@/features/sessions/utils'
import { useAgentsQuery } from '@/features/users/queries'
import { runInBackground } from '@/lib/async'
import { apiClient } from '@/lib/api-client'
import { cn } from '@/lib/utils'

import { ChatActionsSheet, ChatQuickActionsMenu } from './ChatActionsSheet'
import { MessageComposer } from './MessageComposer'
import { useMessagesQuery } from '../queries'
import type { Message } from '../types'
import {
  decodeHtmlEntities,
  formatFileSize,
  formatMessageDate,
  formatMessageTime,
  getMediaUrl,
  getMessageKey,
  isOwnMessage,
  isSystemMessage,
  shouldRenderMessageText,
} from '../utils'

type MessageThreadPanelProps = {
  contact?: Contact | null
}

type ThreadHeaderProps = {
  contact: Contact
}

type SlaTimerProps = {
  isClosed: boolean
  startedAt: number | null | undefined
}

type MessageListProps = {
  messages: Message[]
}

type DateSeparatorProps = {
  label: string
}

type MessageBubbleProps = {
  message: Message
}

type MediaPreviewProps = {
  message: Message
}

type ThreadErrorProps = {
  onRetry: () => void
}

export function MessageThreadPanel({ contact }: MessageThreadPanelProps) {
  const endRef = useRef<HTMLDivElement | null>(null)
  const messagesQuery = useMessagesQuery({
    jid: contact?.jid,
    sessionId: contact?.session_id,
  })
  const messages = messagesQuery.data ?? []

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [contact?.jid, messages.length])

  if (!contact) {
    return <EmptyThread />
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ThreadHeader contact={contact} />
      <Separator />

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {messagesQuery.isPending ? (
          <ThreadLoading />
        ) : messagesQuery.isError ? (
          <ThreadError
            onRetry={() => {
              runInBackground(messagesQuery.refetch())
            }}
          />
        ) : messages.length === 0 ? (
          <div className="grid h-full place-items-center text-center">
            <div className="grid max-w-60 gap-2">
              <p className="text-sm font-medium">No messages yet</p>
              <p className="text-xs text-muted-foreground">
                This ticket has no stored messages for the selected session.
              </p>
            </div>
          </div>
        ) : (
          <MessageList messages={messages} />
        )}
        <div ref={endRef} />
      </div>

      <MessageComposer contact={contact} />
    </div>
  )
}

function ThreadHeader({ contact }: ThreadHeaderProps) {
  const isClosed = contact.ticket_status === 'closed'
  const { user } = useAppAuth()
  const agentsQuery = useAgentsQuery()
  const isSuperAdmin = user?.role === 'super_admin'
  const assignedAgent = isSuperAdmin && contact.assigned_to
    ? (agentsQuery.data ?? []).find((a) => a.id === contact.assigned_to)
    : null
  const displayName = formatContactDisplayName(contact)
  const showPhone = hasRealName(contact) && !isGroupJid(contact.jid)
  const phone = showPhone ? extractPhoneFromJid(contact.jid) : ''

  return (
    <div className="flex min-h-14 items-center justify-between gap-4 px-4 py-1 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{displayName}</p>
          {phone ? (
            <p className="text-xs text-muted-foreground">{phone}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {contact.tag ? (
            <Badge className="capitalize" variant="secondary">
              <TagIcon className="mr-1 size-3" />
              {contact.tag}
            </Badge>
          ) : null}
          {contact.ticket_number ? (
            <Badge variant="outline">{contact.ticket_number}</Badge>
          ) : null}
          {contact.ticket_status ? (
            <Badge
              className="capitalize"
              variant={isClosed ? 'secondary' : 'default'}
            >
              {contact.ticket_status}
            </Badge>
          ) : null}
          <SlaTimer isClosed={isClosed} startedAt={contact.ticket_opened_at} />
          {assignedAgent ? (
            <Badge variant="outline">
              <UserIcon className="mr-1 size-3" />
              {assignedAgent.name}
            </Badge>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ChatQuickActionsMenu contact={contact} />
        <ChatActionsSheet contact={contact} />
      </div>
    </div>
  )
}

function SlaTimer({ isClosed, startedAt }: SlaTimerProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const slaSettingsQuery = useSlaSettingsQuery()
  const slaSettings = slaSettingsQuery.data
  const yellowSeconds = (slaSettings?.slaYellowMins ?? 15) * 60
  const redSeconds = (slaSettings?.slaRedMins ?? 60) * 60
  const isWarning = elapsedSeconds >= yellowSeconds
  const isBreached = elapsedSeconds >= redSeconds
  const label = getSlaLabel({ isBreached, isWarning })
  const display = formatSlaElapsed(elapsedSeconds)

  useEffect(() => {
    if (!startedAt || isClosed) {
      setElapsedSeconds(0)
      return
    }

    const startedAtSeconds = startedAt

    function updateElapsedSeconds() {
      const nowSeconds = Math.floor(Date.now() / 1000)
      setElapsedSeconds(Math.max(0, nowSeconds - startedAtSeconds))
    }

    updateElapsedSeconds()
    const timer = window.setInterval(updateElapsedSeconds, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [startedAt, isClosed])

  if (!startedAt || isClosed) return null

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs tabular-nums',
        isBreached && 'border-destructive/40 text-destructive',
        isWarning && !isBreached && 'border-amber-500/40 text-amber-700',
        !isWarning && 'border-primary/30 text-primary',
      )}
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          isBreached && 'bg-destructive',
          isWarning && !isBreached && 'bg-amber-500',
          !isWarning && 'bg-primary',
          isWarning && 'animate-pulse',
        )}
      />
      <span className="font-mono font-semibold">{display}</span>
      <span className="hidden text-[10px] font-medium uppercase sm:inline">
        {label}
      </span>
    </div>
  )
}

function formatSlaElapsed(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const paddedMinutes = String(minutes).padStart(2, '0')
  const paddedSeconds = String(seconds).padStart(2, '0')

  if (hours > 0) return `${hours}:${paddedMinutes}:${paddedSeconds}`

  return `${paddedMinutes}:${paddedSeconds}`
}

function getSlaLabel({
  isBreached,
  isWarning,
}: {
  isBreached: boolean
  isWarning: boolean
}) {
  if (isBreached) return 'Breached'
  if (isWarning) return 'Warning'

  return 'On time'
}

function MessageList({ messages }: MessageListProps) {
  let lastDate = ''

  return (
    <div className="grid gap-1">
      {messages.map((message, index) => {
        const currentDate = formatMessageDate(message.timestamp)
        const showDate = currentDate && currentDate !== lastDate
        lastDate = currentDate || lastDate

        return (
          <div key={getMessageKey(message, index)}>
            {showDate ? <DateSeparator label={currentDate} /> : null}
            <MessageBubble message={message} />
          </div>
        )
      })}
    </div>
  )
}

function DateSeparator({ label }: DateSeparatorProps) {
  return (
    <div className="my-3 flex justify-center">
      <span className="rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
        {label}
      </span>
    </div>
  )
}

function MessageBubble({ message }: MessageBubbleProps) {
  const isMine = isOwnMessage(message)
  const bubbleAlignment = isMine ? 'justify-end' : 'justify-start'
  const bubbleTone = isMine
    ? 'border-primary/20 bg-primary text-primary-foreground'
    : 'border-border bg-card text-card-foreground'

  if (isSystemMessage(message)) {
    return (
      <div className="my-3 flex justify-center">
        <span className="max-w-[80%] rounded-lg border border-border bg-card px-3 py-1.5 text-center text-xs font-medium text-muted-foreground">
          {message.message_text}
        </span>
      </div>
    )
  }

  return (
    <div className={cn('flex', bubbleAlignment)}>
      <div
        className={cn(
          'mb-1 grid max-w-[78%] gap-1 rounded-lg border px-3 py-2 text-sm shadow-sm',
          bubbleTone,
        )}
      >
        {!isMine && message.sender ? (
          <p className="text-xs font-medium text-muted-foreground">{message.sender}</p>
        ) : null}

        {message.media_url ? <MediaPreview message={message} /> : null}

        {shouldRenderMessageText(message) ? (
          <p className="whitespace-pre-wrap break-words leading-5">
            {decodeHtmlEntities(message.message_text)}
          </p>
        ) : null}

        <p
          className={cn(
            'text-right text-[10px]',
            isMine ? 'text-primary-foreground/70' : 'text-muted-foreground',
          )}
        >
          {formatMessageTime(message.timestamp)}
        </p>
      </div>
    </div>
  )
}

function MediaPreview({ message }: MediaPreviewProps) {
  const [protectedUrl, setProtectedUrl] = useState('')
  const url = protectedUrl || getMediaUrl(message.media_url)
  const mediaType = message.media_type ?? ''

  useEffect(() => {
    if (!message.media_url || message.media_url.startsWith('http')) {
      setProtectedUrl('')
      return
    }

    let revokedUrl = ''
    let cancelled = false

    apiClient
      .get<Blob>(message.media_url, { responseType: 'blob' })
      .then((response) => {
        if (cancelled) return
        revokedUrl = URL.createObjectURL(response.data)
        setProtectedUrl(revokedUrl)
      })
      .catch(() => {
        if (!cancelled) setProtectedUrl('')
      })

    return () => {
      cancelled = true
      if (revokedUrl) URL.revokeObjectURL(revokedUrl)
    }
  }, [message.media_url])

  if (mediaType.includes('image') || url.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
    return (
      <button
        className="overflow-hidden rounded-md border border-border bg-background"
        onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
        type="button"
      >
        <img
          alt={message.media_filename ?? 'Attachment'}
          className="max-h-60 w-full max-w-72 object-cover"
          src={url}
        />
      </button>
    )
  }

  if (mediaType.includes('video') || url.match(/\.(mp4|mov|avi)$/i)) {
    return <video className="max-h-60 max-w-72 rounded-md" controls src={url} />
  }

  if (mediaType.includes('audio') || url.match(/\.(mp3|ogg|m4a|wav)$/i)) {
    return <audio className="w-64 max-w-full" controls src={url} />
  }

  return (
    <button
      className="flex items-center gap-3 rounded-md border border-border bg-background p-3 text-left"
      onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
      type="button"
    >
      <FileTextIcon className="size-5 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate text-sm font-medium">
          {message.media_filename ?? 'Attachment'}
        </span>
        <span className="text-xs text-muted-foreground">
          {formatFileSize(message.media_size)}
        </span>
      </span>
    </button>
  )
}

function EmptyThread() {
  return (
    <div className="grid h-full place-items-center px-6 text-center">
      <div className="grid max-w-80 gap-4">
        <div className="mx-auto flex size-12 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
          <MessageSquareMoreIcon className="size-5" />
        </div>
        <div className="grid gap-1">
          <p className="text-sm font-medium">Select a conversation</p>
          <p className="text-xs text-muted-foreground">
            Choose a ticket from the queue to reply, assign, add notes, or close it.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3 text-left">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <ListChecksIcon className="size-4" />
            Daily flow
          </div>
          <div className="mt-3 grid gap-2 text-xs text-muted-foreground">
            <p>1. Pick channel</p>
            <p>2. Open ticket</p>
            <p>3. Reply or close</p>
          </div>
        </div>
      </div>
    </div>
  )
}

function ThreadLoading() {
  return (
    <div className="grid gap-4 py-4">
      <div className="flex justify-start">
        <div className="grid w-[65%] gap-2 rounded-lg border border-border bg-card px-4 py-3 shadow-sm sm:w-[45%]">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
      <div className="flex justify-end">
        <div className="grid w-[55%] gap-2 rounded-lg border border-primary/20 bg-primary px-4 py-3 shadow-sm sm:w-[40%]">
          <Skeleton className="h-4 w-full opacity-40 bg-background" />
          <Skeleton className="h-4 w-3/4 opacity-40 bg-background" />
        </div>
      </div>
      <div className="flex justify-start">
        <div className="grid w-[45%] gap-2 rounded-lg border border-border bg-card px-4 py-3 shadow-sm sm:w-[35%]">
          <Skeleton className="h-4 w-full" />
        </div>
      </div>
    </div>
  )
}

function ThreadError({ onRetry }: ThreadErrorProps) {
  return (
    <div className="grid h-full place-items-center text-center">
      <div className="grid max-w-72 gap-3">
        <div className="mx-auto flex size-10 items-center justify-center rounded-md border border-destructive/30 bg-destructive/10 text-destructive">
          <AlertTriangleIcon className="size-4" />
        </div>
        <div className="grid gap-1">
          <p className="text-sm font-medium">Messages unavailable</p>
          <p className="text-xs text-muted-foreground">
            The backend did not return message history for this ticket.
          </p>
        </div>
        <Button onClick={onRetry} size="sm" variant="outline">
          <RefreshCwIcon className="size-4" />
          Retry
        </Button>
      </div>
    </div>
  )
}
