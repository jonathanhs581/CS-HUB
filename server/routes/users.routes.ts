import { Router } from 'express'
import { createClerkClient } from '@clerk/backend'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireRole } from '../middleware/roleMiddleware'
import { logAudit } from '../utils/auditLogger'
import { asyncHandler } from '../utils/asyncHandler'
import { getClientIp } from '../utils/requestHelpers'
import { emitToUserRoom, syncUserRoleRooms } from '../utils/socketRoomManager'
import { getAppEnvironment } from '../config/env'
import 'dotenv/config'

const router = Router()

function buildInviteRedirectUrl(): string {
  const explicit = process.env.CLERK_INVITE_REDIRECT_URL?.trim()
  if (explicit) return explicit

  const fromCors = process.env.CORS_ORIGIN?.split(',')[0]?.trim()
  if (fromCors) return fromCors + '/sign-up'

  const env = getAppEnvironment()
  if (env === 'development' || env === 'test')
    return 'http://localhost:5173/sign-up'

  throw new Error(
    `[InviteUser] CLERK_INVITE_REDIRECT_URL or CORS_ORIGIN must be set before inviting users in ${env}`
  )
}

const clerkClient = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
})

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

router.get(
  '/',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const users = await prisma.user.findMany({
      where: { tenantId: req.user!.tenantId },
      select: {
        id: true,
        clerkUserId: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    })
    res.json(users)
  })
)

router.get(
  '/agents',
  authMiddleware,
  requireRole('super_admin', 'supervisor', 'agent'),
  asyncHandler(async (req, res) => {
    const agents = await prisma.user.findMany({
      where: {
        tenantId: req.user!.tenantId,
        role: 'agent',
        status: { not: 'invited' },
      },
      select: { id: true, name: true, status: true },
      orderBy: { name: 'asc' },
    })
    res.json(agents)
  })
)

router.post(
  '/',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const { name, email, role } = req.body as {
      name: string
      email: string
      role: string
    }
    if (!name || !email || !role) {
      return res
        .status(400)
        .json({ error: 'name, email, and role are required' })
    }
    const validRoles = ['supervisor', 'agent']
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' })
    }

    const cleanEmail = email.toLowerCase().trim()
    const trimmedName = name.trim()
    if (trimmedName.length > 200)
      return res.status(400).json({ error: 'Name must be 200 characters or less' })
    if (!EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ error: 'Invalid email format' })
    }

    const existingUser = await prisma.user.findFirst({
      where: { email: cleanEmail, tenantId: req.user!.tenantId },
    })
    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered' })
    }

    try {
      const invitation = await clerkClient.invitations.createInvitation({
        emailAddress: cleanEmail,
        publicMetadata: { role, invitedName: trimmedName },
        redirectUrl: buildInviteRedirectUrl(),
        ignoreExisting: false,
      })

      const invitedUser = await prisma.user.create({
        data: {
          tenantId: req.user!.tenantId,
          name: trimmedName,
          email: cleanEmail,
          role,
          status: 'invited',
          createdAt: Math.floor(Date.now() / 1000),
        },
        select: {
          id: true,
          clerkUserId: true,
          name: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
        },
      })

      logAudit({
        tenantId: req.user!.tenantId,
        userId: req.user!.userId,
        userName: req.user!.name,
        userRole: req.user!.role,
        action: 'user_invited',
        targetType: 'user',
        targetId: invitedUser.id,
        targetLabel: trimmedName,
        detail: `role=${role}`,
        ipAddress: getClientIp(req),
      })

      res.json({
        user: invitedUser,
        success: true,
        invitationId: invitation.id,
      })
    } catch (clerkErr: any) {
      const msg =
        clerkErr?.errors?.[0]?.longMessage ||
        clerkErr?.errors?.[0]?.message ||
        clerkErr.message ||
        'Failed to send invitation'
      console.error('[InviteUser] Clerk error:', msg)
      return res.status(422).json({ error: msg })
    }
  })
)

router.patch(
  '/:id',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string }
    const { name, email, role } = req.body as {
      name?: string
      email?: string
      role?: string
    }

    const target = await prisma.user.findUnique({ where: { id } })
    if (!target || target.tenantId !== req.user!.tenantId)
      return res.status(404).json({ error: 'User not found' })

    if (role && id === req.user!.userId) {
      return res.status(400).json({ error: 'Cannot change your own role' })
    }

    const validRoles = ['super_admin', 'supervisor', 'agent']
    if (role && !validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' })
    }

    const data: any = {}
    if (name) data.name = name.trim()
    if (email) data.email = email.toLowerCase().trim()
    if (role) data.role = role

    if (Object.keys(data).length === 0)
      return res.status(400).json({ error: 'No fields to update' })
    data.tenantId = target.tenantId || req.user!.tenantId

    try {
      const user = await prisma.user.update({
        where: { id },
        data,
        select: {
          id: true,
          clerkUserId: true,
          name: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
        },
      })

      const changedKeys: string[] = []
      if (name) changedKeys.push('name')
      if (email) changedKeys.push('email')
      if (role) changedKeys.push('role')

      logAudit({
        tenantId: req.user!.tenantId,
        userId: req.user!.userId,
        userName: req.user!.name,
        userRole: req.user!.role,
        action: 'user_updated',
        targetType: 'user',
        targetId: id,
        targetLabel: target.name,
        detail: changedKeys.join(', '),
        ipAddress: getClientIp(req),
      })

      if (role && role !== target.role) {
        try {
          const io: any = req.app.get('io')
          syncUserRoleRooms(io, id, role)
          emitToUserRoom(io, id, 'role-changed', {
            userId: id,
            oldRole: target.role,
            newRole: role,
          })
        } catch {}
      }

      res.json(user)
    } catch (e: any) {
      if (e.code === 'P2002') {
        return res.status(409).json({ error: 'Email already taken' })
      }
      throw e
    }
  })
)

router.delete(
  '/:id',
  authMiddleware,
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string }
    if (id === req.user!.userId) {
      return res.status(400).json({ error: 'Cannot delete your own account' })
    }
    const target = await prisma.user.findUnique({ where: { id } })
    if (!target || target.tenantId !== req.user!.tenantId)
      return res.status(404).json({ error: 'User not found' })

    if (target.role === 'super_admin') {
      const superAdminCount = await prisma.user.count({
        where: { tenantId: req.user!.tenantId, role: 'super_admin' },
      })
      if (superAdminCount <= 1) {
        return res
          .status(400)
          .json({ error: 'Cannot delete the last super admin' })
      }
    }

    try {
      const clerkTargetId = target.clerkUserId || target.id
      if (clerkTargetId) {
        await clerkClient.users.deleteUser(clerkTargetId)
      }
    } catch (err: any) {
      if (err.status !== 404) {
        console.error(
          `[DeleteUser] Failed to delete user from Clerk:`,
          err.message
        )
      }
    }

    await prisma.user.delete({ where: { id } })

    logAudit({
      tenantId: req.user!.tenantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'user_deleted',
      targetType: 'user',
      targetId: id,
      targetLabel: target.name,
      ipAddress: getClientIp(req),
    })
    res.json({ success: true })
  })
)

export default router
