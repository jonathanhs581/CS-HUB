import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireRole } from '../middleware/roleMiddleware'
import { asyncHandler } from '../utils/asyncHandler'

const router = Router()

router.use(authMiddleware)
router.use(requireRole('super_admin', 'supervisor'))

function formatFRT(seconds: number | null): string {
  if (seconds == null || isNaN(seconds) || seconds < 0) return '--m --s'
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
}

function getDayBounds(dateStr?: string) {
  const d = dateStr ? new Date(dateStr) : new Date()
  d.setHours(0, 0, 0, 0)
  const startTs = Math.floor(d.getTime() / 1000)
  const endTs = startTs + 86400
  return { startTs, endTs }
}

router.get('/summary', asyncHandler(async (req, res) => {
  const { date, channel } = req.query as { date?: string; channel?: string }
  const { startTs, endTs } = getDayBounds(date)

  const yesterdayStart = startTs - 86400
  const yesterdayEnd = startTs

  const channelFilter = channel && channel !== 'all' ? { channel } : {}

  const slaSettings = await prisma.systemSetting.findMany({
    where: {
      tenantId: req.user!.tenantId,
      key: { in: ['sla_red_mins', 'sla_yellow_mins'] },
    },
  })
  const slaRedMins = parseInt(slaSettings.find(s => s.key === 'sla_red_mins')?.value) || 60
  const slaYellowMins = parseInt(slaSettings.find(s => s.key === 'sla_yellow_mins')?.value) || 15
  const nowTs = Math.floor(Date.now() / 1000)
  const slaRedThreshold = nowTs - (slaRedMins * 60)
  const slaYellowThreshold = nowTs - (slaYellowMins * 60)

  const [
    liveQueueCount,
    slaBreachedCount,
    slaNearCount,
    todayFRTTickets,
    yesterdayFRTTickets,
    allAgents,
    todayMessages,
    openTickets,
    closedTicketsToday,
    agentTicketCounts,
    agentClosedCounts,
  ] = await Promise.all([
    prisma.contact.count({
      where: { tenantId: req.user!.tenantId, assignedTo: null, ticketStatus: 'open', ...channelFilter },
    }),
    prisma.contact.count({
      where: {
        tenantId: req.user!.tenantId,
        ticketStatus: 'open',
        firstRespondedAt: null,
        ticketOpenedAt: { lt: slaRedThreshold, not: null },
        ...channelFilter,
      },
    }),
    prisma.contact.count({
      where: {
        tenantId: req.user!.tenantId,
        ticketStatus: 'open',
        firstRespondedAt: null,
        ticketOpenedAt: { lt: slaYellowThreshold, gte: slaRedThreshold, not: null },
        ...channelFilter,
      },
    }),
    prisma.contact.findMany({
      where: {
        tenantId: req.user!.tenantId,
        firstRespondedAt: { not: null },
        ticketOpenedAt: { not: null, gte: startTs, lt: endTs },
        ...channelFilter,
      },
      select: { ticketOpenedAt: true, firstRespondedAt: true },
    }),
    prisma.contact.findMany({
      where: {
        tenantId: req.user!.tenantId,
        firstRespondedAt: { not: null },
        ticketOpenedAt: { not: null, gte: yesterdayStart, lt: yesterdayEnd },
        ...channelFilter,
      },
      select: { ticketOpenedAt: true, firstRespondedAt: true },
    }),
    prisma.user.findMany({
      where: { tenantId: req.user!.tenantId, role: 'agent' },
      select: { id: true, name: true, status: true },
    }),
    prisma.$queryRaw<Array<{ hour: number; count: number }>>`
      SELECT EXTRACT(HOUR FROM to_timestamp(timestamp))::int AS hour, COUNT(*)::int AS count
      FROM messages
      WHERE tenant_id = ${req.user!.tenantId} AND is_from_me = 0 AND timestamp >= ${startTs} AND timestamp < ${endTs}
      GROUP BY hour ORDER BY hour
    `,
    prisma.contact.count({
      where: { tenantId: req.user!.tenantId, ticketStatus: 'open', ...channelFilter },
    }),
    prisma.ticketHistory.count({
      where: { tenantId: req.user!.tenantId, closedAt: { gte: startTs, lt: endTs } },
    }),
    prisma.contact.groupBy({
      by: ['assignedTo'],
      where: {
        tenantId: req.user!.tenantId,
        assignedTo: { not: null },
        ticketStatus: 'open',
        ...channelFilter,
      },
      _count: { _all: true },
    }),
    prisma.auditLog.groupBy({
      by: ['userId'],
      where: { tenantId: req.user!.tenantId, action: 'ticket_closed' },
      _count: { _all: true },
    }),
  ])

  let todayAvgFRT: number | null = null
  if (todayFRTTickets.length > 0) {
    const totalSeconds = todayFRTTickets.reduce((sum, t) => {
      return sum + ((t.firstRespondedAt || 0) - (t.ticketOpenedAt || 0))
    }, 0)
    todayAvgFRT = totalSeconds / todayFRTTickets.length
  }

  let yesterdayAvgFRT: number | null = null
  if (yesterdayFRTTickets.length > 0) {
    const totalSeconds = yesterdayFRTTickets.reduce((sum, t) => {
      return sum + ((t.firstRespondedAt || 0) - (t.ticketOpenedAt || 0))
    }, 0)
    yesterdayAvgFRT = totalSeconds / yesterdayFRTTickets.length
  }

  let trendPercent: number | null = null
  if (todayAvgFRT !== null && yesterdayAvgFRT !== null && yesterdayAvgFRT > 0) {
    trendPercent = ((todayAvgFRT - yesterdayAvgFRT) / yesterdayAvgFRT) * 100
  }

  const hourlyBuckets = Array.from({ length: 24 }, (_, i) => ({ hour: i, count: 0 }))
  for (const row of todayMessages) {
    const h = Number(row.hour)
    if (h >= 0 && h < 24) hourlyBuckets[h].count = row.count
  }

  const onlineAgents = allAgents.filter(a => a.status === 'online')

  const ticketCountMap = Object.fromEntries(
    agentTicketCounts.map(tc => [tc.assignedTo, tc._count._all]),
  )
  const closedCountMap = Object.fromEntries(
    agentClosedCounts.map(cc => [cc.userId, cc._count._all]),
  )

  const agentIds = allAgents.map(a => a.id)
  const agentFRTData = await prisma.contact.findMany({
    where: {
      tenantId: req.user!.tenantId,
      assignedTo: { in: agentIds },
      firstRespondedAt: { not: null },
      ticketOpenedAt: { not: null },
    },
    select: { assignedTo: true, ticketOpenedAt: true, firstRespondedAt: true },
  })

  const agentFRTMap: Record<string, number[]> = {}
  for (const t of agentFRTData) {
    if (!t.assignedTo) continue
    if (!agentFRTMap[t.assignedTo]) agentFRTMap[t.assignedTo] = []
    agentFRTMap[t.assignedTo].push((t.firstRespondedAt || 0) - (t.ticketOpenedAt || 0))
  }

  const agentLeaderboard = allAgents.map(agent => {
    const frtValues = agentFRTMap[agent.id] || []
    const avgFRTSeconds = frtValues.length > 0
      ? frtValues.reduce((a, b) => a + b, 0) / frtValues.length
      : null

    return {
      id: agent.id,
      name: agent.name,
      status: agent.status,
      ticketsHandled: ticketCountMap[agent.id] || 0,
      avgFRT: {
        seconds: avgFRTSeconds !== null ? Math.round(avgFRTSeconds) : null,
        formatted: formatFRT(avgFRTSeconds),
      },
      totalClosed: closedCountMap[agent.id] || 0,
    }
  })

  res.json({
    liveQueue: liveQueueCount,
    slaBreached: slaBreachedCount,
    slaNear: slaNearCount,
    slaRedMins,
    slaYellowMins,
    avgFRT: {
      seconds: todayAvgFRT !== null ? Math.round(todayAvgFRT) : null,
      formatted: formatFRT(todayAvgFRT),
      yesterdaySeconds: yesterdayAvgFRT !== null ? Math.round(yesterdayAvgFRT) : null,
      trendPercent: trendPercent !== null ? Math.round(trendPercent * 10) / 10 : null,
    },
    activeAgents: {
      online: onlineAgents.length,
      total: allAgents.length,
      agents: allAgents.map(a => ({
        id: a.id,
        name: a.name,
        status: a.status,
        avatarInitial: (a.name || 'U')[0].toUpperCase(),
      })),
    },
    hourlyTraffic: hourlyBuckets,
    ticketResolution: {
      open: openTickets,
      closed: closedTicketsToday,
      pending: liveQueueCount,
    },
    agentLeaderboard,
  })
}))

function escapeCsv(value: any): string {
  if (value == null) return '""'
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (/^[=+\-@\t\r]/.test(escaped)) {
    return `"'${escaped}"`
  }
  return `"${escaped}"`
}

function formatCsvTimestamp(ts: number | null): string {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  return d.toISOString().replace('T', ' ').slice(0, 19)
}

function extractPhone(jid: string | null): string {
  if (!jid) return ''
  return jid.split('@')[0]
}

router.get('/export', asyncHandler(async (req, res) => {
  const { date, channel } = req.query as { date?: string; channel?: string }
  const { startTs, endTs } = getDayBounds(date)
  const channelFilter = channel && channel !== 'all' ? { channel } : {}

  const [agentMap, sessionMap] = await Promise.all([
    prisma.user.findMany({
      where: {
        tenantId: req.user!.tenantId,
        role: { in: ['agent', 'super_admin', 'supervisor'] },
      },
      select: { id: true, name: true },
    }),
    prisma.session.findMany({
      where: { tenantId: req.user!.tenantId },
      select: { id: true, name: true },
    }),
  ])

  const agents = Object.fromEntries(agentMap.map(a => [a.id, a.name]))
  const sessions = Object.fromEntries(sessionMap.map(s => [s.id, s.name]))

  const header = [
    'Ticket Number',
    'Customer',
    'Phone',
    'Channel',
    'Agent',
    'Status',
    'Tag',
    'Opened At',
    'Closed At',
    'FRT (minutes)',
  ].map(escapeCsv).join(',')

  const rows: string[] = []

  const openTickets = await prisma.contact.findMany({
    where: {
      tenantId: req.user!.tenantId,
      ticketOpenedAt: { gte: startTs, lt: endTs },
      ...channelFilter,
    },
    orderBy: { ticketOpenedAt: 'desc' },
  })

  for (const t of openTickets) {
    const frtMinutes = t.firstRespondedAt && t.ticketOpenedAt
      ? Math.round((t.firstRespondedAt - t.ticketOpenedAt) / 60)
      : ''
    rows.push([
      escapeCsv(t.ticketNumber),
      escapeCsv(t.name || ''),
      escapeCsv(extractPhone(t.jid)),
      escapeCsv(sessions[t.sessionId] || ''),
      escapeCsv(agents[t.assignedTo || ''] || ''),
      escapeCsv(t.ticketStatus || 'open'),
      escapeCsv(t.tag || ''),
      escapeCsv(formatCsvTimestamp(t.ticketOpenedAt)),
      escapeCsv(''),
      escapeCsv(frtMinutes),
    ].join(','))
  }

  const closedTickets = await prisma.ticketHistory.findMany({
    where: {
      tenantId: req.user!.tenantId,
      openedAt: { gte: startTs, lt: endTs },
    },
    orderBy: { closedAt: 'desc' },
  })

  for (const t of closedTickets) {
    rows.push([
      escapeCsv(t.ticketNumber),
      escapeCsv(t.contactName || ''),
      escapeCsv(extractPhone(t.jid)),
      escapeCsv(sessions[t.sessionId] || ''),
      escapeCsv(t.assignedName || agents[t.assignedTo || ''] || ''),
      escapeCsv('closed'),
      escapeCsv(''),
      escapeCsv(formatCsvTimestamp(t.openedAt)),
      escapeCsv(formatCsvTimestamp(t.closedAt)),
      escapeCsv(''),
    ].join(','))
  }

  const csv = [header, ...rows].join('\n')
  const filename = `cs-hub-tickets-${date || 'today'}.csv`

  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(csv)
}))

export default router
