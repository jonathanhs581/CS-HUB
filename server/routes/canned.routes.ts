import { Router } from 'express'
import crypto from 'node:crypto'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireApprovedRole, requireRole } from '../middleware/roleMiddleware'
import { logAudit } from '../utils/auditLogger'
import { asyncHandler } from '../utils/asyncHandler'
import { getClientIp } from '../utils/requestHelpers'
import { ROLES, LIMITS } from '../utils/constants'

const router = Router()

async function verifyTenantSession(sessionId: string | null | undefined, tenantId: string) {
  if (!sessionId) return true
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { tenantId: true },
  })
  return session?.tenantId === tenantId
}

router.get('/', authMiddleware, requireApprovedRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR, ROLES.AGENT), asyncHandler(async (req, res) => {
  const { sessionId } = req.query as { sessionId?: string }
  let whereClause: any = { tenantId: req.user!.tenantId }

  if (sessionId) {
    if (!(await verifyTenantSession(sessionId, req.user!.tenantId))) {
      return res.json([])
    }
    whereClause = {
      tenantId: req.user!.tenantId,
      OR: [{ sessionId: null }, { sessionId }],
    }
  }

  const rows = await prisma.cannedResponse.findMany({
    where: whereClause,
    orderBy: [{ category: 'asc' }, { title: 'asc' }],
  })

  res.json(rows)
}))

router.post('/', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
  const { title, shortcut, content, category = 'general', session_id = null } = req.body as any

  if (!title?.trim() || !shortcut?.trim() || !content?.trim()) {
    return res.status(400).json({ error: 'title, shortcut, and content are required' })
  }
  if (!shortcut.startsWith('/')) {
    return res.status(400).json({ error: 'Shortcut must start with /' })
  }
  if (content.length > LIMITS.CANNED_CONTENT_MAX_LENGTH) {
    return res.status(400).json({ error: `Content exceeds ${LIMITS.CANNED_CONTENT_MAX_LENGTH} character limit` })
  }
  if (title.length > LIMITS.CANNED_TITLE_MAX_LENGTH) {
    return res.status(400).json({ error: `Title exceeds ${LIMITS.CANNED_TITLE_MAX_LENGTH} character limit` })
  }

  const cleanShortcut = shortcut.trim()
  const id = crypto.randomUUID()
  const now = Math.floor(Date.now() / 1000)
  if (!(await verifyTenantSession(session_id, req.user!.tenantId))) {
    return res.status(404).json({ error: 'Session not found' })
  }

  try {
    const created = await prisma.cannedResponse.create({
      data: {
        id,
        tenantId: req.user!.tenantId,
        sessionId: session_id || null,
        title: title.trim(),
        shortcut: cleanShortcut,
        content: content.trim(),
        category,
        createdById: req.user!.userId,
        createdByName: req.user!.name,
        createdAt: now,
      },
    })

    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId, userName: req.user!.name, userRole: req.user!.role,
      action: 'knowledge_base_added', targetType: 'canned_response', targetLabel: cleanShortcut,
      ipAddress: getClientIp(req),
    })

    res.json(created)
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Shortcut already taken' })
    throw e
  }
}))

router.patch('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
  const { id } = req.params
  const target = await prisma.cannedResponse.findUnique({ where: { id } })
  if (!target || target.tenantId !== req.user!.tenantId)
    return res.status(404).json({ error: 'Canned response not found' })

  const { title, shortcut, content, category } = req.body as any

  if (title !== undefined && (!title.trim() || title.length > LIMITS.CANNED_TITLE_MAX_LENGTH)) {
    return res.status(400).json({ error: `Title is required and must be < ${LIMITS.CANNED_TITLE_MAX_LENGTH} chars` })
  }
  if (shortcut && !shortcut.startsWith('/')) return res.status(400).json({ error: 'Shortcut must start with /' })
  if (content !== undefined && (!content.trim() || content.length > LIMITS.CANNED_CONTENT_MAX_LENGTH)) {
    return res.status(400).json({ error: `Content is required and must be < ${LIMITS.CANNED_CONTENT_MAX_LENGTH} chars` })
  }

  const updateData: any = {}
  if (title !== undefined) updateData.title = title.trim()
  if (shortcut !== undefined) updateData.shortcut = shortcut.trim()
  if (content !== undefined) updateData.content = content.trim()
  if (category !== undefined) updateData.category = category

  if (Object.keys(updateData).length === 0) return res.status(400).json({ error: 'No fields to update' })
  if (updateData.sessionId && !(await verifyTenantSession(updateData.sessionId, req.user!.tenantId))) {
    return res.status(404).json({ error: 'Session not found' })
  }
  updateData.tenantId = target.tenantId || req.user!.tenantId

  try {
    const updated = await prisma.cannedResponse.update({
      where: { id },
      data: updateData,
    })
    res.json(updated)
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Shortcut already taken' })
    throw e
  }
}))

router.delete('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
  const target = await prisma.cannedResponse.findUnique({ where: { id: req.params.id } })
  if (!target || target.tenantId !== req.user!.tenantId)
    return res.status(404).json({ error: 'Canned response not found' })

  await prisma.cannedResponse.delete({ where: { id: req.params.id } })

  logAudit({
    tenantId: req.user!.tenantId,
    userId: req.user!.userId, userName: req.user!.name, userRole: req.user!.role,
    action: 'knowledge_base_deleted', targetType: 'canned_response', targetLabel: target.shortcut,
    ipAddress: getClientIp(req),
  })

  res.json({ success: true })
}))

export default router
