import { useEffect, useRef } from 'react'
import {
  AlertTriangleIcon,
  FileTextIcon,
  LoaderCircleIcon,
  MessageSquareMoreIcon,
  RefreshCwIcon,
  SendIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import type { Contact } from '@/features/sessions/types'
import { formatContactDisplayName } from '@/features/sessions/utils'
import { cn } from '@/lib/utils'

import { useMessagesQuery } from '../queries'
import type { Message } from '../types'
import {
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
  sessionName?: string | null
}

export function MessageThreadPanel({
  contact,
  sessionName,
}: MessageThreadPanelProps) {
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
      <ThreadHeader contact={contact} sessionName={sessionName} />
      <Separator />

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {messagesQuery.isPending ? (
          <ThreadLoading />
        ) : messagesQuery.isError ? (
          <ThreadError
            onRetry={() => {
              void messagesQuery.refetch()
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

      <Separator />
      <ThreadComposerPlaceholder />
    </div>
  )
}

function ThreadHeader({
  contact,
  sessionName,
}: {
  contact: Contact
  sessionName?: string | null
}) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-4 px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">
          {formatContactDisplayName(contact)}
        </p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {sessionName ?? contact.session_name ?? contact.session_id} · {contact.jid}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {contact.ticket_number ? (
          <Badge variant="outline">{contact.ticket_number}</Badge>
        ) : null}
        {contact.ticket_status ? (
          <Badge variant={contact.ticket_status === 'closed' ? 'secondary' : 'default'}>
            {contact.ticket_status}
          </Badge>
        ) : null}
      </div>
    </div>
  )
}

function MessageList({ messages }: { messages: Message[] }) {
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

function DateSeparator({ label }: { label: string }) {
  return (
    <div className="my-3 flex justify-center">
      <span className="rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
        {label}
      </span>
    </div>
  )
}

function MessageBubble({ message }: { message: Message }) {
  const isMine = isOwnMessage(message)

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
    <div className={cn('flex', isMine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'mb-1 grid max-w-[78%] gap-1 rounded-lg border px-3 py-2 text-sm shadow-sm',
          isMine
            ? 'border-primary/20 bg-primary text-primary-foreground'
            : 'border-border bg-card text-card-foreground',
        )}
      >
        {!isMine && message.sender ? (
          <p className="text-xs font-medium text-muted-foreground">{message.sender}</p>
        ) : null}

        {message.media_url ? <MediaPreview message={message} /> : null}

        {shouldRenderMessageText(message) ? (
          <p className="whitespace-pre-wrap break-words leading-5">
            {message.message_text}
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

function MediaPreview({ message }: { message: Message }) {
  const url = getMediaUrl(message.media_url)
  const mediaType = message.media_type ?? ''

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
      <div className="grid max-w-72 gap-3">
        <div className="mx-auto flex size-12 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
          <MessageSquareMoreIcon className="size-5" />
        </div>
        <div className="grid gap-1">
          <p className="text-sm font-medium">Select a conversation</p>
          <p className="text-xs text-muted-foreground">
            Choose a ticket from the queue to load its stored message history.
          </p>
        </div>
      </div>
    </div>
  )
}

function ThreadLoading() {
  return (
    <div className="grid gap-3">
      {[0, 1, 2, 3, 4].map((item) => (
        <div
          className={cn('flex', item % 2 === 0 ? 'justify-start' : 'justify-end')}
          key={item}
        >
          <div className="grid w-72 gap-2 rounded-lg border border-border bg-card p-3">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-3 w-16 justify-self-end" />
          </div>
        </div>
      ))}
    </div>
  )
}

function ThreadError({ onRetry }: { onRetry: () => void }) {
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

function ThreadComposerPlaceholder() {
  return (
    <div className="grid gap-2 bg-background px-4 py-3 sm:px-6">
      <div className="flex items-end gap-2">
        <Textarea
          className="max-h-28 min-h-10 resize-none"
          disabled
          placeholder="Message sending will be added with the socket slice"
          rows={1}
        />
        <Button disabled size="icon-lg">
          <SendIcon className="size-4" />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <LoaderCircleIcon className="size-3 animate-spin" />
        <span>Read-only message history</span>
      </div>
    </div>
  )
}
