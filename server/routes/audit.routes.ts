import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireRole } from '../middleware/roleMiddleware'
import { asyncHandler } from '../utils/asyncHandler'
import { toSafeInt } from '../utils/requestHelpers'
import { LIMITS, ROLES } from '../utils/constants'

const router = Router()

router.get('/', authMiddleware, requireRole(ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
  const page = Math.max(1, toSafeInt(req.query.page, 1))
  const limit = Math.min(
    LIMITS.AUDIT_LOGS_MAX_PAGE_SIZE,
    Math.max(1, toSafeInt(req.query.limit, LIMITS.AUDIT_LOGS_DEFAULT_PAGE_SIZE)),
  )
  const offset = (page - 1) * limit

  const whereClause: any = { tenantId: req.user!.tenantId }

  if (req.query.action && req.query.action !== 'All Actions') {
    whereClause.action = req.query.action
  }

  if (req.query.userId && req.query.userId !== 'All Users') {
    whereClause.userId = req.query.userId
  }

  if (req.query.from || req.query.to) {
    whereClause.createdAt = {}
    if (req.query.from) whereClause.createdAt.gte = toSafeInt(req.query.from)
    if (req.query.to) whereClause.createdAt.lte = toSafeInt(req.query.to)
  }

  const total = await prisma.auditLog.count({ where: whereClause })

  const logs = await prisma.auditLog.findMany({
    where: whereClause,
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
  })

  res.json({
    logs,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  })
}))

router.get('/actions', authMiddleware, requireRole(ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
  const actions = await prisma.auditLog.findMany({
    where: { tenantId: req.user!.tenantId },
    select: { action: true },
    distinct: ['action'],
    orderBy: { action: 'asc' },
  })
  res.json(actions.map(a => a.action))
}))

export default router
