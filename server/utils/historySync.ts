import type { Server } from 'socket.io'
import { prisma } from '../db'
import { emitToTenant } from './socketRoomManager'
import { extractMessageText } from './messageProcessor'
import { DEFAULT_TENANT } from './constants'

const historySyncTimers = new Map<string, NodeJS.Timeout>()

export function emitHistorySyncSoon(io: Server, sessionId: string, tenantId: string = DEFAULT_TENANT.ID) {
  const existing = historySyncTimers.get(sessionId)
  if (existing) clearTimeout(existing)

  const timer = setTimeout(() => {
    historySyncTimers.delete(sessionId)
    emitToTenant(io, tenantId || DEFAULT_TENANT.ID, 'history-sync', { sessionId })
  }, 500)

  historySyncTimers.set(sessionId, timer)
}

function normalizeTimestamp(value: any): number {
  if (!value) return 0
  if (typeof value === 'object') return value.low || value.toNumber?.() || Number(value) || 0
  return Number(value) || 0
}

function chunkArray<T>(items: T[], size = 50): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

async function runBatchedTransactions(operations: Promise<any>[], batchSize = 50) {
  for (const batch of chunkArray(operations, batchSize)) {
    await prisma.$transaction(batch)
  }
}

export async function updateExistingChatsFromHistory(sessionId: string, chats: any[], tenantId: string = DEFAULT_TENANT.ID) {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
  const validChats = (chats || []).filter(chat => chat.id && chat.id !== 'status@broadcast')
  if (validChats.length === 0) return 0

  const chatByJid = new Map<string, any>()
  for (const chat of validChats) chatByJid.set(chat.id, chat)

  const existingContacts = await prisma.contact.findMany({
    where: { sessionId, jid: { in: [...chatByJid.keys()] } },
    select: { jid: true, name: true, lastMessage: true, lastTimestamp: true },
  })

  const updates: Promise<any>[] = []
  for (const existing of existingContacts) {
    const chat = chatByJid.get(existing.jid)
    if (!chat) continue

    const fallbackName = existing.jid.split('@')[0]
    const name = chat.name || fallbackName
    const lastTs = normalizeTimestamp(chat.conversationTimestamp)
    const lastMsg = chat.lastMessage?.message ? (extractMessageText(chat.lastMessage) || '') : ''

    const data: any = {}
    if ((!existing.name || existing.name === '') && name) data.name = name
    if (lastMsg && lastMsg !== existing.lastMessage) data.lastMessage = lastMsg
    if (lastTs > (existing.lastTimestamp || 0)) data.lastTimestamp = lastTs

    if (Object.keys(data).length > 0) {
      data.tenantId = effectiveTenantId
      updates.push(prisma.contact.update({
        where: { sessionId_jid: { sessionId, jid: existing.jid } },
        data,
      }))
    }
  }

  await runBatchedTransactions(updates)
  return updates.length
}

export async function updateExistingContactNames(sessionId: string, contacts: any[], tenantId: string = DEFAULT_TENANT.ID) {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
  const validContacts = (contacts || []).filter(contact => contact.id && contact.id !== 'status@broadcast')
  if (validContacts.length === 0) return 0

  const nameByJid = new Map<string, string>()
  for (const contact of validContacts) {
    const fallbackName = contact.id.split('@')[0]
    const name = contact.name || contact.notify || fallbackName
    if (name && name !== fallbackName) nameByJid.set(contact.id, name)
  }

  if (nameByJid.size === 0) return 0

  const existingContacts = await prisma.contact.findMany({
    where: { sessionId, jid: { in: [...nameByJid.keys()] } },
    select: { jid: true, name: true },
  })

  const updates: Promise<any>[] = []
  for (const existing of existingContacts) {
    const name = nameByJid.get(existing.jid)
    if (name && name !== existing.name) {
      updates.push(prisma.contact.update({
        where: { sessionId_jid: { sessionId, jid: existing.jid } },
        data: { tenantId: effectiveTenantId, name },
      }))
    }
  }

  await runBatchedTransactions(updates)
  return updates.length
}
