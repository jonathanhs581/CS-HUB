import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  type WASocket,
} from '@whiskeysockets/baileys'
import path from 'node:path'
import fs from 'node:fs'
import qrcode from 'qrcode'
import type { Server } from 'socket.io'
import { prisma } from './db'
import { emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } from './utils/socketRoomManager'
import { mapContact } from './utils/fieldMapper'
import { uploadMedia } from './utils/supabaseStorage'
import { generateTicketNumber, deriveChannelPrefix } from './utils/ticketGenerator'
import { autoAssignContact } from './utils/autoAssign'
import { logAudit } from './utils/auditLogger'

const activeSessions = new Map<string, WASocket>()
const reconnectAttempts = new Map<string, number>()
const exhaustedSessions = new Set<string>()
const reconnectingSessions = new Set<string>()
const sessionParticipantNames = new Map<string, Map<string, string>>()
const forceDeletedSessions = new Set<string>()
const historySyncTimers = new Map<string, NodeJS.Timeout>()

let _ioRef: Server | null = null

const AUTH_DIR = path.join(__dirname, 'auth_sessions')
if (!fs.existsSync(AUTH_DIR)) {
  fs.mkdirSync(AUTH_DIR, { recursive: true })
}

function hasStoredAuth(sessionId: string) {
  return fs.existsSync(path.join(AUTH_DIR, sessionId, 'creds.json'))
}

function emitHistorySyncSoon(io: Server, sessionId: string) {
  const existing = historySyncTimers.get(sessionId)
  if (existing) clearTimeout(existing)

  const timer = setTimeout(() => {
    historySyncTimers.delete(sessionId)
    emitGlobal(io, 'history-sync', { sessionId })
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

async function updateExistingChatsFromHistory(sessionId: string, chats: any[]) {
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
      updates.push(prisma.contact.update({
        where: { sessionId_jid: { sessionId, jid: existing.jid } },
        data,
      }))
    }
  }

  await runBatchedTransactions(updates)
  return updates.length
}

async function updateExistingContactNames(sessionId: string, contacts: any[]) {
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
        data: { name },
      }))
    }
  }

  await runBatchedTransactions(updates)
  return updates.length
}

function extractMessageText(msg: any): string | null {
  try {
    if (!msg || !msg.message) return null

    const m = msg.message
    if (!m || typeof m !== 'object') return null

    if (m.conversation) return m.conversation
    if (m.extendedTextMessage && m.extendedTextMessage.text) return m.extendedTextMessage.text

    if (m.imageMessage && m.imageMessage.caption) return m.imageMessage.caption
    if (m.videoMessage && m.videoMessage.caption) return m.videoMessage.caption
    if (m.documentMessage && m.documentMessage.caption) return m.documentMessage.caption

    if (m.imageMessage) return '[Image]'
    if (m.videoMessage) return '[Video]'
    if (m.audioMessage) return '[Audio]'
    if (m.stickerMessage) return '[Sticker]'
    if (m.documentMessage) return `[Document: ${(m.documentMessage && m.documentMessage.title) || 'file'}]`
    if (m.contactMessage) return `[Contact: ${(m.contactMessage && m.contactMessage.displayName) || 'unknown'}]`
    if (m.locationMessage) return '[Location]'

    if (m.reactionMessage) return null
    if (m.protocolMessage) return null
    if (m.senderKeyDistributionMessage) return null

    return '[Media]'
  } catch (err) {
    console.error('[extractMessageText] TypeError caught:', (err as Error).message)
    return null
  }
}

function sanitizeText(text: string | null | undefined, maxLength = 10000): string | null | undefined {
  if (!text || typeof text !== 'string') return text
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .substring(0, maxLength)
}

const MAX_RECONNECT_ATTEMPTS = 10
const STREAM_ERROR_DELAY_MS = 3000
const BASE_RECONNECT_DELAY_MS = 5000
const MAX_RECONNECT_DELAY_MS = 60000

const FATAL_CODES = new Set([
  DisconnectReason.loggedOut,
  403,
])

const CONFLICT_CODES = new Set([
  DisconnectReason.connectionReplaced,
])

function classifyDisconnect(statusCode: number | undefined): 'fatal' | 'conflict' | 'recoverable' {
  if (statusCode !== undefined && FATAL_CODES.has(statusCode)) return 'fatal'
  if (statusCode !== undefined && CONFLICT_CODES.has(statusCode)) return 'conflict'
  return 'recoverable'
}

function fatalErrorMessage(statusCode: number): string {
  if (statusCode === 403) return 'WhatsApp account is temporarily or permanently banned.'
  return 'Session credentials revoked. The linked device was removed from WhatsApp.'
}

async function processMessage(
  msg: any,
  sessionId: string,
  io: Server,
  sock: WASocket,
  participantNames: Map<string, string>,
  emitToFrontend: boolean,
) {
  if (!msg.message) return
  const remoteJid = msg.key?.remoteJid
  if (!remoteJid || remoteJid === 'status@broadcast') return

  let messageText = extractMessageText(msg)

  let media_url: string | null = null
  let media_type: string | null = null
  let media_filename: string | null = null
  let media_size: number | null = null

  const m = msg.message
  let mediaMessage = m?.imageMessage || m?.documentMessage || m?.audioMessage || m?.videoMessage || m?.stickerMessage

  if (!mediaMessage && m?.ephemeralMessage?.message) {
    const em = m.ephemeralMessage.message
    mediaMessage = em.imageMessage || em.documentMessage || em.audioMessage || em.videoMessage || em.stickerMessage
  }
  if (!mediaMessage && m?.viewOnceMessage?.message) {
    const vm = m.viewOnceMessage.message
    mediaMessage = vm.imageMessage || vm.documentMessage || vm.audioMessage || vm.videoMessage || vm.stickerMessage
  }

  const isFromMe = msg.key.fromMe ? 1 : 0
  const timestamp = msg.messageTimestamp
    ? (typeof msg.messageTimestamp === 'object'
      ? (msg.messageTimestamp.low || (msg.messageTimestamp as any).toNumber?.() || Number(msg.messageTimestamp))
      : Number(msg.messageTimestamp))
    : Math.floor(Date.now() / 1000)

  const isGroup = remoteJid.endsWith('@g.us')

  let sender: string
  if (isGroup) {
    const participant = msg.key.participant || ''
    sender = await resolveParticipantName(participant, msg.pushName || '', sessionId, participantNames)
  } else {
    sender = msg.pushName || remoteJid.split('@')[0]
  }

  messageText = sanitizeText(messageText) as string | null
  sender = sanitizeText(sender, 200) as string

  const messageId = msg.key.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

  if (mediaMessage) {
    try {
      const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024
      const estimatedSize = mediaMessage.fileLength
        ? (typeof mediaMessage.fileLength === 'object'
          ? (mediaMessage.fileLength.low || Number(mediaMessage.fileLength))
          : Number(mediaMessage.fileLength))
        : 0

      if (estimatedSize > MAX_MEDIA_SIZE_BYTES) {
        console.warn(`[${sessionId}] ⚠️  Media too large (${(estimatedSize / 1024 / 1024).toFixed(1)}MB > 50MB limit). Skipping download for ${remoteJid}`)
        if (!messageText) messageText = `[Media: File too large to download]`
      } else {
        const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
          logger: console,
          reuploadRequest: sock.updateMediaMessage,
        } as any)

        if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
          console.warn(`[${sessionId}] ⚠️  Downloaded media exceeds 50MB (${(buffer.length / 1024 / 1024).toFixed(1)}MB). Discarding.`)
          if (!messageText) messageText = `[Media: File too large to store]`
        } else {
          let ext = 'bin'
          let folder = 'documents'

          if (mediaMessage.mimetype) {
            media_type = mediaMessage.mimetype
            if (media_type!.includes('image')) { ext = 'jpg'; folder = 'images' }
            else if (media_type!.includes('video')) { ext = 'mp4'; folder = 'video' }
            else if (media_type!.includes('audio')) { ext = 'mp4'; folder = 'audio' }
            if (msg.message.stickerMessage || m?.ephemeralMessage?.message?.stickerMessage) { ext = 'webp'; folder = 'images' }
          }

          if (mediaMessage.fileName) {
            media_filename = mediaMessage.fileName
            const parts = media_filename!.split('.')
            if (parts.length > 1) ext = parts[parts.length - 1]
          } else {
            media_filename = `media_${timestamp}.${ext}`
          }

          media_size = buffer.length

          const uniqueFilename = `${sessionId}_${messageId}_${timestamp}.${ext}`

          try {
            media_url = await uploadMedia(buffer, uniqueFilename, media_type || 'application/octet-stream')
          } catch (uploadErr) {
            console.error(`[${sessionId}] Supabase upload failed for ${uniqueFilename}:`, uploadErr)
            media_url = null
          }

          if (!messageText) messageText = `[Media: ${media_filename}]`
        }
      }
    } catch (err) {
      console.error('Failed to download media:', (err as Error).message)
    }
  }

  if (!messageText && !media_url) return

  const existingContact = await prisma.contact.findUnique({
    where: { sessionId_jid: { sessionId, jid: remoteJid } },
  })
  const contactName = existingContact?.name || (isGroup ? (remoteJid.split('@')[0]) : sender)

  let unreadCountUpdate: number
  if (isFromMe) {
    unreadCountUpdate = existingContact?.unreadCount || 0
  } else {
    unreadCountUpdate = (existingContact?.unreadCount || 0) + 1
  }

  const sessionRecord = await prisma.session.findUnique({ where: { id: sessionId }, select: { name: true } })
  const channelPrefix = deriveChannelPrefix(sessionRecord?.name)
  const nowTs = Math.floor(Date.now() / 1000)

  if (!existingContact) {
    const ticketNumber = generateTicketNumber(channelPrefix)
    await prisma.contact.create({
      data: {
        sessionId, jid: remoteJid, name: contactName,
        lastMessage: messageText, lastTimestamp: timestamp,
        unreadCount: isFromMe ? 0 : 1,
        ticketNumber, ticketStatus: 'open', ticketOpenedAt: nowTs,
      },
    })
    console.log(`[${sessionId}] 🎫 New ticket ${ticketNumber} created for ${remoteJid}`)
  } else if (existingContact.ticketStatus === 'closed' && !isFromMe) {
    const newTicketNumber = generateTicketNumber(channelPrefix)

    await prisma.$transaction(async (tx) => {
      const currentContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } })
      if (!currentContact || currentContact.ticketStatus !== 'closed') {
        console.log(`[${sessionId}] ℹ️  Ticket already opened by another process, skipping`)
        return
      }

      await tx.contact.update({
        where: { sessionId_jid: { sessionId, jid: remoteJid } },
        data: {
          ticketStatus: 'open',
          ticketNumber: newTicketNumber,
          ticketOpenedAt: nowTs,
          assignedTo: null,
          assignedAt: null,
          firstRespondedAt: null,
          lastMessage: messageText,
          lastTimestamp: Math.max(timestamp, currentContact.lastTimestamp || 0),
          unreadCount: 1,
        },
      })

      const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
      const sysText = `🎫 Ticket ${newTicketNumber} created automatically (new message after previous ticket was closed)`
      await tx.message.create({
        data: {
          sessionId, remoteJid, sender: 'system', messageText: sysText,
          timestamp: nowTs, isFromMe: 0, messageId: sysMsgId,
        },
      })
    })

    console.log(`[${sessionId}] 🎫 New ticket ${newTicketNumber} created (strict SLA) for ${remoteJid}`)

    await logAudit({
      userId: 'system', userName: 'System', userRole: 'system',
      action: 'ticket_new_after_close', targetType: 'contact',
      targetId: remoteJid, targetLabel: contactName,
      detail: `New ticket ${newTicketNumber} created after closed ticket`,
    })

    const updatedContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } })
    if (updatedContact && emitToFrontend) {
      emitGlobal(io, 'ticket-new', { sessionId, jid: remoteJid, ticketNumber: newTicketNumber, contact: mapContact(updatedContact) })
      emitGlobal(io, 'new-message', {
        sessionId, remoteJid, sender: 'system',
        messageText: `🎫 Ticket ${newTicketNumber} created automatically (new message after previous ticket was closed)`,
        timestamp: nowTs, isFromMe: false, messageId: `sys_${nowTs}`, isGroup: false,
      })
    }
  } else {
    const updateData: any = {
      lastMessage: messageText,
      lastTimestamp: Math.max(timestamp, existingContact.lastTimestamp || 0),
      unreadCount: unreadCountUpdate,
      name: (!existingContact.name || existingContact.name === '') ? contactName : existingContact.name,
    }

    if (!existingContact.ticketNumber && existingContact.ticketStatus === 'open') {
      updateData.ticketNumber = generateTicketNumber(channelPrefix)
      updateData.ticketOpenedAt = existingContact.ticketOpenedAt || nowTs
      console.log(`[${sessionId}] 🎫 Backfilled ticket ${updateData.ticketNumber} for legacy contact ${remoteJid}`)
    }

    await prisma.contact.update({
      where: { sessionId_jid: { sessionId, jid: remoteJid } },
      data: updateData,
    })
  }

  try {
    await prisma.message.create({
      data: {
        sessionId, remoteJid, sender, messageText, timestamp,
        isFromMe, messageId, mediaUrl: media_url, mediaType: media_type,
        mediaFilename: media_filename, mediaSize: media_size,
      },
    })
  } catch (err) {
    if ((err as any).code !== 'P2002') console.error('Message save error:', (err as Error).message)
  }

  if (emitToFrontend) {
    const refreshedContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } })
    const assignedTo = refreshedContact?.assignedTo

    emitToAssignedAndAdmins(io, assignedTo, 'new-message', {
      sessionId, remoteJid, sender, messageText, timestamp,
      isFromMe: Boolean(isFromMe), messageId, isGroup,
      mediaUrl: media_url, mediaType: media_type, mediaFilename: media_filename, mediaSize: media_size,
    })

    if (!isFromMe) {
      emitToAssignedAndAdmins(io, assignedTo, 'unread-update', {
        sessionId, remoteJid, unreadCount: unreadCountUpdate,
      })

      if (!isGroup && !assignedTo) {
        await autoAssignContact(sessionId, remoteJid, io)
      }
    }
  }
}

async function resolveParticipantName(
  participantJid: string,
  pushName: string,
  sessionId: string,
  participantNames: Map<string, string>,
): Promise<string> {
  if (pushName) {
    participantNames.set(participantJid, pushName)
    return pushName
  }

  if (participantNames.has(participantJid)) {
    return participantNames.get(participantJid)!
  }

  const phoneJid = participantJid.replace('@lid', '@s.whatsapp.net')
  const fromContacts = await prisma.contact.findFirst({
    where: {
      sessionId,
      OR: [{ jid: participantJid }, { jid: phoneJid }],
    },
    select: { name: true },
  })

  if (fromContacts?.name && !/^\d{10,}$/.test(fromContacts.name)) {
    participantNames.set(participantJid, fromContacts.name)
    return fromContacts.name
  }

  const raw = participantJid.split('@')[0]
  if (/^\d{7,15}$/.test(raw)) return `+${raw}`
  return `User-${raw.slice(-4)}`
}

export async function createSession(sessionId: string, sessionName: string, io: Server): Promise<WASocket> {
  const sessionDir = path.join(AUTH_DIR, sessionId)
  const hasExistingAuth = hasStoredAuth(sessionId)

  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true })
  }

  console.log(`[${sessionId}] Starting Baileys connection...`)

  let state: any, saveCreds: () => Promise<void>
  try {
    const authState = await useMultiFileAuthState(sessionDir)
    state = authState.state
    saveCreds = authState.saveCreds
  } catch (err) {
    console.error(`[${sessionId}] Auth state error:`, (err as Error).message)
    throw err
  }

  const logger = {
    level: 'silent' as const,
    info: () => {},
    debug: () => {},
    warn: () => {},
    error: () => {},
    trace: () => {},
    child: function () { return this },
  }

  let sock: WASocket
  try {
    const { version, isLatest } = await fetchLatestBaileysVersion()
    console.log(`[${sessionId}] using WA v${version.join('.')}, isLatest: ${isLatest}`)

    sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      printQRInTerminal: false,
      defaultQueryTimeoutMs: parseInt(process.env.WA_QUERY_TIMEOUT_MS || '60000'),
      connectTimeoutMs: parseInt(process.env.WA_CONNECT_TIMEOUT_MS || '30000'),
      syncFullHistory: false,
      logger,
    })
  } catch (err) {
    console.error(`[${sessionId}] makeWASocket error:`, (err as Error).message)
    throw err
  }

  activeSessions.set(sessionId, sock)

  const existingSession = await prisma.session.findUnique({ where: { id: sessionId } })
  let currentStatus = 'connecting'
  if (existingSession) {
    if (!hasExistingAuth) {
      await prisma.session.update({ where: { id: sessionId }, data: { status: 'scanning' } })
      currentStatus = 'scanning'
    } else {
      currentStatus = existingSession.status || 'connecting'
    }
  } else {
    currentStatus = hasExistingAuth ? 'connecting' : 'scanning'
    await prisma.session.create({ data: { id: sessionId, name: sessionName, status: currentStatus } })
  }
  emitGlobal(io, 'connection-status', { sessionId, status: currentStatus })

  const participantNames = new Map<string, string>()
  sessionParticipantNames.set(sessionId, participantNames)

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log(`[${sessionId}] ✅ QR code received!`)
      try {
        const qrDataUrl = await qrcode.toDataURL(qr, { width: 300 })
        await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'scanning' } })
        io.emit('qr', { sessionId, qr: qrDataUrl })
        emitGlobal(io, 'connection-status', { sessionId, status: 'scanning' })
      } catch (err) {
        console.error(`[${sessionId}] QR conversion error:`, (err as Error).message)
      }
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect?.error as any)?.output?.statusCode
      const reason = lastDisconnect?.error?.message || 'Unknown'
      const isForceDeleted = forceDeletedSessions.has(sessionId)
      const category = classifyDisconnect(statusCode)
      console.log(`[${sessionId}] Connection closed. Code: ${statusCode}, Category: ${category}, Reason: ${reason}, ForceDeleted: ${isForceDeleted}`)

      try {
        await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'disconnected' } })
      } catch (dbErr) {
        console.error(`[${sessionId}] DB update failed during disconnect (non-fatal):`, (dbErr as Error).message)
      }
      emitGlobal(io, 'connection-status', { sessionId, status: 'disconnected' })
      activeSessions.delete(sessionId)
      reconnectingSessions.delete(sessionId)

      const pn = sessionParticipantNames.get(sessionId)
      if (pn) {
        pn.clear()
        sessionParticipantNames.delete(sessionId)
      }

      if (isForceDeleted) {
        console.log(`[${sessionId}] Force deleted. Cleaning auth.`)
        if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true })
        forceDeletedSessions.delete(sessionId)
        return
      }

      if (category === 'fatal') {
        console.log(`[${sessionId}] Fatal disconnect (${statusCode}). Clearing session and alerting admins.`)
        emitToSuperAdmins(io, 'session-error', {
          sessionId,
          code: statusCode,
          message: fatalErrorMessage(statusCode!),
          fatal: true,
        })
        if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true })
        reconnectAttempts.delete(sessionId)
        exhaustedSessions.delete(sessionId)
        return
      }

      if (category === 'conflict') {
        console.log(`[${sessionId}] Conflict disconnect (${statusCode}). Another instance owns this session. Stopping reconnect.`)
        emitToSuperAdmins(io, 'session-error', {
          sessionId,
          code: statusCode,
          message: 'Connection replaced by another device or server instance.',
          fatal: false,
        })
        reconnectAttempts.delete(sessionId)
        exhaustedSessions.delete(sessionId)
        return
      }

      const attempts = (reconnectAttempts.get(sessionId) || 0) + 1

      if (attempts > MAX_RECONNECT_ATTEMPTS) {
        console.log(`[${sessionId}] Exhausted ${MAX_RECONNECT_ATTEMPTS} reconnect attempts. Stopping.`)
        exhaustedSessions.add(sessionId)
        reconnectAttempts.delete(sessionId)
        emitToSuperAdmins(io, 'session-error', {
          sessionId,
          code: statusCode,
          message: `Session failed to reconnect after ${MAX_RECONNECT_ATTEMPTS} attempts. Manual intervention required.`,
          fatal: false,
        })
        return
      }

      reconnectAttempts.set(sessionId, attempts)

      if (reconnectingSessions.has(sessionId)) {
        console.log(`[${sessionId}] Reconnect already in progress. Skipping duplicate attempt #${attempts}.`)
        return
      }

      const delay = statusCode === 515
        ? STREAM_ERROR_DELAY_MS
        : Math.min(BASE_RECONNECT_DELAY_MS * Math.pow(2, attempts - 1), MAX_RECONNECT_DELAY_MS)

      console.log(`[${sessionId}] Reconnecting in ${(delay / 1000).toFixed(1)}s (attempt ${attempts}/${MAX_RECONNECT_ATTEMPTS})...`)
      reconnectingSessions.add(sessionId)

      setTimeout(() => {
        if (forceDeletedSessions.has(sessionId) || exhaustedSessions.has(sessionId)) {
          reconnectingSessions.delete(sessionId)
          console.log(`[${sessionId}] Reconnect cancelled (session was deleted or exhausted during wait).`)
          return
        }

        createSession(sessionId, sessionName, io).then(() => {
          reconnectingSessions.delete(sessionId)
        }).catch((err) => {
          reconnectingSessions.delete(sessionId)
          console.error(`[${sessionId}] Reconnect attempt ${attempts} failed:`, (err as Error).message)
        })
      }, delay)
    }

    if (connection === 'open' || update.isOnline === true) {
      console.log(`[${sessionId}] Connected to WhatsApp! (connection: ${connection}, isOnline: ${update.isOnline})`)
      reconnectAttempts.delete(sessionId)
      reconnectingSessions.delete(sessionId)
      exhaustedSessions.delete(sessionId)
      try {
        await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'connected' } })
      } catch (dbErr) {
        console.error(`[${sessionId}] DB update failed during connect (non-fatal):`, (dbErr as Error).message)
      }
      emitGlobal(io, 'connection-status', { sessionId, status: 'connected' })
    }
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
    const isRealTime = type === 'notify'

    if (isRealTime) {
      try {
        const currentSession = await prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } })
        if (currentSession && currentSession.status !== 'connected') {
          console.log(`[${sessionId}] 🩹 Self-healing status to 'connected' (message received while ${currentSession.status})`)
          await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'connected' } })
          emitGlobal(io, 'connection-status', { sessionId, status: 'connected' })
        }
      } catch (err) { /* best effort */ }
    }
    if (!isRealTime) return

    for (const msg of msgs) {
      try { await processMessage(msg, sessionId, io, sock, participantNames, true) }
      catch (err) { console.error(`[${sessionId}] processMessage error (skipped):`, (err as Error).message) }
    }
  })

  sock.ev.on('chats.upsert', async (chats) => {
    try {
      const updated = await updateExistingChatsFromHistory(sessionId, chats)
      if (updated > 0) emitHistorySyncSoon(io, sessionId)
    } catch (err) {
      console.error(`[${sessionId}] chats.upsert error:`, (err as Error).message)
    }
  })

  sock.ev.on('chats.update', async (updates) => {
    try {
      const updated = await updateExistingChatsFromHistory(sessionId, updates)
      if (updated > 0) emitHistorySyncSoon(io, sessionId)
    } catch (err) {
      console.error(`[${sessionId}] chats.update error:`, (err as Error).message)
    }
  })

  sock.ev.on('contacts.upsert', async (contacts) => {
    try {
      const updated = await updateExistingContactNames(sessionId, contacts)
      if (updated > 0) emitHistorySyncSoon(io, sessionId)
    } catch (err) {
      console.error(`[${sessionId}] contacts.upsert error:`, (err as Error).message)
    }
  })

  sock.ev.on('contacts.update', async (updates) => {
    try {
      const updated = await updateExistingContactNames(sessionId, updates)
      if (updated > 0) emitHistorySyncSoon(io, sessionId)
    } catch (err) {
      console.error(`[${sessionId}] contacts.update error:`, (err as Error).message)
    }
  })

  sock.ev.on('messaging-history.set', async ({ chats = [], contacts: syncedContacts = [], progress, isLatest, syncType }) => {
    try {
      const [chatUpdates, contactUpdates] = await Promise.all([
        updateExistingChatsFromHistory(sessionId, chats),
        updateExistingContactNames(sessionId, syncedContacts),
      ])

      if (chatUpdates > 0 || contactUpdates > 0) emitHistorySyncSoon(io, sessionId)
      if (progress != null || isLatest != null) {
        console.log(`[${sessionId}] History sync progress=${progress ?? 'n/a'} isLatest=${isLatest ?? 'n/a'} syncType=${syncType ?? 'n/a'} updates=${chatUpdates + contactUpdates}`)
      }
    } catch (err) {
      console.error(`[${sessionId}] messaging-history.set error:`, (err as Error).message)
    }
  })

  return sock
}

export async function sendMessage(sessionId: string, jid: string, text: string) {
  const sock = activeSessions.get(sessionId)
  if (!sock) throw new Error('Session not found or not connected')

  const isGroup = jid.endsWith('@g.us')
  const doSend = async () => sock.sendMessage(jid, { text })

  let result: any
  try {
    if (isGroup) {
      try { await sock.groupMetadata(jid) } catch (metaErr) { /* ignore */ }
    }
    result = await doSend()
  } catch (err) {
    if (isGroup && (err as Error).message?.includes('not-acceptable')) {
      await new Promise(r => setTimeout(r, 1000))
      result = await doSend()
    } else {
      throw err
    }
  }

  const timestamp = Math.floor(Date.now() / 1000)
  const messageId = result.key.id

  try {
    await prisma.message.create({
      data: { sessionId, remoteJid: jid, sender: 'me', messageText: text, timestamp, isFromMe: 1, messageId },
    })
  } catch (e) { if ((e as any).code !== 'P2002') throw e }

  try {
    const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } })
    await prisma.contact.upsert({
      where: { sessionId_jid: { sessionId, jid } },
      create: { sessionId, jid, name: jid.split('@')[0], lastMessage: text, lastTimestamp: timestamp },
      update: { lastMessage: text, lastTimestamp: timestamp },
    })

    if (existing && existing.ticketStatus === 'open' && !existing.firstRespondedAt) {
      await prisma.contact.update({
        where: { sessionId_jid: { sessionId, jid } },
        data: { firstRespondedAt: timestamp },
      })
      console.log(`[FRT] ✅ First response recorded for ${jid} at ${timestamp}`)
    }
  } catch (e) { /* best effort */ }

  return { messageId, timestamp }
}

export function getSession(sessionId: string): WASocket | undefined {
  return activeSessions.get(sessionId)
}

export async function deleteSession(sessionId: string) {
  forceDeletedSessions.add(sessionId)

  const sock = activeSessions.get(sessionId)
  if (sock) {
    try { sock.logout() } catch (e) { /* ignore */ }
    try { sock.end(new Error('Session deleted')) } catch (e) { /* ignore */ }
    activeSessions.delete(sessionId)
  }
  reconnectAttempts.delete(sessionId)
  reconnectingSessions.delete(sessionId)
  exhaustedSessions.delete(sessionId)

  const pn = sessionParticipantNames.get(sessionId)
  if (pn) {
    pn.clear()
    sessionParticipantNames.delete(sessionId)
  }

  const sessionDir = path.join(AUTH_DIR, sessionId)
  if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true })

  await prisma.session.deleteMany({ where: { id: sessionId } })
}

export async function restoreAllSessions(io: Server) {
  _ioRef = io
  const sessions = await prisma.session.findMany({ select: { id: true, name: true } })
  console.log(`[Startup] Restoring ${sessions.length} WA sessions (staggered, 3s apart)...`)

  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i]
    try {
      if (!hasStoredAuth(session.id)) {
        await prisma.session.updateMany({ where: { id: session.id }, data: { status: 'disconnected' } })
        console.log(`[Startup] Skipping ${session.id}: no stored WhatsApp auth yet`)
        continue
      }
      await createSession(session.id, session.name, io)
    } catch (err) {
      console.error(`[Startup] Failed to restore ${session.id}:`, (err as Error).message)
    }
    if (i < sessions.length - 1) {
      await new Promise(r => setTimeout(r, 3000))
    }
  }

  console.log(`[Startup] ✅ All ${sessions.length} sessions restore initiated.`)

  startHealthCheck(io)
}

export async function restoreSession(sessionId: string, io: Server) {
  const session = await prisma.session.findUnique({ where: { id: sessionId } })
  if (!session) throw new Error('Session not found')
  const existingSock = activeSessions.get(sessionId)
  if (existingSock) {
    try { existingSock.end(new Error('Session restoring')) } catch (e) { /* ignore */ }
    activeSessions.delete(sessionId)
  }
  reconnectAttempts.delete(sessionId)
  reconnectingSessions.delete(sessionId)
  exhaustedSessions.delete(sessionId)

  const pnr = sessionParticipantNames.get(sessionId)
  if (pnr) {
    pnr.clear()
    sessionParticipantNames.delete(sessionId)
  }

  await createSession(session.id, session.name, io)
  return { id: session.id, name: session.name, status: 'scanning' }
}

export async function newQRSession(sessionId: string, io: Server) {
  return restoreSession(sessionId, io)
}

let healthCheckInterval: NodeJS.Timeout | null = null

function startHealthCheck(io: Server) {
  if (healthCheckInterval) clearInterval(healthCheckInterval)

  const HEALTH_CHECK_INTERVAL_MS = 2 * 60 * 1000

  healthCheckInterval = setInterval(async () => {
    try {
      const dbSessions = await prisma.session.findMany({ select: { id: true, name: true, status: true } })
      let revived = 0

      for (const session of dbSessions) {
        const hasActiveSocket = activeSessions.has(session.id)
        const isForceDeleted = forceDeletedSessions.has(session.id)
        const isExhausted = exhaustedSessions.has(session.id)
        const isReconnecting = reconnectingSessions.has(session.id)
        const authDir = path.join(AUTH_DIR, session.id)
        const hasAuthFiles = fs.existsSync(authDir)

        if (isForceDeleted || !hasAuthFiles || isExhausted || isReconnecting) continue

        if (!hasActiveSocket) {
          console.log(`[HealthCheck] Session ${session.id} (${session.name}) has no active socket. Reviving...`)
          reconnectingSessions.add(session.id)
          reconnectAttempts.delete(session.id)
          try {
            await createSession(session.id, session.name, io)
            reconnectingSessions.delete(session.id)
            revived++
          } catch (err) {
            reconnectingSessions.delete(session.id)
            console.error(`[HealthCheck] Failed to revive ${session.id}:`, (err as Error).message)
          }
          await new Promise(r => setTimeout(r, 3000))
        }
      }

      if (revived > 0) {
        console.log(`[HealthCheck] Revived ${revived} dead session(s).`)
      }
    } catch (err) {
      console.error('[HealthCheck] Error during health check:', (err as Error).message)
    }
  }, HEALTH_CHECK_INTERVAL_MS)

  healthCheckInterval.unref()
  console.log(`[HealthCheck] 🩺 Started. Checking every ${HEALTH_CHECK_INTERVAL_MS / 1000}s for dead sessions.`)
}
