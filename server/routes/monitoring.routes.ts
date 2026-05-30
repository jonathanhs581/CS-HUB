import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireRole } from '../middleware/roleMiddleware'
import { emitToTenant } from '../utils/socketRoomManager'
import { asyncHandler } from '../utils/asyncHandler'

const router = Router()

router.use(authMiddleware)
router.use(requireRole('super_admin', 'supervisor'))

function getRecentClause(daysStr?: string) {
  const days = typeof daysStr !== 'undefined' && daysStr !== '' ? parseInt(daysStr) : 30
  if (days <= 0) return undefined

  const cutoffSec = Math.floor(Date.now() / 1000) - (days * 24 * 3600)
  return { lastTimestamp: { gt: cutoffSec } }
}

router.get('/overview', asyncHandler(async (req, res) => {
  const rc = getRecentClause(req.query.days as string) || {}

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const tsToday = Math.floor(startOfToday.getTime() / 1000)

  const [
    agents,
    total_chats_today,
    closed_tickets_today,
    unreadAgg,
    unassigned_chats,
    urgent_chats,
    sessions,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId: req.user!.tenantId, role: 'agent' },
      select: { id: true, status: true },
    }),
    prisma.message.count({
      where: { tenantId: req.user!.tenantId, timestamp: { gte: tsToday } },
    }),
    prisma.auditLog.count({
      where: { tenantId: req.user!.tenantId, action: 'ticket_closed', createdAt: { gte: tsToday } },
    }),
    prisma.contact.aggregate({
      where: { tenantId: req.user!.tenantId, unreadCount: { gt: 0 }, ...rc },
      _sum: { unreadCount: true },
    }),
    prisma.contact.count({
      where: { tenantId: req.user!.tenantId, assignedTo: null, ticketStatus: 'open', ...rc },
    }),
    prisma.contact.count({
      where: { tenantId: req.user!.tenantId, tag: 'urgent', ticketStatus: 'open', ...rc },
    }),
    prisma.session.findMany({
      where: { tenantId: req.user!.tenantId },
      select: {
        id: true, name: true, status: true,
        _count: { select: { contacts: true } },
      },
    }),
  ])

  const total_agents = agents.length
  const online_agents = agents.filter(a => a.status === 'online').length
  const busy_agents = agents.filter(a => ['away', 'lunch', 'dinner'].includes(a.status)).length
  const offline_agents = agents.filter(a => a.status === 'offline').length
  const total_unread = unreadAgg._sum.unreadCount || 0

  const sessionUnreads = await prisma.contact.groupBy({
    by: ['sessionId'],
    where: { tenantId: req.user!.tenantId, unreadCount: { gt: 0 } },
    _sum: { unreadCount: true },
  })
  const unreadMap = Object.fromEntries(sessionUnreads.map(s => [s.sessionId, s._sum.unreadCount || 0]))

  const formattedSessions = sessions.map(s => ({
    id: s.id,
    name: s.name,
    status: s.status,
    contact_count: s._count.contacts,
    unread_count: unreadMap[s.id] || 0,
  }))

  res.json({
    total_agents, online_agents, busy_agents, offline_agents,
    total_chats_today, closed_tickets_today, total_unread, unassigned_chats, urgent_chats,
    sessions: formattedSessions,
  })
}))

router.get('/agents', asyncHandler(async (req, res) => {
  const agents = await prisma.user.findMany({
    where: { tenantId: req.user!.tenantId, role: 'agent' },
    select: { id: true, name: true, status: true },
  })

  const agentIds = agents.map(a => a.id)

  const [maxSetting, ticketCounts, closedCounts, lastActivities, latestStateLogs, topTickets] = await Promise.all([
    prisma.systemSetting.findFirst({
      where: { tenantId: req.user!.tenantId, key: 'max_tickets_per_agent' },
    }),
    prisma.contact.groupBy({
      by: ['assignedTo'],
      where: { tenantId: req.user!.tenantId, assignedTo: { in: agentIds }, ticketStatus: 'open' },
      _count: { _all: true },
      _sum: { unreadCount: true },
    }),
    prisma.auditLog.groupBy({
      by: ['userId'],
      where: { tenantId: req.user!.tenantId, action: 'ticket_closed', userId: { in: agentIds } },
      _count: { _all: true },
    }),
    prisma.auditLog.groupBy({
      by: ['userId'],
      where: { tenantId: req.user!.tenantId, action: 'message_sent', userId: { in: agentIds } },
      _max: { createdAt: true },
    }),
    prisma.agentStateLog.findMany({
      where: { tenantId: req.user!.tenantId, userId: { in: agentIds } },
      orderBy: { changedAt: 'desc' },
      select: { userId: true, changedAt: true },
    }),
    prisma.contact.findMany({
      where: { tenantId: req.user!.tenantId, assignedTo: { in: agentIds }, ticketStatus: 'open' },
      include: { session: { select: { name: true } } },
      orderBy: [{ assignedTo: 'asc' }, { lastTimestamp: 'desc' }],
    }),
  ])

  const ticketMap = Object.fromEntries(ticketCounts.map(tc => [tc.assignedTo, tc]))
  const closedMap = Object.fromEntries(closedCounts.map(cc => [cc.userId, cc._count._all]))
  const activityMap = Object.fromEntries(lastActivities.map(la => [la.userId, la._max.createdAt]))
  const maxTickets = parseInt(maxSetting?.value || '20')
  const stateChangeMap: Record<string, number> = {}
  for (const log of latestStateLogs) {
    if (!stateChangeMap[log.userId]) {
      stateChangeMap[log.userId] = log.changedAt
    }
  }
  const topTicketsByAgent = new Map<string, typeof topTickets>()
  for (const ticket of topTickets) {
    if (!ticket.assignedTo) continue
    const agentTickets = topTicketsByAgent.get(ticket.assignedTo) || []
    if (agentTickets.length < 5) {
      agentTickets.push(ticket)
      topTicketsByAgent.set(ticket.assignedTo, agentTickets)
    }
  }

  const result = agents.map((a) => {
    const countRow = ticketMap[a.id]
    return {
      ...a,
      ticket_count: countRow ? countRow._count._all : 0,
      unread_count: countRow ? (countRow._sum.unreadCount || 0) : 0,
      closed_count: closedMap[a.id] || 0,
      last_active_at: activityMap[a.id] || null,
      status_changed_at: stateChangeMap[a.id] || null,
      avg_response_time: null,
      max_tickets: maxTickets,
      tickets: (topTicketsByAgent.get(a.id) || []).map(t => ({
        jid: t.jid,
        name: t.name,
        session_name: t.session?.name || t.sessionId,
        unread_count: t.unreadCount,
        last_message: t.lastMessage,
        tag: t.tag,
      })),
    }
  })

  res.json(result)
}))

router.get('/queue', asyncHandler(async (req, res) => {
  const rc = getRecentClause(req.query.days as string) || {}
  const page = Math.max(1, parseInt(req.query.page as string) || 1)
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50))
  const skip = (page - 1) * limit

  const whereClause: any = { tenantId: req.user!.tenantId, assignedTo: null, ticketStatus: 'open', ...rc }

  const [total, queue] = await Promise.all([
    prisma.contact.count({ where: whereClause }),
    prisma.contact.findMany({
      where: whereClause,
      include: { session: { select: { name: true } } },
      orderBy: { lastTimestamp: 'asc' },
      take: limit,
      skip,
    }),
  ])

  const now = Math.floor(Date.now() / 1000)
  const formattedQueue = queue.map(q => {
    const diffMinutes = Math.floor((now - (q.lastTimestamp || 0)) / 60)
    return {
      jid: q.jid,
      name: q.name,
      session_id: q.sessionId,
      session_name: q.session?.name,
      last_message: q.lastMessage,
      last_timestamp: q.lastTimestamp,
      unread_count: q.unreadCount,
      tag: q.tag,
      waiting_minutes: diffMinutes > 0 ? diffMinutes : 0,
    }
  })

  res.json({
    data: formattedQueue,
    meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
  })
}))

router.get('/activity', asyncHandler(async (req, res) => {
  const [logs, recentMessages] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        tenantId: req.user!.tenantId,
        action: { in: ['user_status', 'contact_assigned', 'message_sent'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.message.findMany({
      where: { tenantId: req.user!.tenantId, isFromMe: 0 },
      include: { session: { select: { name: true } } },
      orderBy: { timestamp: 'desc' },
      take: 50,
    }),
  ])

  let feed: any[] = []

  for (const l of logs) {
    let type = 'system'
    let detail = l.detail

    if (l.action === 'user_status') {
      type = 'status'
      detail = `changed status to ${l.detail || l.targetLabel || 'Unknown'}`
    } else if (l.action === 'contact_assigned') {
      type = 'assign'
      detail = `transferred to ${l.targetLabel || 'Agent'} by ${l.userName || 'System'}`
    } else if (l.action === 'message_sent') {
      type = 'reply'
      detail = `replied to ${l.targetLabel}: '${l.detail || '...'}'`
    }

    feed.push({
      id: `log_${l.id}`,
      timestamp: l.createdAt,
      agent_name: l.userName || 'System',
      contact_name: l.targetLabel || '',
      type,
      detail,
    })
  }

  if (recentMessages.length > 0) {
    const contactKeys = [...new Set(recentMessages.map(m => `${m.sessionId}|${m.remoteJid}`))] as string[]
    const contactPairs = contactKeys.map((k: string) => {
      const [sessionId, jid] = k.split('|')
      return { sessionId, jid }
    })

    const contacts = await prisma.contact.findMany({
      where: {
        tenantId: req.user!.tenantId,
        OR: contactPairs.map(p => ({ sessionId: p.sessionId, jid: p.jid })),
      },
      select: { sessionId: true, jid: true, name: true, assignedTo: true },
    })

    const contactMap = Object.fromEntries(
      contacts.map(c => [`${c.sessionId}|${c.jid}`, c]),
    )

    for (const m of recentMessages) {
      const contact = contactMap[`${m.sessionId}|${m.remoteJid}`]
      const unassigned = contact && !contact.assignedTo
      const customerName = contact?.name || m.remoteJid.split('@')[0]
      let detail = `New message from ${customerName}`
      if (unassigned) detail += ' (unassigned)'

      feed.push({
        id: `msg_${m.id}`,
        timestamp: m.timestamp,
        agent_name: customerName,
        contact_name: '',
        type: 'message',
        detail,
        message_text: m.messageText ? (m.messageText.length > 50 ? m.messageText.substring(0, 50) + '...' : m.messageText) : '',
      })
    }
  }

  feed.sort((a, b) => b.timestamp - a.timestamp)
  feed = feed.slice(0, 50)

  res.json(feed)
}))

router.post('/reset-unread', requireRole('super_admin'), asyncHandler(async (req, res) => {
  await prisma.contact.updateMany({
    where: { tenantId: req.user!.tenantId },
    data: { unreadCount: 0 },
  })
  const io = req.app.get('io')
  if (io) {
    emitToTenant(io, req.user!.tenantId, 'unread-update', null)
  }
  res.json({ success: true, message: 'All unread counts reset to 0' })
}))

export default router
