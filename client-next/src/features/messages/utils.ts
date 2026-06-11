import { format, isToday, isYesterday } from 'date-fns'

import { API_BASE } from '@/config/env'

import type { Message } from './types'

const hiddenMediaText = new Set([
  '[Media]',
  '[Image]',
  '[Video]',
  '[Document]',
  '[Audio]',
  'Media',
])

export function getMessageKey(message: Message, index: number) {
  return String(message.id ?? message.message_id ?? `${message.timestamp}-${index}`)
}

export function isOwnMessage(message: Message) {
  return message.is_from_me === true || message.is_from_me === 1
}

export function isSystemMessage(message: Message) {
  return message.sender?.toLowerCase() === 'system'
}

export function shouldRenderMessageText(message: Message) {
  const text = message.message_text?.trim()

  return Boolean(text && !hiddenMediaText.has(text))
}

export function formatMessageTime(timestamp?: number | null) {
  if (!timestamp) return ''

  return format(new Date(timestamp * 1000), 'HH:mm')
}

export function formatMessageDate(timestamp?: number | null) {
  if (!timestamp) return ''

  const date = new Date(timestamp * 1000)

  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'

  return format(date, 'EEEE, MMM d')
}

export function getMediaUrl(url?: string | null) {
  if (!url) return ''
  if (url.startsWith('http')) return url

  return `${API_BASE}${url}`
}

export function decodeHtmlEntities(text: string | null | undefined): string {
  if (!text) return ''
  const textarea = document.createElement('textarea')
  textarea.innerHTML = text
  return textarea.value
}

export function formatFileSize(size?: number | null) {
  if (!size) return 'Download'
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`

  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}
