import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireApprovedRole } from '../middleware/roleMiddleware'
import { ROLES } from '../utils/constants'
import { downloadMedia } from '../utils/supabaseStorage'
import { asyncHandler } from '../utils/asyncHandler'

const router = Router()
const MAX_MEDIA_STORAGE_KEY_LENGTH = 255

function isSafeMediaStorageKey(fileName: string) {
  if (!fileName || fileName.length > MAX_MEDIA_STORAGE_KEY_LENGTH) return false
  if (fileName.includes('\0') || fileName.includes('\\') || fileName.startsWith('/')) return false

  const segments = fileName.split('/')
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
}

router.get('/:fileName', authMiddleware, requireApprovedRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR, ROLES.AGENT), asyncHandler(async (req, res) => {
  const fileName = decodeURIComponent(req.params.fileName as string)
  if (!isSafeMediaStorageKey(fileName)) {
    return res.status(400).json({ error: 'Invalid filename' })
  }
  const mediaUrl = `/media/${encodeURIComponent(fileName)}`

  const message = await prisma.message.findFirst({
    where: { tenantId: req.user!.tenantId, mediaUrl },
    select: {
      mediaFilename: true,
      mediaType: true,
      remoteJid: true,
      sessionId: true,
      tenantId: true,
    },
  })

  if (!message) return res.status(404).json({ error: 'Media not found' })

  if (req.user!.role === ROLES.AGENT) {
    const contact = await prisma.contact.findUnique({
      where: {
        sessionId_jid: {
          sessionId: message.sessionId,
          jid: message.remoteJid,
        },
      },
      select: { assignedTo: true, tenantId: true },
    })

    if (
      !contact ||
      contact.tenantId !== req.user!.tenantId ||
      contact.assignedTo !== req.user!.userId
    ) {
      return res.status(403).json({ error: 'Forbidden' })
    }
  }

  const buffer = await downloadMedia(fileName)
  res.setHeader('Cache-Control', 'private, max-age=300')
  res.setHeader('Content-Type', message.mediaType || 'application/octet-stream')
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(message.mediaFilename || fileName)}"`)
  res.send(buffer)
}))

export default router
