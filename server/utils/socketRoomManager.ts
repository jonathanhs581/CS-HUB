import type { Server } from 'socket.io'
import { prisma } from '../db'
import { DEFAULT_TENANT, ROLES, USER_STATUS } from './constants'

const onlineUsers = new Map<string, Set<string>>()

export function addSocket(userId: string, socketId: string) {
  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set())
  }
  onlineUsers.get(userId)!.add(socketId)
}

export function removeSocket(userId: string, socketId: string): boolean {
  const sockets = onlineUsers.get(userId)
  if (!sockets) return true
  sockets.delete(socketId)
  if (sockets.size === 0) {
    onlineUsers.delete(userId)
    return true
  }
  return false
}

export function isUserOnline(userId: string): boolean {
  const sockets = onlineUsers.get(userId)
  return sockets ? sockets.size > 0 : false
}

export function getOnlineUserIds(): string[] {
  return Array.from(onlineUsers.keys())
}

export async function getOnlineAgentIds(): Promise<string[]> {
  const onlineIds = getOnlineUserIds()
  if (onlineIds.length === 0) return []

  const agents = await prisma.user.findMany({
    where: {
      id: { in: onlineIds },
      role: ROLES.AGENT,
    },
    select: { id: true },
  })
  return agents.map((a) => a.id)
}

export function emitToUser(
  io: Server,
  userId: string,
  event: string,
  data: unknown
) {
  io.to(`agent_${userId}`).emit(event, data)
}

function tenantRoom(tenantId: string) {
  return `tenant_${tenantId}`
}

function tenantSuperAdminRoom(tenantId: string) {
  return `tenant_superadmin_${tenantId}`
}

export function joinTenantRooms(socket: any, tenantId: string, userId: string, role: string) {
  socket.join(tenantRoom(tenantId))
  socket.join(`user_${userId}`)

  if (role === ROLES.SUPER_ADMIN) {
    socket.join(tenantSuperAdminRoom(tenantId))
  } else if (role === ROLES.AGENT) {
    socket.join(`agent_${userId}`)
  }
}

export function emitToUserRoom(
  io: Server,
  userId: string,
  event: string,
  data: unknown
) {
  io.to(`user_${userId}`).emit(event, data)
}

export function emitToTenant(io: Server, tenantId: string, event: string, data: unknown) {
  io.to(tenantRoom(tenantId)).emit(event, data)
}

export function emitToTenantSuperAdmins(io: Server, tenantId: string, event: string, data: unknown) {
  io.to(tenantSuperAdminRoom(tenantId)).emit(event, data)
}

export function emitToTenantUserAndAdmins(
  io: Server,
  tenantId: string,
  userId: string,
  event: string,
  data: unknown
) {
  emitToUser(io, userId, event, data)
  emitToTenantSuperAdmins(io, tenantId, event, data)
}

export function emitToTenantAssignedAndAdmins(
  io: Server,
  tenantId: string,
  assignedTo: string | null | undefined,
  event: string,
  data: unknown
) {
  if (assignedTo) {
    emitToUser(io, assignedTo, event, data)
  }
  emitToTenantSuperAdmins(io, tenantId, event, data)
}

export function syncUserRoleRooms(io: Server, userId: string, role: string) {
  const sockets = io.sockets.adapter.rooms.get(`user_${userId}`)
  if (!sockets) return

  for (const socketId of sockets) {
    const socket = io.sockets.sockets.get(socketId)
    if (!socket) continue

    const socketUser = (socket as any).user
    const tenantId = socketUser?.tenantId
    if (tenantId) {
      socket.leave(tenantSuperAdminRoom(tenantId))
    }
    socket.leave('superadmin')
    socket.leave(`agent_${userId}`)

    if (role === ROLES.SUPER_ADMIN && tenantId) {
      socket.join(tenantSuperAdminRoom(tenantId))
    } else if (role === ROLES.AGENT) {
      socket.join(`agent_${userId}`)
    }

    if (socketUser) {
      socketUser.role = role
    }
  }
}

export async function markUserOnline(io: Server, userId: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantId: true, name: true, role: true, status: true },
    })
    if (!user) return

    if (user.status === USER_STATUS.ONLINE) return

    const changedAt = Math.floor(Date.now() / 1000)

    await prisma.user.update({
      where: { id: userId },
      data: { tenantId: user.tenantId || DEFAULT_TENANT.ID, status: USER_STATUS.ONLINE },
    })

    prisma.agentStateLog
      .create({
        data: { tenantId: user.tenantId || DEFAULT_TENANT.ID, userId, state: USER_STATUS.ONLINE, changedAt },
      })
      .catch((err) =>
        console.error(
          '[SocketManager] AgentStateLog write failed:',
          err.message
        )
      )

    emitToTenantUserAndAdmins(io, user.tenantId || DEFAULT_TENANT.ID, user.id, 'user-status-update', {
      changedAt,
      userId: user.id,
      name: user.name,
      status: USER_STATUS.ONLINE,
    })
  } catch (error) {
    console.error(
      '[SocketManager] Failed to mark user online:',
      (error as Error).message
    )
  }
}

export async function markUserOffline(io: Server, userId: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantId: true, name: true, role: true, status: true },
    })
    if (!user) return

    if (user.status === USER_STATUS.OFFLINE) return

    const changedAt = Math.floor(Date.now() / 1000)

    await prisma.user.update({
      where: { id: userId },
      data: { tenantId: user.tenantId || DEFAULT_TENANT.ID, status: USER_STATUS.OFFLINE },
    })

    prisma.agentStateLog
      .create({
        data: { tenantId: user.tenantId || DEFAULT_TENANT.ID, userId, state: USER_STATUS.OFFLINE, changedAt },
      })
      .catch((err) =>
        console.error(
          '[SocketManager] AgentStateLog write failed:',
          err.message
        )
      )

    emitToTenantUserAndAdmins(io, user.tenantId || DEFAULT_TENANT.ID, user.id, 'user-status-update', {
      changedAt,
      userId: user.id,
      name: user.name,
      status: USER_STATUS.OFFLINE,
    })
  } catch (error) {
    console.error(
      '[SocketManager] Failed to mark user offline:',
      (error as Error).message
    )
  }
}

export { onlineUsers }
