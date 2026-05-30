import { downloadMediaMessage, type WASocket } from '@whiskeysockets/baileys'
import type { Server } from 'socket.io'
import { prisma } from '../db'
import { emitToTenant, emitToTenantAssignedAndAdmins } from './socketRoomManager'
import { mapContact } from './fieldMapper'
import { uploadMedia } from './supabaseStorage'
import { generateTicketNumber, deriveChannelPrefix } from './ticketGenerator'
import { autoAssignContact } from './autoAssign'
import { logAudit } from './auditLogger'
import { DEFAULT_TENANT, LIMITS } from './constants'

export function extractMessageText(msg: any): string | null {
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

export function sanitizeText(text: string | null | undefined, maxLength = 10000): string | null | undefined {
  if (!text || typeof text !== 'string') return text
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .substring(0, maxLength)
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

export async function processMessage(
  msg: any,
  sessionId: string,
  io: Server,
  sock: WASocket,
  participantNames: Map<string, string>,
  emitToFrontend: boolean,
  tenantId: string = DEFAULT_TENANT.ID,
) {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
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
      const MAX_MEDIA_SIZE_BYTES = LIMITS.MEDIA_UPLOAD_MAX_BYTES
      const estimatedSize = mediaMessage.fileLength
        ? (typeof mediaMessage.fileLength === 'object'
          ? (mediaMessage.fileLength.low || Number(mediaMessage.fileLength))
          : Number(mediaMessage.fileLength))
        : 0

      if (estimatedSize > MAX_MEDIA_SIZE_BYTES) {
        console.warn(`[${sessionId}] Media too large (${(estimatedSize / 1024 / 1024).toFixed(1)}MB > ${LIMITS.MEDIA_UPLOAD_MAX_MB}MB limit). Skipping download for ${remoteJid}`)
        if (!messageText) messageText = `[Media: File too large to download]`
      } else {
        const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
          logger: console,
          reuploadRequest: sock.updateMediaMessage,
        } as any)

        if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
          console.warn(`[${sessionId}] Downloaded media exceeds ${LIMITS.MEDIA_UPLOAD_MAX_MB}MB (${(buffer.length / 1024 / 1024).toFixed(1)}MB). Discarding.`)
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
        tenantId: effectiveTenantId,
        sessionId, jid: remoteJid, name: contactName,
        lastMessage: messageText, lastTimestamp: timestamp,
        unreadCount: isFromMe ? 0 : 1,
        ticketNumber, ticketStatus: 'open', ticketOpenedAt: nowTs,
      },
    })
    console.log(`[${sessionId}] New ticket ${ticketNumber} created for ${remoteJid}`)
  } else if (existingContact.ticketStatus === 'closed' && !isFromMe) {
    const newTicketNumber = generateTicketNumber(channelPrefix)

    await prisma.$transaction(async (tx) => {
      const currentContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } })
      if (!currentContact || currentContact.ticketStatus !== 'closed') {
        console.log(`[${sessionId}] Ticket already opened by another process, skipping`)
        return
      }

      await tx.contact.update({
        where: { sessionId_jid: { sessionId, jid: remoteJid } },
        data: {
          ticketStatus: 'open',
          tenantId: effectiveTenantId,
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
      const sysText = `Ticket ${newTicketNumber} created automatically (new message after previous ticket was closed)`
      await tx.message.create({
        data: {
          tenantId: effectiveTenantId,
          sessionId, remoteJid, sender: 'system', messageText: sysText,
          timestamp: nowTs, isFromMe: 0, messageId: sysMsgId,
        },
      })
    })

    console.log(`[${sessionId}] New ticket ${newTicketNumber} created (strict SLA) for ${remoteJid}`)

    await logAudit({
      tenantId: effectiveTenantId,
      userId: 'system', userName: 'System', userRole: 'system',
      action: 'ticket_new_after_close', targetType: 'contact',
      targetId: remoteJid, targetLabel: contactName,
      detail: `New ticket ${newTicketNumber} created after closed ticket`,
    })

    const updatedContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } })
    if (updatedContact && emitToFrontend) {
      emitToTenant(io, effectiveTenantId, 'ticket-new', { sessionId, jid: remoteJid, ticketNumber: newTicketNumber, contact: mapContact(updatedContact) })
      emitToTenant(io, effectiveTenantId, 'new-message', {
        sessionId, remoteJid, sender: 'system',
        messageText: `Ticket ${newTicketNumber} created automatically (new message after previous ticket was closed)`,
        timestamp: nowTs, isFromMe: false, messageId: `sys_${nowTs}`, isGroup: false,
      })
    }
  } else {
    const updateData: any = {
      lastMessage: messageText,
      tenantId: effectiveTenantId,
      lastTimestamp: Math.max(timestamp, existingContact.lastTimestamp || 0),
      unreadCount: unreadCountUpdate,
      name: (!existingContact.name || existingContact.name === '') ? contactName : existingContact.name,
    }

    if (!existingContact.ticketNumber && existingContact.ticketStatus === 'open') {
      updateData.ticketNumber = generateTicketNumber(channelPrefix)
      updateData.ticketOpenedAt = existingContact.ticketOpenedAt || nowTs
      console.log(`[${sessionId}] Backfilled ticket ${updateData.ticketNumber} for legacy contact ${remoteJid}`)
    }

    await prisma.contact.update({
      where: { sessionId_jid: { sessionId, jid: remoteJid } },
      data: updateData,
    })
  }

  try {
    await prisma.message.create({
      data: {
        tenantId: effectiveTenantId,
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

    emitToTenantAssignedAndAdmins(io, effectiveTenantId, assignedTo, 'new-message', {
      sessionId, remoteJid, sender, messageText, timestamp,
      isFromMe: Boolean(isFromMe), messageId, isGroup,
      mediaUrl: media_url, mediaType: media_type, mediaFilename: media_filename, mediaSize: media_size,
    })

    if (!isFromMe) {
      emitToTenantAssignedAndAdmins(io, effectiveTenantId, assignedTo, 'unread-update', {
        sessionId, remoteJid, unreadCount: unreadCountUpdate,
      })

      if (!isGroup && !assignedTo) {
        await autoAssignContact(sessionId, remoteJid, io, effectiveTenantId)
      }
    }
  }
}
