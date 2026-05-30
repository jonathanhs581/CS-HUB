import crypto from 'node:crypto'
import { verifyToken, createClerkClient } from '@clerk/backend'
import type { User } from '@prisma/client'
import { prisma } from '../db'
import { DEFAULT_TENANT } from '../utils/constants'
import 'dotenv/config'

const clerkClient = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
})

const authorizedParties = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
  .split(',')
  .map(s => s.trim())

const USER_SELECT = {
  id: true,
  clerkUserId: true,
  name: true,
  email: true,
  role: true,
  status: true,
  tenantId: true,
  platformRole: true,
} as const

const USER_SELECT_WITH_CREATED_AT = {
  ...USER_SELECT,
  createdAt: true,
} as const

const VALID_APP_ROLES = new Set(['unset', 'super_admin', 'supervisor', 'agent'])

type UserSelectResult = Pick<User, 'id' | 'clerkUserId' | 'name' | 'email' | 'role' | 'status' | 'tenantId' | 'platformRole'>
type UserSelectWithCreatedAt = Pick<User, 'id' | 'clerkUserId' | 'name' | 'email' | 'role' | 'status' | 'tenantId' | 'platformRole' | 'createdAt'>

function normalizeEmail(value: string | null | undefined): string {
  return (value || '').toLowerCase().trim()
}

function pickPrimaryEmail(clerkUser: any): string {
  const primary = clerkUser.emailAddresses?.find(
    (item: any) => item.id === clerkUser.primaryEmailAddressId,
  )
  return normalizeEmail(primary?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress)
}

async function fetchSuggestedRoleFromClerk(clerkUserId: string | null | undefined): Promise<string | null> {
  if (!clerkUserId) return null

  try {
    const clerkUser = await clerkClient.users.getUser(clerkUserId)
    const metadataRole = typeof clerkUser.publicMetadata?.role === 'string'
      ? clerkUser.publicMetadata.role
      : null
    return metadataRole && VALID_APP_ROLES.has(metadataRole) ? metadataRole : null
  } catch (err) {
    console.warn(`[Auth] Failed to read Clerk metadata for ${clerkUserId}:`, (err as Error).message)
    return null
  }
}

async function resolveIdentity(payload: any): Promise<{
  clerkUserId: string
  email: string
  name: string
  suggestedRole: string | null
}> {
  const clerkUserId = payload.sub
  let email = normalizeEmail(payload.email || payload.email_address)
  let name = (payload.name || '').trim()
  let suggestedRole: string | null = null

  if ((!email || !name) && clerkUserId) {
    try {
      const clerkUser = await clerkClient.users.getUser(clerkUserId)
      email = email || pickPrimaryEmail(clerkUser)
      const invitedName = typeof clerkUser.publicMetadata?.invitedName === 'string'
        ? clerkUser.publicMetadata.invitedName.trim()
        : ''
      const metadataRole = typeof clerkUser.publicMetadata?.role === 'string'
        ? clerkUser.publicMetadata.role
        : null
      suggestedRole = metadataRole && VALID_APP_ROLES.has(metadataRole) ? metadataRole : null
      name = name
        || invitedName
        || [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim()
        || clerkUser.username
        || email
        || 'Unknown'
    } catch (err) {
      console.warn(`[Auth] Failed to hydrate Clerk profile for ${clerkUserId}:`, (err as Error).message)
    }
  }

  return {
    clerkUserId,
    email,
    name: name || email || 'Unknown',
    suggestedRole,
  }
}

async function migrateLegacyUserId(tx: any, legacyUser: UserSelectWithCreatedAt, clerkUserId: string): Promise<UserSelectResult> {
  const newLocalUserId = crypto.randomUUID()
  const migrationMarker = `__migrating__:${newLocalUserId}`

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${legacyUser.id}))`

  const affectedContacts = await tx.contact.findMany({
    where: { assignedTo: legacyUser.id },
    select: { id: true },
  })
  const affectedContactIds = affectedContacts.map((c: any) => c.id)

  if (affectedContactIds.length > 0) {
    await tx.contact.updateMany({
      where: { id: { in: affectedContactIds } },
      data: { assignedTo: null },
    })
  }

  await tx.internalNote.updateMany({
    where: { createdById: legacyUser.id },
    data: { createdById: migrationMarker },
  })

  await tx.auditLog.updateMany({
    where: { userId: legacyUser.id },
    data: { userId: migrationMarker },
  })

  await tx.cannedResponse.updateMany({
    where: { createdById: legacyUser.id },
    data: { createdById: migrationMarker },
  })

  await tx.systemSetting.updateMany({
    where: { updatedBy: legacyUser.id },
    data: { updatedBy: migrationMarker },
  })

  await tx.ticketHistory.updateMany({
    where: { assignedTo: legacyUser.id },
    data: { assignedTo: migrationMarker },
  })

  await tx.ticketHistory.updateMany({
    where: { closedBy: legacyUser.id },
    data: { closedBy: migrationMarker },
  })

  await tx.agentStateLog.updateMany({
    where: { userId: legacyUser.id },
    data: { userId: migrationMarker },
  })

  await tx.user.delete({
    where: { id: legacyUser.id },
  })

  await tx.user.create({
    data: {
      id: newLocalUserId,
      clerkUserId,
      name: legacyUser.name,
      email: legacyUser.email,
      role: legacyUser.role,
      tenantId: legacyUser.tenantId || DEFAULT_TENANT.ID,
      platformRole: legacyUser.platformRole,
      status: legacyUser.status,
      createdAt: legacyUser.createdAt,
    },
  })

  if (affectedContactIds.length > 0) {
    await tx.contact.updateMany({
      where: { id: { in: affectedContactIds } },
      data: { assignedTo: newLocalUserId },
    })
  }

  await tx.internalNote.updateMany({
    where: { createdById: migrationMarker },
    data: { createdById: newLocalUserId },
  })

  await tx.auditLog.updateMany({
    where: { userId: migrationMarker },
    data: { userId: newLocalUserId },
  })

  await tx.cannedResponse.updateMany({
    where: { createdById: migrationMarker },
    data: { createdById: newLocalUserId },
  })

  await tx.systemSetting.updateMany({
    where: { updatedBy: migrationMarker },
    data: { updatedBy: newLocalUserId },
  })

  await tx.ticketHistory.updateMany({
    where: { assignedTo: migrationMarker },
    data: { assignedTo: newLocalUserId },
  })

  await tx.ticketHistory.updateMany({
    where: { closedBy: migrationMarker },
    data: { closedBy: newLocalUserId },
  })

  await tx.agentStateLog.updateMany({
    where: { userId: migrationMarker },
    data: { userId: newLocalUserId },
  })

  return tx.user.findUnique({
    where: { id: newLocalUserId },
    select: USER_SELECT,
  })
}

export async function findOrCreateUser(payload: any): Promise<UserSelectResult> {
  const clerkUserId = payload.sub
  if (!clerkUserId) {
    throw new Error('Missing Clerk subject')
  }

  let user: UserSelectResult | null = await prisma.user.findUnique({
    where: { clerkUserId },
    select: USER_SELECT,
  })

  if (user && !user.tenantId) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { tenantId: DEFAULT_TENANT.ID },
      select: USER_SELECT,
    })
  }

  if (user) return user

  const { email, name, suggestedRole } = await resolveIdentity(payload)
  let roleHint = suggestedRole

  if (!user) {
    roleHint = roleHint || await fetchSuggestedRoleFromClerk(clerkUserId)
    const existingByEmail = email
      ? await prisma.user.findUnique({
        where: { email },
        select: USER_SELECT_WITH_CREATED_AT,
      })
      : null

    if (existingByEmail) {
      if (existingByEmail.id === clerkUserId) {
        user = await prisma.$transaction((tx) => migrateLegacyUserId(tx, existingByEmail, clerkUserId))
        console.log(`[Auth] ✅ Migrated legacy user id for ${email}: ${existingByEmail.id} -> ${user!.id}`)
      } else {
        user = await prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            clerkUserId,
            email,
            name: existingByEmail.name || name,
            role: existingByEmail.role === 'unset' && roleHint ? roleHint : existingByEmail.role,
            tenantId: existingByEmail.tenantId || DEFAULT_TENANT.ID,
            status: existingByEmail.status === 'invited' ? 'offline' : existingByEmail.status,
          },
          select: USER_SELECT,
        })
      }
    }
  }

  if (!user) {
    const legacyById = await prisma.user.findUnique({
      where: { id: clerkUserId },
      select: USER_SELECT_WITH_CREATED_AT,
    })

    if (legacyById && !legacyById.clerkUserId) {
      user = await prisma.$transaction((tx) => migrateLegacyUserId(tx, legacyById, clerkUserId))
      console.log(`[Auth] ✅ Backfilled local user id for legacy Clerk-linked user ${clerkUserId}`)
    }
  }

  if (!user) {
    if (!email) {
      throw new Error(`Unable to resolve email for Clerk user ${clerkUserId}`)
    }

    const bootstrapEmail = normalizeEmail(process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL)
    roleHint = roleHint || await fetchSuggestedRoleFromClerk(clerkUserId)
    const role = (bootstrapEmail && email === bootstrapEmail) ? 'super_admin' : (roleHint || 'unset')

    user = await prisma.user.create({
      data: {
        id: crypto.randomUUID(),
        clerkUserId,
        email,
        name,
        role,
        tenantId: DEFAULT_TENANT.ID,
        status: 'offline',
        createdAt: Math.floor(Date.now() / 1000),
      },
      select: USER_SELECT,
    })

    console.log(`[Auth] ✅ First-touch: created local user ${user!.id} for Clerk user ${clerkUserId} (${user!.email}) role=${user!.role}`)
  }

  const bootstrapEmail = normalizeEmail(process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL)
  if (bootstrapEmail && user!.email === bootstrapEmail && user!.role !== 'super_admin') {
    user = await prisma.user.update({
      where: { id: user!.id },
      data: { role: 'super_admin', tenantId: user!.tenantId || DEFAULT_TENANT.ID },
      select: USER_SELECT,
    })
  }

  if (!user!.tenantId) {
    user = await prisma.user.update({
      where: { id: user!.id },
      data: { tenantId: DEFAULT_TENANT.ID },
      select: USER_SELECT,
    })
  }

  return user!
}

async function authMiddleware(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) {
  const authHeader = req.headers['authorization']

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const token = authHeader.slice(7)

  try {
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
      authorizedParties,
    })

    if (!payload.sub) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const user = await findOrCreateUser(payload)
    req.user = {
      ...user,
      userId: user.id,
      clerkUserId: user.clerkUserId,
      name: user.name || 'Unknown',
      tenantId: user.tenantId || DEFAULT_TENANT.ID,
      platformRole: user.platformRole,
    }
    next()
  } catch (err) {
    console.error(`[AuthMiddleware] ❌ Auth failed for ${req.method} ${req.originalUrl}:`, (err as Error).message || err)
    if ((err as any).reason) console.error(`[AuthMiddleware]    Reason:`, (err as any).reason)
    if ((err as any).code) console.error(`[AuthMiddleware]    Code:`, (err as any).code)
    return res.status(401).json({ error: 'Unauthorized' })
  }
}

export { authMiddleware as default, USER_SELECT }
