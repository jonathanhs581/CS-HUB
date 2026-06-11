import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  type WASocket,
} from '@whiskeysockets/baileys'
import type { Server } from 'socket.io'
import { prisma } from './db'
import {
  emitToTenant,
  emitToTenantSuperAdmins,
} from './utils/socketRoomManager'
import { processMessage } from './utils/messageProcessor'
import { updateExistingChatsFromHistory, updateExistingContactNames, emitHistorySyncSoon } from './utils/historySync'
import { useDBAuthState, hasDBAuth, deleteDBAuth } from './utils/authState'
import { DEFAULT_TENANT } from './utils/constants'

const activeSessions = new Map<string, WASocket>()
const reconnectAttempts = new Map<string, number>()
const exhaustedSessions = new Set<string>()
const reconnectingSessions = new Set<string>()
const sessionParticipantNames = new Map<string, Map<string, string>>()
const forceDeletedSessions = new Set<string>()
let isSessionManagerStopping = false

let _ioRef: Server | null = null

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

export async function createSession(
  sessionId: string,
  sessionName: string,
  io: Server,
  tenantId: string = DEFAULT_TENANT.ID
): Promise<WASocket> {
  if (isSessionManagerStopping) {
    throw new Error('Session manager is stopping')
  }
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID

  const hasExistingAuth = await hasDBAuth(sessionId)

  console.log(`[${sessionId}] Starting Baileys connection...`)

  let state: any, saveCreds: () => Promise<void>
  try {
    const authState = await useDBAuthState(sessionId)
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
    const sessionTenantId = existingSession.tenantId || effectiveTenantId
    if (!hasExistingAuth) {
      await prisma.session.update({ where: { id: sessionId }, data: { tenantId: sessionTenantId, status: 'scanning' } })
      currentStatus = 'scanning'
    } else {
      currentStatus = existingSession.status || 'connecting'
      if (!existingSession.tenantId) {
        await prisma.session.update({ where: { id: sessionId }, data: { tenantId: sessionTenantId } })
      }
    }
  } else {
    currentStatus = hasExistingAuth ? 'connecting' : 'scanning'
    await prisma.session.create({ data: { id: sessionId, tenantId: effectiveTenantId, name: sessionName, status: currentStatus } })
  }
  emitToTenant(io, effectiveTenantId, 'connection-status', { sessionId, status: currentStatus })

  const participantNames = new Map<string, string>()
  sessionParticipantNames.set(sessionId, participantNames)

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log(`[${sessionId}] QR code received!`)
      try {
        const qrcode = (await import('qrcode')).default
        const qrDataUrl = await qrcode.toDataURL(qr, { width: 300 })
        await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'scanning' } })
        emitToTenantSuperAdmins(io, effectiveTenantId, 'qr', { sessionId, qr: qrDataUrl })
        emitToTenant(io, effectiveTenantId, 'connection-status', { sessionId, status: 'scanning' })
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
      emitToTenant(io, effectiveTenantId, 'connection-status', { sessionId, status: 'disconnected' })
      activeSessions.delete(sessionId)
      reconnectingSessions.delete(sessionId)

      const pn = sessionParticipantNames.get(sessionId)
      if (pn) {
        pn.clear()
        sessionParticipantNames.delete(sessionId)
      }

      if (isForceDeleted) {
        console.log(`[${sessionId}] Force deleted. Cleaning auth.`)
        await deleteDBAuth(sessionId).catch(e => console.error(`[${sessionId}] Auth cleanup error:`, (e as Error).message))
        forceDeletedSessions.delete(sessionId)
        return
      }

      if (category === 'fatal') {
        console.log(`[${sessionId}] Fatal disconnect (${statusCode}). Clearing session and alerting admins.`)
        emitToTenantSuperAdmins(io, effectiveTenantId, 'session-error', {
          sessionId,
          code: statusCode,
          message: fatalErrorMessage(statusCode!),
          fatal: true,
        })
        await deleteDBAuth(sessionId).catch(e => console.error(`[${sessionId}] Auth cleanup error:`, (e as Error).message))
        reconnectAttempts.delete(sessionId)
        exhaustedSessions.delete(sessionId)
        return
      }

      if (category === 'conflict') {
        console.log(`[${sessionId}] Conflict disconnect (${statusCode}). Another instance owns this session. Stopping reconnect.`)
        emitToTenantSuperAdmins(io, effectiveTenantId, 'session-error', {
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
        emitToTenantSuperAdmins(io, effectiveTenantId, 'session-error', {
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
        if (isSessionManagerStopping) {
          reconnectingSessions.delete(sessionId)
          return
        }

        if (forceDeletedSessions.has(sessionId) || exhaustedSessions.has(sessionId)) {
          reconnectingSessions.delete(sessionId)
          console.log(`[${sessionId}] Reconnect cancelled (session was deleted or exhausted during wait).`)
          return
        }

        createSession(sessionId, sessionName, io, effectiveTenantId).then(() => {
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
        await prisma.session.updateMany({ where: { id: sessionId }, data: { tenantId: effectiveTenantId, status: 'connected' } })
      } catch (dbErr) {
        console.error(`[${sessionId}] DB update failed during connect (non-fatal):`, (dbErr as Error).message)
      }
      emitToTenant(io, effectiveTenantId, 'connection-status', { sessionId, status: 'connected' })
    }
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
    const isRealTime = type === 'notify'

    if (isRealTime) {
      try {
        const currentSession = await prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } })
        if (currentSession && currentSession.status !== 'connected') {
          console.log(`[${sessionId}] Self-healing status to 'connected' (message received while ${currentSession.status})`)
          await prisma.session.updateMany({ where: { id: sessionId }, data: { tenantId: effectiveTenantId, status: 'connected' } })
          emitToTenant(io, effectiveTenantId, 'connection-status', { sessionId, status: 'connected' })
        }
      } catch (err) { /* best effort */ }
    }
    if (!isRealTime) return

    for (const msg of msgs) {
      try { await processMessage(msg, sessionId, io, sock, participantNames, true, effectiveTenantId) }
      catch (err) { console.error(`[${sessionId}] processMessage error (skipped):`, (err as Error).message) }
    }
  })

  sock.ev.on('chats.upsert', async (chats) => {
    try {
      const updated = await updateExistingChatsFromHistory(sessionId, chats, effectiveTenantId)
      if (updated > 0) emitHistorySyncSoon(io, sessionId, effectiveTenantId)
    } catch (err) {
      console.error(`[${sessionId}] chats.upsert error:`, (err as Error).message)
    }
  })

  sock.ev.on('chats.update', async (updates) => {
    try {
      const updated = await updateExistingChatsFromHistory(sessionId, updates, effectiveTenantId)
      if (updated > 0) emitHistorySyncSoon(io, sessionId, effectiveTenantId)
    } catch (err) {
      console.error(`[${sessionId}] chats.update error:`, (err as Error).message)
    }
  })

  sock.ev.on('contacts.upsert', async (contacts) => {
    try {
      const updated = await updateExistingContactNames(sessionId, contacts, effectiveTenantId)
      if (updated > 0) emitHistorySyncSoon(io, sessionId, effectiveTenantId)
    } catch (err) {
      console.error(`[${sessionId}] contacts.upsert error:`, (err as Error).message)
    }
  })

  sock.ev.on('contacts.update', async (updates) => {
    try {
      const updated = await updateExistingContactNames(sessionId, updates, effectiveTenantId)
      if (updated > 0) emitHistorySyncSoon(io, sessionId, effectiveTenantId)
    } catch (err) {
      console.error(`[${sessionId}] contacts.update error:`, (err as Error).message)
    }
  })

  sock.ev.on('messaging-history.set', async ({ chats = [], contacts: syncedContacts = [], progress, isLatest, syncType }) => {
    try {
      const [chatUpdates, contactUpdates] = await Promise.all([
        updateExistingChatsFromHistory(sessionId, chats, effectiveTenantId),
        updateExistingContactNames(sessionId, syncedContacts, effectiveTenantId),
      ])

      if (chatUpdates > 0 || contactUpdates > 0) emitHistorySyncSoon(io, sessionId, effectiveTenantId)
      if (progress != null || isLatest != null) {
        console.log(`[${sessionId}] History sync progress=${progress ?? 'n/a'} isLatest=${isLatest ?? 'n/a'} syncType=${syncType ?? 'n/a'} updates=${chatUpdates + contactUpdates}`)
      }
    } catch (err) {
      console.error(`[${sessionId}] messaging-history.set error:`, (err as Error).message)
    }
  })

  return sock
}

export async function sendMessage(
  sessionId: string,
  jid: string,
  text: string,
  tenantId: string = DEFAULT_TENANT.ID
) {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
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
      data: { tenantId: effectiveTenantId, sessionId, remoteJid: jid, sender: 'me', messageText: text, timestamp, isFromMe: 1, messageId },
    })
  } catch (e) { if ((e as any).code !== 'P2002') throw e }

  try {
    const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } })
    await prisma.contact.upsert({
      where: { sessionId_jid: { sessionId, jid } },
      create: { tenantId: effectiveTenantId, sessionId, jid, name: jid.split('@')[0], lastMessage: text, lastTimestamp: timestamp },
      update: { tenantId: effectiveTenantId, lastMessage: text, lastTimestamp: timestamp },
    })

    if (existing && existing.ticketStatus === 'open' && !existing.firstRespondedAt) {
      await prisma.contact.update({
        where: { sessionId_jid: { sessionId, jid } },
        data: { tenantId: effectiveTenantId, firstRespondedAt: timestamp },
      })
      console.log(`[FRT] First response recorded for ${jid} at ${timestamp}`)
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

  await deleteDBAuth(sessionId)

  await prisma.session.deleteMany({ where: { id: sessionId } })
}

export async function restoreAllSessions(io: Server) {
  if (isSessionManagerStopping) {
    console.log('[Startup] Session restore skipped because shutdown is in progress.')
    return
  }

  _ioRef = io
  const sessions = await prisma.session.findMany({ select: { id: true, name: true, tenantId: true } })
  console.log(`[Startup] Restoring ${sessions.length} WA sessions (staggered, 3s apart)...`)

  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i]
    try {
      if (!await hasDBAuth(session.id)) {
        await prisma.session.updateMany({ where: { id: session.id }, data: { tenantId: session.tenantId || DEFAULT_TENANT.ID, status: 'disconnected' } })
        console.log(`[Startup] Skipping ${session.id}: no stored WhatsApp auth yet`)
        continue
      }
      await createSession(session.id, session.name, io, session.tenantId || DEFAULT_TENANT.ID)
    } catch (err) {
      console.error(`[Startup] Failed to restore ${session.id}:`, (err as Error).message)
    }
    if (i < sessions.length - 1) {
      await new Promise(r => setTimeout(r, 3000))
    }
  }

  console.log(`[Startup] All ${sessions.length} sessions restore initiated.`)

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

  await createSession(session.id, session.name, io, session.tenantId || DEFAULT_TENANT.ID)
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
      const dbSessions = await prisma.session.findMany({ select: { id: true, name: true, status: true, tenantId: true } })
      let revived = 0

      for (const session of dbSessions) {
        const hasActiveSocket = activeSessions.has(session.id)
        const isForceDeleted = forceDeletedSessions.has(session.id)
        const isExhausted = exhaustedSessions.has(session.id)
        const isReconnecting = reconnectingSessions.has(session.id)

        if (isForceDeleted || isExhausted || isReconnecting) continue

        const hasAuth = await hasDBAuth(session.id)
        if (!hasAuth) continue

        if (!hasActiveSocket) {
          console.log(`[HealthCheck] Session ${session.id} (${session.name}) has no active socket. Reviving...`)
          reconnectingSessions.add(session.id)
          reconnectAttempts.delete(session.id)
          try {
            await createSession(session.id, session.name, io, session.tenantId || DEFAULT_TENANT.ID)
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
  console.log(`[HealthCheck] Started. Checking every ${HEALTH_CHECK_INTERVAL_MS / 1000}s for dead sessions.`)
}

export function stopSessionManager() {
  isSessionManagerStopping = true

  if (healthCheckInterval) {
    clearInterval(healthCheckInterval)
    healthCheckInterval = null
  }

  for (const [sessionId, sock] of activeSessions.entries()) {
    try { sock.end(new Error('Server shutting down')) } catch (e) { /* ignore */ }
    activeSessions.delete(sessionId)
  }

  reconnectAttempts.clear()
  reconnectingSessions.clear()
  exhaustedSessions.clear()
  forceDeletedSessions.clear()
  sessionParticipantNames.clear()
  _ioRef = null
}
