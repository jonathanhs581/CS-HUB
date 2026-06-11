import { Router } from 'express'
import { mapContact, mapMessage, mapTicketHistory } from '../utils/fieldMapper'
import crypto from 'node:crypto'
import multer from 'multer'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireApprovedRole, requireRole } from '../middleware/roleMiddleware'
import { LIMITS, ROLES } from '../utils/constants'
import { logAudit } from '../utils/auditLogger'
import {
  createSession,
  deleteSession,
  restoreSession,
  newQRSession,
  getSession,
} from '../sessionManager'
import { assignPendingContactsToAgent } from '../utils/autoAssign'
import {
  emitToTenantUserAndAdmins,
  emitToTenantAssignedAndAdmins,
  emitToTenant,
  emitToTenantSuperAdmins,
} from '../utils/socketRoomManager'
import {
  generateTicketNumber,
  deriveChannelPrefix,
} from '../utils/ticketGenerator'
import { uploadMedia } from '../utils/supabaseStorage'
import { getClientIp } from '../utils/requestHelpers'
import { asyncHandler } from '../utils/asyncHandler'

const router = Router()
const APPROVED_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.SUPERVISOR,
  ROLES.AGENT,
] as const

async function requireContactAccess(
  req: any,
  res: any,
  sessionId: string,
  jidParam: string
) {
  const jid = decodeURIComponent(jidParam)
  const contact = await prisma.contact.findUnique({
    where: { sessionId_jid: { sessionId, jid } },
  })

  if (!contact || contact.tenantId !== req.user!.tenantId) {
    res.status(404).json({ error: 'Contact not found' })
    return null
  }

  if (
    req.user!.role === ROLES.AGENT &&
    contact.assignedTo !== req.user!.userId
  ) {
    res.status(403).json({ error: 'Not assigned to you' })
    return null
  }

  return { contact, jid }
}

async function requireSessionAccess(req: any, res: any, sessionId: string) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
  })

  if (!session || session.tenantId !== req.user!.tenantId) {
    res.status(404).json({ error: 'Session not found' })
    return null
  }

  return session
}

router.get(
  '/',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const sessions = await prisma.session.findMany({
      where: { tenantId: req.user!.tenantId },
      select: { id: true, name: true, status: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    })
    res.json(sessions)
  })
)

router.get(
  '/assigned',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const { userId, role } = req.user!
    const { sessionId } = req.query as { sessionId?: string }
    const page = Math.max(1, parseInt(req.query.page as string) || 1)
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit as string) || 50)
    )
    const offset = (page - 1) * limit
    const statusParam = ((req.query.status as string) || 'open').toLowerCase()
    let whereClause: any = { tenantId: req.user!.tenantId }
    if (statusParam === 'open' || statusParam === 'closed') {
      whereClause.ticketStatus = statusParam
    }
    if (role === 'agent') {
      whereClause.assignedTo = userId
      if (sessionId && sessionId !== 'all') whereClause.sessionId = sessionId
    } else {
      if (sessionId && sessionId !== 'all') whereClause.sessionId = sessionId
    }
    const [total, contacts] = await Promise.all([
      prisma.contact.count({ where: whereClause }),
      prisma.contact.findMany({
        where: whereClause,
        select: {
          id: true,
          sessionId: true,
          jid: true,
          name: true,
          lastMessage: true,
          lastTimestamp: true,
          unreadCount: true,
          assignedTo: true,
          tag: true,
          priority: true,
          assignedAt: true,
          ticketStatus: true,
          ticketNumber: true,
          ticketOpenedAt: true,
          session: { select: { name: true } },
        },
        orderBy: { lastTimestamp: 'desc' },
        take: limit,
        skip: offset,
      }),
    ])
    const formattedContacts = contacts.map((c) => mapContact(c))
    res.json({
      data: formattedContacts,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    })
  })
)

router.post(
  '/',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const { name } = req.body as { name: string }
    if (!name || !name.trim())
      return res.status(400).json({ error: 'Session name is required' })
    if (name.trim().length > 100)
      return res.status(400).json({ error: 'Session name must be 100 characters or less' })
    const sessionId = 'wa_' + crypto.randomBytes(6).toString('hex')
    console.log(`[API] Creating session: ${sessionId} (${name.trim()})`)
    res.json({ id: sessionId, name: name.trim(), status: 'scanning' })
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'session_added',
      targetType: 'session',
      targetLabel: name.trim(),
      ipAddress: getClientIp(req),
    })
    const io = req.app.get('io')
    createSession(sessionId, name.trim(), io, req.user!.tenantId).catch((err) => {
      console.error(
        `[API] Background session creation failed for ${sessionId}:`,
        (err as Error).message
      )
    })
  })
)

router.delete(
  '/:id',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const target = await prisma.session.findUnique({
      where: { id: req.params.id },
    })
    if (!target || target.tenantId !== req.user!.tenantId) {
      return res.status(404).json({ error: 'Session not found' })
    }
    await deleteSession(req.params.id as string)
    const io = req.app.get('io')
    if (io) emitToTenant(io, req.user!.tenantId, 'session-deleted', { sessionId: req.params.id })
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'session_deleted',
      targetType: 'session',
      targetLabel: target ? target.name : req.params.id,
      ipAddress: getClientIp(req),
    })
    res.json({ success: true })
  })
)

router.post(
  '/:id/reconnect',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const io = req.app.get('io')
    const target = await requireSessionAccess(req, res, req.params.id as string)
    if (!target) return
    const result = await restoreSession(req.params.id as string, io)
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'session_reconnected',
      targetType: 'session',
      targetLabel: target ? target.name : req.params.id,
      ipAddress: getClientIp(req),
    })
    res.json(result)
  })
)

router.post(
  '/:id/new-qr',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const io = req.app.get('io')
    const target = await requireSessionAccess(req, res, req.params.id as string)
    if (!target) return
    const result = await newQRSession(req.params.id as string, io)
    res.json(result)
  })
)

const upload = multer({
  limits: { fileSize: LIMITS.MEDIA_UPLOAD_MAX_BYTES },
  fileFilter: (req, file, cb) => {
    const extensionToMimePattern: Record<string, RegExp> = {
      jpg: /^image\/jpe?g$/,
      jpeg: /^image\/jpe?g$/,
      png: /^image\/png$/,
      gif: /^image\/gif$/,
      webp: /^image\/webp$/,
      pdf: /^application\/pdf$/,
      doc: /^application\/(msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/,
      docx: /^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$/,
      xls: /^application\/(vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/,
      xlsx: /^application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet$/,
      ppt: /^application\/(vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.presentationml\.presentation)$/,
      pptx: /^application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation$/,
      txt: /^text\/plain$/,
      zip: /^application\/(zip|x-zip-compressed|octet-stream)$/,
      mp3: /^audio\/(mpeg|mp3)$/,
      ogg: /^audio\/ogg$/,
      m4a: /^audio\/(mp4|x-m4a)$/,
      wav: /^audio\/(wav|x-wav)$/,
      mp4: /^video\/mp4$/,
      mov: /^video\/quicktime$/,
      avi: /^video\/(avi|msvideo|x-msvideo)$/,
    }
    const ext = file.originalname.split('.').pop()?.toLowerCase()
    const pattern = ext ? extensionToMimePattern[ext] : null
    if (pattern && pattern.test(file.mimetype)) {
      return cb(null, true)
    }
    cb(new Error('Invalid file type or mismatched MIME type.'))
  },
})

router.post(
  '/:id/send-media',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const { id: sessionId } = req.params as { id: string }
    const { jid: jidParam, caption } = req.body as {
      jid: string
      caption?: string
    }
    if (!jidParam) return res.status(400).json({ error: 'jid is required' })
    if (!req.file) return res.status(400).json({ error: 'File is required' })
    if (req.file.size > LIMITS.MEDIA_UPLOAD_MAX_BYTES)
      return res
        .status(400)
        .json({ error: `File exceeds ${LIMITS.MEDIA_UPLOAD_MAX_MB}MB` })
    if (caption && caption.length > 1000)
      return res.status(400).json({ error: 'Caption exceeds limits' })
    if (req.file.originalname && req.file.originalname.length > 255)
      return res.status(400).json({ error: 'Filename exceeds limits' })
    const access = await requireContactAccess(req, res, sessionId, jidParam)
    if (!access) return
    const { jid } = access
    const sock = getSession(sessionId)
    if (!sock) return res.status(404).json({ error: 'Session not found' })
    const buffer = req.file.buffer
    const mimetype = req.file.mimetype
    const originalName = req.file.originalname
    let sendOptions: any = {}
    if (mimetype.includes('image')) {
      sendOptions = { image: buffer, caption: caption || '' }
    } else if (mimetype.includes('video')) {
      sendOptions = { video: buffer, caption: caption || '' }
    } else if (mimetype.includes('audio')) {
      sendOptions = { audio: buffer, mimetype, ptt: false }
    } else {
      sendOptions = {
        document: buffer,
        mimetype,
        fileName: originalName,
        caption: caption || '',
      }
    }
    const result = await sock.sendMessage(jid, sendOptions)
    if (!result?.key?.id)
      return res
        .status(500)
        .json({ error: 'Failed to send message — no message ID returned' })
    const timestamp = Math.floor(Date.now() / 1000)
    const messageId = result.key.id
    const ext = originalName.split('.').pop()?.toLowerCase()
    const uniqueFilename = `${sessionId}_${messageId}_${timestamp}.${ext}`
    let media_url: string | null = null
    try {
      media_url = await uploadMedia(
        buffer,
        uniqueFilename,
        mimetype || 'application/octet-stream'
      )
    } catch (uploadErr) {
      console.error(`Supabase upload failed for ${uniqueFilename}:`, uploadErr)
      return res
        .status(500)
        .json({ error: 'Failed to upload media to cloud storage' })
    }
    await prisma.message.create({
      data: {
        tenantId: req.user!.tenantId,
        sessionId,
        remoteJid: jid,
        sender: 'me',
        messageText: caption || '[Media]',
        timestamp,
        isFromMe: 1,
        messageId,
        mediaUrl: media_url,
        mediaType: mimetype,
        mediaFilename: originalName,
        mediaSize: buffer.length,
      },
    })
    await prisma.contact.upsert({
      where: { sessionId_jid: { sessionId, jid } },
      create: {
        tenantId: req.user!.tenantId,
        sessionId,
        jid,
        name: jid.split('@')[0],
        lastMessage: caption || '[Media]',
        lastTimestamp: timestamp,
      },
      update: { tenantId: req.user!.tenantId, lastMessage: caption || '[Media]', lastTimestamp: timestamp },
    })
    res.json({
      messageId,
      timestamp,
      media_url,
      media_type: mimetype,
      media_filename: originalName,
      media_size: buffer.length,
      is_from_me: 1,
      message_text: caption || '[Media]',
    })
  })
)

router.patch(
  '/:id/rename',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const { name } = req.body as { name: string }
    if (!name || !name.trim())
      return res.status(400).json({ error: 'Name is required' })
    const target = await requireSessionAccess(req, res, req.params.id as string)
    if (!target) return
    await prisma.session.update({
      where: { id: req.params.id },
      data: { tenantId: req.user!.tenantId, name: name.trim() },
    })
    res.json({ success: true, name: name.trim() })
  })
)

router.get(
  '/:id/contacts',
  authMiddleware,
  requireRole('super_admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page as string) || 1)
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit as string) || 50)
    )
    const offset = (page - 1) * limit
    const target = await requireSessionAccess(req, res, req.params.id as string)
    if (!target) return
    const total = await prisma.contact.count({
      where: { tenantId: req.user!.tenantId, sessionId: req.params.id },
    })
    const contacts = await prisma.contact.findMany({
      where: { tenantId: req.user!.tenantId, sessionId: req.params.id },
      orderBy: { lastTimestamp: 'desc' },
      take: limit,
      skip: offset,
    })
    res.json({
      data: contacts,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    })
  })
)

router.get(
  '/:id/contacts/:jid',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const access = await requireContactAccess(
      req,
      res,
      req.params.id as string,
      req.params.jid as string
    )
    if (!access) return
    res.json(access.contact)
  })
)

router.patch(
  '/:sessionId/contacts/:jid/assign',
  authMiddleware,
  requireRole('super_admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string; jid: string }
    const jid = decodeURIComponent(req.params.jid as string)
    const { userId } = req.body as { userId?: string }
    const contact = await prisma.contact.findUnique({
      where: { sessionId_jid: { sessionId, jid } },
    })
    if (!contact || contact.tenantId !== req.user!.tenantId) {
      return res.status(404).json({ error: 'Contact not found' })
    }
    let assignedUser: { id: string; name: string } | null = null
    if (userId) {
      assignedUser = await prisma.user.findFirst({
        where: { id: userId, tenantId: req.user!.tenantId },
        select: { id: true, name: true },
      })
      if (!assignedUser)
        return res.status(404).json({ error: 'User not found' })
    }
    const nowTs = userId ? Math.floor(Date.now() / 1000) : null
    const previousAssignee = contact.assignedTo
    const updated = await prisma.contact.update({
      where: { sessionId_jid: { sessionId, jid } },
      data: {
        tenantId: req.user!.tenantId,
        assignedTo: userId || null,
        assignedAt: nowTs,
        ticketStatus: 'open',
      },
    })
    const io = req.app.get('io')
    if (io) {
      const assignPayload = {
        sessionId,
        jid,
        assignedTo: assignedUser
          ? { id: assignedUser.id, name: assignedUser.name }
          : null,
        fullContact: mapContact(updated),
      }
      if (assignedUser)
        emitToTenantUserAndAdmins(
          io,
          req.user!.tenantId,
          assignedUser.id,
          'contact-assigned',
          assignPayload
        )
      else emitToTenantSuperAdmins(io, req.user!.tenantId, 'contact-assigned', assignPayload)
      if (previousAssignee && previousAssignee !== userId)
        emitToTenantUserAndAdmins(
          io,
          req.user!.tenantId,
          previousAssignee,
          'contact-assigned',
          assignPayload
        )
    }
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'chat_assigned',
      targetType: 'contact',
      targetId: jid,
      targetLabel: contact.name || '',
      detail: `Assigned to: ${assignedUser ? assignedUser.name : 'Unassigned'}`,
      ipAddress: getClientIp(req),
    })
    res.json(mapContact(updated))
  })
)

router.post(
  '/:sessionId/contacts/:jid/transfer',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const { sessionId } = req.params as { sessionId: string; jid: string }
    const { userId: newUserId } = req.body as { userId: string }
    const access = await requireContactAccess(
      req,
      res,
      sessionId,
      req.params.jid as string
    )
    if (!access) return
    const { contact, jid } = access
    const assignedUser = await prisma.user.findUnique({
      where: { id: newUserId },
      select: { id: true, tenantId: true, name: true, role: true, status: true },
    })
    if (!assignedUser || assignedUser.tenantId !== req.user!.tenantId)
      return res.status(404).json({ error: 'Target agent not found' })
    if (assignedUser.role !== ROLES.AGENT)
      return res.status(400).json({
        error: 'TARGET_NOT_AGENT',
        message: 'Target user must be an agent.',
      })
    if (assignedUser.status !== 'online')
      return res.status(400).json({
        error: 'AGENT_OFFLINE',
        message: 'Target agent is currently inactive.',
      })
    let updatedContact: any = null
    const transferTs = Math.floor(Date.now() / 1000)
    const msgId = `sys_${Date.now()}`
    const systemText = `🔄 Chat transferred from ${req.user!.name} to ${assignedUser.name}`
    await prisma.$transaction(async (tx) => {
      await tx.contact.update({
        where: { sessionId_jid: { sessionId, jid } },
        data: {
          tenantId: req.user!.tenantId,
          assignedTo: newUserId,
          assignedAt: transferTs,
          unreadCount: { increment: 1 },
        },
      })

      await tx.message.create({
        data: {
          tenantId: req.user!.tenantId,
          sessionId,
          remoteJid: jid,
          sender: 'SYSTEM',
          messageText: systemText,
          timestamp: transferTs,
          isFromMe: 1,
          messageId: msgId,
        },
      })

      updatedContact = await tx.contact.findUnique({
        where: { sessionId_jid: { sessionId, jid } },
      })
    })
    const io = req.app.get('io')
    if (io && updatedContact) {
      const assignPayload = {
        sessionId,
        jid,
        assignedTo: { id: assignedUser.id, name: assignedUser.name },
        fullContact: mapContact(updatedContact),
      }
      const msgPayload = {
        sessionId,
        remoteJid: jid,
        sender: 'SYSTEM',
        messageText: systemText,
        timestamp: transferTs,
        isFromMe: true,
      }

      emitToTenantUserAndAdmins(io, req.user!.tenantId, newUserId, 'contact-assigned', assignPayload)
      emitToTenantUserAndAdmins(io, req.user!.tenantId, newUserId, 'new-message', msgPayload)

      if (contact.assignedTo && contact.assignedTo !== newUserId) {
        emitToTenantUserAndAdmins(
          io,
          req.user!.tenantId,
          contact.assignedTo,
          'contact-assigned',
          assignPayload
        )
        emitToTenantUserAndAdmins(io, req.user!.tenantId, contact.assignedTo, 'new-message', msgPayload)
      }
    }
    res.json({ success: true })
  })
)

router.get(
  '/:id/messages/:jid',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const sessionId = req.params.id as string
    const access = await requireContactAccess(
      req,
      res,
      sessionId,
      req.params.jid as string
    )
    if (!access) return
    const { contact, jid } = access
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit as string) || 200))
    const before = parseInt(req.query.before as string) || 0
    let messages
    if (before > 0) {
      messages = await prisma.message.findMany({
        where: { tenantId: req.user!.tenantId, sessionId, remoteJid: jid, timestamp: { lt: before } },
        orderBy: { timestamp: 'desc' },
        take: limit,
      })
    } else {
      messages = await prisma.message.findMany({
        where: { tenantId: req.user!.tenantId, sessionId, remoteJid: jid },
        orderBy: { timestamp: 'desc' },
        take: limit,
      })
    }
    messages = messages.reverse()
    res.json(messages.map((m) => mapMessage(m)))
    const io = req.app.get('io')
    setImmediate(async () => {
      try {
        await prisma.contact.updateMany({
          where: { tenantId: req.user!.tenantId, sessionId, jid },
          data: { tenantId: req.user!.tenantId, unreadCount: 0 },
        })

        if (io) {
          const assignedContact =
            contact ||
            (await prisma.contact.findUnique({
              where: { sessionId_jid: { sessionId, jid } },
              select: { assignedTo: true, tenantId: true },
            }))
          if (assignedContact?.tenantId === req.user!.tenantId) {
            emitToTenantAssignedAndAdmins(
              io,
              req.user!.tenantId,
              assignedContact.assignedTo,
              'unread-update',
              { sessionId, remoteJid: jid, unreadCount: 0 }
            )
          }
        }
      } catch (err) {
        console.error(
          '[Route] Async read receipt error:',
          (err as Error).message
        )
      }
    })
  })
)

router.post(
  '/:id/contacts/:jid/read',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const sessionId = req.params.id as string
    const access = await requireContactAccess(
      req,
      res,
      sessionId,
      req.params.jid as string
    )
    if (!access) return
    const { contact, jid } = access
    await prisma.contact.updateMany({
      where: { tenantId: req.user!.tenantId, sessionId, jid },
      data: { tenantId: req.user!.tenantId, unreadCount: 0 },
    })
    const io = req.app.get('io')
    if (io) {
      emitToTenantAssignedAndAdmins(io, req.user!.tenantId, contact.assignedTo, 'unread-update', {
        sessionId,
        remoteJid: jid,
        unreadCount: 0,
      })
    }
    res.json({ success: true })
  })
)

router.get(
  '/:sessionId/contacts/:jid/notes',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const access = await requireContactAccess(
      req,
      res,
      req.params.sessionId as string,
      req.params.jid as string
    )
    if (!access) return
    const notes = await prisma.internalNote.findMany({
      where: {
        tenantId: req.user!.tenantId,
        sessionId: req.params.sessionId as string,
        contactJid: access.jid,
      },
      orderBy: { createdAt: 'desc' },
    })
    res.json(notes)
  })
)

router.post(
  '/:sessionId/contacts/:jid/notes',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const access = await requireContactAccess(
      req,
      res,
      req.params.sessionId as string,
      req.params.jid as string
    )
    if (!access) return
    const { note } = req.body as { note: string }
    if (!note || note.trim().length === 0)
      return res.status(400).json({ error: 'Note cannot be empty' })
    if (note.length > 1000)
      return res
        .status(400)
        .json({ error: 'Note exceeds 1000 characters limit' })
    const noteId = crypto.randomUUID()
    const createdAt = Math.floor(Date.now() / 1000)
    const createdNote = await prisma.internalNote.create({
      data: {
        tenantId: req.user!.tenantId,
        id: noteId,
        sessionId: req.params.sessionId as string,
        contactJid: access.jid,
        note: note.trim(),
        createdById: req.user!.userId,
        createdByName: req.user!.name,
        createdAt,
      },
    })
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'note_added',
      targetType: 'contact',
      targetId: access.jid,
      detail: note.trim().substring(0, 50),
      ipAddress: getClientIp(req),
    })
    res.json(createdNote)
  })
)

router.delete(
  '/:sessionId/contacts/:jid/notes/:noteId',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const access = await requireContactAccess(
      req,
      res,
      req.params.sessionId as string,
      req.params.jid as string
    )
    if (!access) return
    const note = await prisma.internalNote.findUnique({
      where: { id: req.params.noteId as string },
    })
    if (!note || note.tenantId !== req.user!.tenantId) {
      return res.status(404).json({ error: 'Note not found' })
    }
    if (
      note.sessionId !== req.params.sessionId ||
      note.contactJid !== access.jid
    )
      return res.status(404).json({ error: 'Note not found' })
    if (
      note.createdById !== req.user!.userId &&
      req.user!.role !== 'super_admin'
    )
      return res.status(403).json({
        error: 'Forbidden. You do not have permission to delete this note.',
      })
    await prisma.internalNote.delete({
      where: { id: req.params.noteId as string },
    })
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'note_deleted',
      targetType: 'contact',
      targetId: access.jid,
      detail: note.note.substring(0, 50),
      ipAddress: getClientIp(req),
    })
    res.json({ success: true })
  })
)

router.patch(
  '/:sessionId/contacts/:jid/tag',
  authMiddleware,
  requireRole('super_admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const jid = decodeURIComponent(req.params.jid as string)
    const { tag } = req.body as { tag?: string | null }
    const validTags = [
      'billing',
      'technical',
      'complaint',
      'refund',
      'general',
      'urgent',
      null,
    ]
    if (tag !== undefined && !validTags.includes(tag))
      return res.status(400).json({ error: 'Invalid tag value' })
    const contact = await prisma.contact.findUnique({
      where: {
        sessionId_jid: { sessionId: req.params.sessionId as string, jid },
      },
      select: { assignedTo: true, tenantId: true },
    })
    if (!contact || contact.tenantId !== req.user!.tenantId) {
      return res.status(404).json({ error: 'Contact not found' })
    }
    await prisma.contact.update({
      where: {
        sessionId_jid: { sessionId: req.params.sessionId as string, jid },
      },
      data: { tenantId: req.user!.tenantId, tag },
    })
    const io = req.app.get('io')
    if (io) {
      emitToTenantAssignedAndAdmins(io, req.user!.tenantId, contact.assignedTo, 'contact-tagged', {
        sessionId: req.params.sessionId as string,
        jid,
        tag: tag,
      })
    }
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: tag ? 'contact_tagged' : 'contact_untagged',
      targetType: 'contact',
      targetId: jid,
      detail: tag || 'untagged',
      ipAddress: getClientIp(req),
    })
    res.json({ success: true })
  })
)

router.post(
  '/:sessionId/contacts/:jid/close',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const { sessionId, jid } = req.params as { sessionId: string; jid: string }
    const access = await requireContactAccess(req, res, sessionId, jid)
    if (!access) return
    const { contact, jid: decodedJid } = access
    if (contact.ticketStatus === 'closed')
      return res.status(400).json({ error: 'Ticket is already closed' })
    const closeTs = Math.floor(Date.now() / 1000)
    const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    const sysText = `🚫 Ticket ${contact.ticketNumber || ''} closed by ${req.user!.name}`
    if (contact.ticketNumber) {
      const assignedUser = contact.assignedTo
        ? await prisma.user.findFirst({
            where: { id: contact.assignedTo, tenantId: req.user!.tenantId },
            select: { name: true },
          })
        : null

      await prisma.ticketHistory.create({
        data: {
          tenantId: req.user!.tenantId,
          id: crypto.randomUUID(),
          ticketNumber: contact.ticketNumber,
          sessionId,
          jid: decodedJid,
          contactName: contact.name || '',
          assignedTo: contact.assignedTo,
          assignedName: assignedUser?.name || null,
          openedAt: contact.ticketOpenedAt || closeTs,
          closedAt: closeTs,
          closedBy: req.user!.userId,
          closedByName: req.user!.name,
        },
      })
    }
    await prisma.contact.update({
      where: { sessionId_jid: { sessionId, jid: decodedJid } },
      data: { tenantId: req.user!.tenantId, ticketStatus: 'closed' },
    })
    await prisma.message.create({
      data: {
        tenantId: req.user!.tenantId,
        sessionId,
        remoteJid: decodedJid,
        sender: 'system',
        messageText: sysText,
        timestamp: closeTs,
        isFromMe: 0,
        messageId: sysMsgId,
      },
    })
    const io = req.app.get('io')
    if (io) {
      emitToTenantAssignedAndAdmins(io, req.user!.tenantId, contact.assignedTo, 'ticket-closed', {
        sessionId,
        jid: decodedJid,
        closedBy: req.user!.userId,
        ticketNumber: contact.ticketNumber,
      })
      emitToTenantAssignedAndAdmins(io, req.user!.tenantId, contact.assignedTo, 'new-message', {
        sessionId,
        remoteJid: decodedJid,
        sender: 'system',
        messageText: sysText,
        timestamp: closeTs,
        isFromMe: false,
        messageId: sysMsgId,
        isGroup: false,
      })
    }
    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'ticket_closed',
      targetType: 'contact',
      targetId: decodedJid,
      targetLabel: contact.name,
      detail: `Ticket ${contact.ticketNumber || 'N/A'} sealed`,
      ipAddress: getClientIp(req),
    })
    if (contact.assignedTo) {
      await assignPendingContactsToAgent(contact.assignedTo, io)
    }
    res.json({
      success: true,
      message: 'Ticket closed and sealed',
      ticketNumber: contact.ticketNumber,
    })
  })
)

router.get(
  '/tickets/search',
  authMiddleware,
  requireApprovedRole(...APPROVED_ROLES),
  asyncHandler(async (req, res) => {
    const { q } = req.query as { q: string }
    if (!q || q.trim().length < 3)
      return res
        .status(400)
        .json({ error: 'Search query must be at least 3 characters' })
    const query = q.trim().toUpperCase()
    let activeFilter: any = {}
    let archiveFilter: any = {}
    if (req.user!.role === 'agent') {
      activeFilter = { assignedTo: req.user!.userId }
      archiveFilter = { closedBy: req.user!.userId }
    }
    const activeTickets = await prisma.contact.findMany({
      where: {
        tenantId: req.user!.tenantId,
        ticketNumber: { contains: query, mode: 'insensitive' },
        ...activeFilter,
      },
      include: { session: { select: { name: true } } },
      take: 20,
    })
    const archivedTickets = await prisma.ticketHistory.findMany({
      where: {
        tenantId: req.user!.tenantId,
        ticketNumber: { contains: query, mode: 'insensitive' },
        ...archiveFilter,
      },
      orderBy: { closedAt: 'desc' },
      take: 20,
    })
    res.json({
      active: activeTickets.map((c) => mapContact(c)),
      archived: archivedTickets.map((t) => mapTicketHistory(t)),
    })
  })
)

export default router
