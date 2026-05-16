import type { Server } from 'socket.io'
import { prisma } from '../db'
import { ROLES, USER_STATUS } from './constants'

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
  return agents.map(a => a.id)
}

export function emitToUser(io: Server, userId: string, event: string, data: unknown) {
  io.to(`agent_${userId}`).emit(event, data)
}

export function emitToSuperAdmins(io: Server, event: string, data: unknown) {
  io.to('superadmin').emit(event, data)
}

export function emitToUserAndAdmins(io: Server, userId: string, event: string, data: unknown) {
  emitToUser(io, userId, event, data)
  emitToSuperAdmins(io, event, data)
}

export function emitToAssignedAndAdmins(io: Server, assignedTo: string | null | undefined, event: string, data: unknown) {
  if (assignedTo) {
    emitToUser(io, assignedTo, event, data)
  }
  emitToSuperAdmins(io, event, data)
}

export function emitGlobal(io: Server, event: string, data: unknown) {
  io.emit(event, data)
}

export async function markUserOnline(io: Server, userId: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, role: true, status: true },
    })
    if (!user) return

    if (user.status === USER_STATUS.ONLINE) return

    const changedAt = Math.floor(Date.now() / 1000)

    await prisma.user.update({
      where: { id: userId },
      data: { status: USER_STATUS.ONLINE },
    })

    prisma.agentStateLog.create({
      data: { userId, state: USER_STATUS.ONLINE, changedAt },
    }).catch(err => console.error('[SocketManager] AgentStateLog write failed:', err.message))

    emitToUserAndAdmins(io, user.id, 'user-status-update', {
      changedAt,
      userId: user.id,
      name: user.name,
      status: USER_STATUS.ONLINE,
    })
  } catch (error) {
    console.error('[SocketManager] Failed to mark user online:', (error as Error).message)
  }
}

export async function markUserOffline(io: Server, userId: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, role: true, status: true },
    })
    if (!user) return

    if (user.status === USER_STATUS.OFFLINE) return

    const changedAt = Math.floor(Date.now() / 1000)

    await prisma.user.update({
      where: { id: userId },
      data: { status: USER_STATUS.OFFLINE },
    })

    prisma.agentStateLog.create({
      data: { userId, state: USER_STATUS.OFFLINE, changedAt },
    }).catch(err => console.error('[SocketManager] AgentStateLog write failed:', err.message))

    emitToUserAndAdmins(io, user.id, 'user-status-update', {
      changedAt,
      userId: user.id,
      name: user.name,
      status: USER_STATUS.OFFLINE,
    })
  } catch (error) {
    console.error('[SocketManager] Failed to mark user offline:', (error as Error).message)
  }
}

export { onlineUsers }
