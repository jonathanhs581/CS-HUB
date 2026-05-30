import type { Server } from 'socket.io'
import { prisma } from '../db'
import { mapContact } from './fieldMapper'
import {
  getOnlineAgentIds,
  emitToTenantUserAndAdmins,
  emitToTenantSuperAdmins,
} from './socketRoomManager'
import { DEFAULT_TENANT } from './constants'

interface AvailableAgent {
  id: string
  tenantId: string | null
  name: string
  status: string
  ticket_count: number
}

async function getAvailableAgent(tenantId: string = DEFAULT_TENANT.ID): Promise<AvailableAgent | null> {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
  const maxSetting = await prisma.systemSetting.findFirst({
    where: { tenantId: effectiveTenantId, key: 'max_tickets_per_agent' },
  })
  const maxTickets = parseInt(maxSetting?.value || '20')

  const onlineAgentIds = await getOnlineAgentIds()

  if (onlineAgentIds.length === 0) {
    console.log('[AutoAssign] ⚠️  No online agents (in-memory check)')
    return null
  }

  const agents = await prisma.user.findMany({
    where: {
      role: 'agent',
      status: 'online',
      tenantId: effectiveTenantId,
      id: { in: onlineAgentIds },
    },
    select: {
      id: true,
      tenantId: true,
      name: true,
      status: true,
      _count: {
        select: {
          contacts: { where: { tenantId: effectiveTenantId, ticketStatus: 'open' } },
        },
      },
    },
  })

  const agentsWithCount: AvailableAgent[] = agents.map(a => ({
    id: a.id,
    tenantId: a.tenantId,
    name: a.name,
    status: a.status,
    ticket_count: a._count.contacts,
  }))

  const eligibleAgents = agentsWithCount.filter(a => a.ticket_count < maxTickets)

  if (eligibleAgents.length > 0) {
    eligibleAgents.sort((a, b) => a.ticket_count - b.ticket_count)
    return eligibleAgents[0]
  }

  console.log(`[AutoAssign] ⚠️  All online agents at max capacity (${maxTickets} tickets). Contact stays UNASSIGNED.`)
  return null
}

export async function autoAssignContact(sessionId: string, jid: string, io: Server, tenantId: string = DEFAULT_TENANT.ID) {
  const effectiveTenantId = tenantId || DEFAULT_TENANT.ID
  try {
    const setting = await prisma.systemSetting.findFirst({
      where: { tenantId: effectiveTenantId, key: 'auto_assign_enabled' },
    })
    if (!setting || setting.value !== 'true') {
      console.log(`[AutoAssign] ℹ️  Skipped: auto_assign_enabled != 'true'`)
      return
    }

    const contact = await prisma.contact.findUnique({
      where: { sessionId_jid: { sessionId, jid } },
    })

    if (!contact) {
      console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} not in DB yet`)
      return
    }
    if (contact.assignedTo) {
      console.log(`[AutoAssign] ℹ️  Skipped: contact ${jid} already assigned to ${contact.assignedTo}`)
      return
    }

    const agent = await getAvailableAgent(effectiveTenantId)
    if (!agent) {
      if (io) {
        emitToTenantSuperAdmins(io, effectiveTenantId, 'unassigned-ticket', { sessionId, jid })
      }
      return
    }

    const assignTs = Math.floor(Date.now() / 1000)
    const updateResult = await prisma.contact.updateMany({
      where: {
        sessionId,
        jid,
        tenantId: effectiveTenantId,
        assignedTo: null,
      },
      data: {
        tenantId: effectiveTenantId,
        assignedTo: agent.id,
        assignedAt: assignTs,
      },
    })

    if (updateResult.count === 0) {
      console.log(`[AutoAssign] ℹ️  Race condition prevented: ${jid} was assigned to someone else while processing.`)
      return
    }

    const fullContact = await prisma.contact.findUnique({
      where: { sessionId_jid: { sessionId, jid } },
    })

    emitToTenantUserAndAdmins(io, effectiveTenantId, agent.id, 'contact-assigned', {
      sessionId,
      jid,
      assignedTo: { id: agent.id, name: agent.name },
      fullContact: mapContact(fullContact),
    })

    console.log(`[AutoAssign] ✅ Contact ${jid} → agent "${agent.name}" (now ${agent.ticket_count + 1} tickets)`)
  } catch (err) {
    console.error('[AutoAssign] Error:', (err as Error).message)
  }
}

export async function assignPendingContactsToAgent(agentId: string, io: Server) {
  try {
    const agent = await prisma.user.findUnique({ where: { id: agentId } })
    const agentTenantId = agent?.tenantId || DEFAULT_TENANT.ID
    const setting = await prisma.systemSetting.findFirst({
      where: { tenantId: agentTenantId, key: 'auto_assign_enabled' },
    })
    if (setting?.value !== 'true') {
      console.log(`[AutoAssign:Online] ℹ️  Skipped: auto_assign_enabled is not 'true'`)
      return
    }

    const maxSetting = await prisma.systemSetting.findFirst({
      where: { tenantId: agentTenantId, key: 'max_tickets_per_agent' },
    })
    const maxTickets = parseInt(maxSetting?.value || '20')

    const currentCount = await prisma.contact.count({
      where: {
        tenantId: agentTenantId,
        assignedTo: agentId,
        ticketStatus: 'open',
      },
    })

    const available = maxTickets - currentCount
    if (available <= 0) {
      console.log(`[AutoAssign:Online] ℹ️  Skipped: agent ${agentId} already has ${currentCount} tickets (max ${maxTickets})`)
      return
    }

    const unassigned = await prisma.contact.findMany({
      where: {
        tenantId: agentTenantId,
        assignedTo: null,
        ticketStatus: 'open',
      },
      orderBy: {
        lastTimestamp: 'asc',
      },
      take: available,
      select: { sessionId: true, jid: true },
    })

    if (unassigned.length === 0) {
      console.log(`[AutoAssign:Online] ℹ️  Agent ${agentId} is online, but NO unassigned contacts to distribute.`)
      return
    }

    if (agent?.status !== 'online') {
      console.log(`[AutoAssign:Online] ℹ️  Agent ${agentId} connected, but status is '${agent?.status}', skipping assignment.`)
      return
    }
    const agentName = agent.name || 'Agent'

    const batchTs = Math.floor(Date.now() / 1000)
    for (const c of unassigned) {
      const result = await prisma.contact.updateMany({
        where: {
          sessionId: c.sessionId,
          jid: c.jid,
          tenantId: agentTenantId,
          assignedTo: null,
        },
        data: {
          tenantId: agentTenantId,
          assignedTo: agentId,
          assignedAt: batchTs,
        },
      })

      if (result.count === 0) {
        console.log(`[AutoAssign:Online] ℹ️  Skipped ${c.jid} — already assigned by another process`)
        continue
      }

      const fullContact = await prisma.contact.findUnique({
        where: { sessionId_jid: { sessionId: c.sessionId, jid: c.jid } },
      })

      emitToTenantUserAndAdmins(io, agentTenantId, agentId, 'contact-assigned', {
        sessionId: c.sessionId,
        jid: c.jid,
        assignedTo: { id: agentId, name: agentName },
        fullContact: mapContact(fullContact),
      })
    }

    console.log(`[AutoAssign] ✅ Assigned ${unassigned.length} pending contacts to agent ${agentName}`)
  } catch (err) {
    console.error('[AutoAssign] assignPendingContactsToAgent error:', (err as Error).message)
  }
}

export { getAvailableAgent }
