import type { Message } from '@/features/messages/types'

import type { MessageSentEvent, NewMessageEvent } from './types'

export function mapNewMessageEventToMessage(event: NewMessageEvent): Message {
  return {
    is_from_me: event.isFromMe ?? false,
    media_filename: event.mediaFilename ?? null,
    media_size: event.mediaSize ?? null,
    media_type: event.mediaType ?? null,
    media_url: event.mediaUrl ?? null,
    message_id: event.messageId ?? null,
    message_text: event.messageText ?? '',
    remote_jid: event.remoteJid,
    sender: event.sender ?? null,
    session_id: event.sessionId,
    timestamp: event.timestamp ?? Math.floor(Date.now() / 1000),
  }
}

export function mapMessageSentEventToMessage(event: MessageSentEvent): Message {
  return {
    is_from_me: true,
    message_id: event.messageId,
    message_text: event.messageText,
    remote_jid: event.remoteJid,
    sender: 'me',
    session_id: event.sessionId,
    timestamp: event.timestamp,
  }
}

export function appendMessageOnce(messages: Message[] | undefined, message: Message) {
  if (!messages) return [message]

  if (
    message.message_id &&
    messages.some((existing) => existing.message_id === message.message_id)
  ) {
    return messages
  }

  return [...messages, message]
}
