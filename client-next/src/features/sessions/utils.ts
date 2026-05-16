import { format, isToday, isYesterday } from 'date-fns'

import type { Contact } from './types'

export const contactTagOptions = [
  'all',
  'urgent',
  'billing',
  'technical',
  'complaint',
  'refund',
  'general',
] as const

export type ContactTagFilter = (typeof contactTagOptions)[number]

export function getContactKey(contact: Pick<Contact, 'session_id' | 'jid'>) {
  return `${contact.session_id}:${contact.jid}`
}

export function isValidChatJid(jid?: string | null) {
  if (!jid) return false
  if (jid === 'status@broadcast') return false
  if (jid.endsWith('@lid')) return true
  if (jid.endsWith('@broadcast') && jid !== 'status@broadcast') return false

  if (jid.endsWith('@s.whatsapp.net')) {
    const localPart = jid.split('@')[0]

    return /^\d+/.test(localPart)
  }

  return jid.endsWith('@g.us')
}

export function isGroupJid(jid?: string | null) {
  return Boolean(jid?.endsWith('@g.us'))
}

export function formatContactDisplayName(contact: Contact) {
  const name = contact.name ?? ''
  const jidNumber = contact.jid?.split('@')[0] ?? ''

  if (isGroupJid(contact.jid)) return name || jidNumber
  if (name && !/^\d+$/.test(name)) return name

  const number = name && /^\d+$/.test(name) ? name : jidNumber

  return number ? `+${number}` : 'Unknown'
}

export function extractPhoneFromJid(jid?: string | null) {
  if (!jid) return ''
  if (isGroupJid(jid)) return ''
  const raw = jid.split('@')[0]
  return raw ? `+${raw}` : ''
}

export function hasRealName(contact: Contact) {
  const name = contact.name ?? ''
  return name.length > 0 && !/^\d+$/.test(name)
}

export function formatTimestamp(timestamp?: number | null) {
  if (!timestamp) return ''

  const date = new Date(timestamp * 1000)

  if (isToday(date)) return format(date, 'HH:mm')

  if (isYesterday(date)) return 'Yesterday'

  return format(date, 'MMM d')
}
