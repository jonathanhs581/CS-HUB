import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireApprovedRole } from '../middleware/roleMiddleware'
import { logAudit } from '../utils/auditLogger'
import { assignPendingContactsToAgent } from '../utils/autoAssign'
import { asyncHandler } from '../utils/asyncHandler'
import { getClientIp } from '../utils/requestHelpers'
import { ROLES, USER_STATUS } from '../utils/constants'
import { emitToTenantUserAndAdmins } from '../utils/socketRoomManager'
import { USER_SELECT } from '../middleware/authMiddleware'

const router = Router()

router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const [user, latestStateLog] = await Promise.all([
    prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: USER_SELECT,
    }),
    prisma.agentStateLog.findFirst({
      where: { userId: req.user!.userId },
      orderBy: { changedAt: 'desc' },
      select: { changedAt: true },
    }),
  ])

  if (!user) {
    return res.status(404).json({ error: 'User not found' })
  }

  return res.json({
    ...user,
    statusChangedAt: latestStateLog?.changedAt || null,
  })
}))

router.patch('/status', authMiddleware, requireApprovedRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR, ROLES.AGENT), asyncHandler(async (req, res) => {
  const { status } = req.body as { status: string }
  const allowed = Object.values(USER_STATUS)

  if (!status || !allowed.includes(status as UserStatus)) {
    return res.status(400).json({ error: 'Invalid status' })
  }

  const target = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { status: true },
  })
  const oldStatus = target ? target.status : USER_STATUS.OFFLINE

  const changedAt = Math.floor(Date.now() / 1000)

  await prisma.user.update({
    where: { id: req.user!.userId },
    data: { tenantId: req.user!.tenantId, status },
  })

  logAudit({
    tenantId: req.user!.tenantId,
    userId: req.user!.userId, userName: req.user!.name, userRole: req.user!.role,
    action: 'user_status', detail: `${oldStatus} → ${status}`, ipAddress: getClientIp(req),
  }).catch(() => {})

  prisma.agentStateLog.create({
    data: { tenantId: req.user!.tenantId, userId: req.user!.userId, state: status, changedAt },
  }).catch(() => {})

  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { id: true, clerkUserId: true, name: true, email: true, role: true, status: true },
  })

  const io = req.app.get('io')

  if (io && user) {
    emitToTenantUserAndAdmins(io, req.user!.tenantId, user.id, 'user-status-update', {
      changedAt,
      name: user.name,
      status: user.status,
      userId: user.id,
    })
  }

  if (status === USER_STATUS.ONLINE && user?.role === ROLES.AGENT) {
    setImmediate(() => assignPendingContactsToAgent(req.user!.userId, io))
  }

  res.json({
    ...user,
    statusChangedAt: changedAt,
  })
}))

export default router

type UserStatus = (typeof USER_STATUS)[keyof typeof USER_STATUS]
