const router = require('express').Router();
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const asyncHandler = require('../utils/asyncHandler');

// Protect all dashboard routes — super_admin + supervisor only
router.use(authMiddleware);
router.use(requireRole('super_admin', 'supervisor'));

/**
 * Helper: Format seconds into "XXm YYs" display string
 */
function formatFRT(seconds) {
    if (seconds == null || isNaN(seconds) || seconds < 0) return '--m --s';
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

/**
 * Helper: Get the start-of-day Unix timestamp (seconds) for a given ISO date string
 * Defaults to today if no date is provided.
 */
function getDayBounds(dateStr) {
    const d = dateStr ? new Date(dateStr) : new Date();
    d.setHours(0, 0, 0, 0);
    const startTs = Math.floor(d.getTime() / 1000);
    const endTs = startTs + 86400; // 24h later
    return { startTs, endTs };
}

/**
 * GET /api/dashboard/summary
 * 
 * Single endpoint serving ALL dashboard zones.
 * Uses parallel Prisma queries for maximum performance.
 * 
 * Query params:
 *   - date: ISO date string (default: today). Filters date-scoped metrics.
 *   - channel: "whatsapp" | "all" (default: "all"). Filters by contact channel.
 */
router.get('/summary', asyncHandler(async (req, res) => {
    const { date, channel } = req.query;
    const { startTs, endTs } = getDayBounds(date);
    
    // Yesterday's bounds (for FRT trend comparison)
    const yesterdayStart = startTs - 86400;
    const yesterdayEnd = startTs;
    
    // Channel filter (only applied when channel != "all")
    const channelFilter = channel && channel !== 'all' ? { channel } : {};
    
    // Load SLA settings from SystemSetting table
    const slaSettings = await prisma.systemSetting.findMany({
        where: { key: { in: ['sla_red_mins', 'sla_yellow_mins'] } }
    });
    const slaRedMins = parseInt(slaSettings.find(s => s.key === 'sla_red_mins')?.value) || 60;
    const slaYellowMins = parseInt(slaSettings.find(s => s.key === 'sla_yellow_mins')?.value) || 15;
    const nowTs = Math.floor(Date.now() / 1000);
    const slaRedThreshold = nowTs - (slaRedMins * 60);
    const slaYellowThreshold = nowTs - (slaYellowMins * 60);

    // ── Fire ALL queries in parallel ──
    const [
        // Zone 2: Live Queue — unassigned open tickets
        liveQueueCount,
        // Zone 2: SLA Watch — open tickets past SLA with no first response
        slaBreachedCount,
        // Zone 2: SLA Watch — open tickets near SLA (yellow zone)
        slaNearCount,
        // Zone 2: Avg FRT — today's tickets with first response
        todayFRTTickets,
        // Zone 2: Avg FRT — yesterday's tickets for trend
        yesterdayFRTTickets,
        // Zone 2: Active Agents
        allAgents,
        // Zone 3: Hourly Traffic — incoming messages today
        todayMessages,
        // Zone 3: Ticket Resolution — open vs closed
        openTickets,
        closedTicketsToday,
        // Zone 4: Agent Leaderboard data
        agentTicketCounts,
        agentClosedCounts,
    ] = await Promise.all([
        // Live Queue: open tickets with no agent assigned
        prisma.contact.count({
            where: { assignedTo: null, ticketStatus: 'open', ...channelFilter }
        }),
        
        // SLA Breached: open tickets where ticketOpenedAt < slaRedThreshold AND no first response
        prisma.contact.count({
            where: {
                ticketStatus: 'open',
                firstRespondedAt: null,
                ticketOpenedAt: { lt: slaRedThreshold, not: null },
                ...channelFilter
            }
        }),
        
        // SLA Near: open tickets in yellow zone (between yellow and red)
        prisma.contact.count({
            where: {
                ticketStatus: 'open',
                firstRespondedAt: null,
                ticketOpenedAt: { lt: slaYellowThreshold, gte: slaRedThreshold, not: null },
                ...channelFilter
            }
        }),
        
        // Today's tickets with FRT data (for average calculation)
        prisma.contact.findMany({
            where: {
                firstRespondedAt: { not: null },
                ticketOpenedAt: { not: null, gte: startTs, lt: endTs },
                ...channelFilter
            },
            select: { ticketOpenedAt: true, firstRespondedAt: true }
        }),
        
        // Yesterday's tickets with FRT data (for trend comparison)
        prisma.contact.findMany({
            where: {
                firstRespondedAt: { not: null },
                ticketOpenedAt: { not: null, gte: yesterdayStart, lt: yesterdayEnd },
                ...channelFilter
            },
            select: { ticketOpenedAt: true, firstRespondedAt: true }
        }),
        
        // All agents with their current status
        prisma.user.findMany({
            where: { role: 'agent' },
            select: { id: true, name: true, status: true }
        }),
        
        // Today's incoming messages (for hourly traffic chart) — M-1: Use raw SQL aggregation
        // instead of fetching all individual rows into memory
        prisma.$queryRaw`
            SELECT EXTRACT(HOUR FROM to_timestamp(timestamp))::int AS hour, COUNT(*)::int AS count
            FROM messages
            WHERE is_from_me = 0 AND timestamp >= ${startTs} AND timestamp < ${endTs}
            GROUP BY hour ORDER BY hour
        `,
        
        // Open tickets count
        prisma.contact.count({
            where: { ticketStatus: 'open', ...channelFilter }
        }),
        
        // Tickets closed today (from TicketHistory)
        prisma.ticketHistory.count({
            where: { closedAt: { gte: startTs, lt: endTs } }
        }),
        
        // Agent ticket counts (for leaderboard — tickets currently assigned)
        prisma.contact.groupBy({
            by: ['assignedTo'],
            where: {
                assignedTo: { not: null },
                ticketStatus: 'open',
                ...channelFilter
            },
            _count: { _all: true }
        }),
        
        // Agent closed counts (for leaderboard — all-time closed tickets)
        prisma.auditLog.groupBy({
            by: ['userId'],
            where: { action: 'ticket_closed' },
            _count: { _all: true }
        }),
    ]);
    
    // ── Process: Avg FRT (Today) ──
    let todayAvgFRT = null;
    if (todayFRTTickets.length > 0) {
        const totalSeconds = todayFRTTickets.reduce((sum, t) => {
            return sum + (t.firstRespondedAt - t.ticketOpenedAt);
        }, 0);
        todayAvgFRT = totalSeconds / todayFRTTickets.length;
    }
    
    // ── Process: Avg FRT (Yesterday — for trend) ──
    let yesterdayAvgFRT = null;
    if (yesterdayFRTTickets.length > 0) {
        const totalSeconds = yesterdayFRTTickets.reduce((sum, t) => {
            return sum + (t.firstRespondedAt - t.ticketOpenedAt);
        }, 0);
        yesterdayAvgFRT = totalSeconds / yesterdayFRTTickets.length;
    }
    
    // ── Process: FRT Trend ──
    let trendPercent = null;
    if (todayAvgFRT !== null && yesterdayAvgFRT !== null && yesterdayAvgFRT > 0) {
        trendPercent = ((todayAvgFRT - yesterdayAvgFRT) / yesterdayAvgFRT) * 100;
    }
    
    // ── Process: Hourly Traffic (M-1: data already aggregated by SQL) ──
    const hourlyBuckets = Array.from({ length: 24 }, (_, i) => ({ hour: i, count: 0 }));
    for (const row of todayMessages) {
        const h = Number(row.hour);
        if (h >= 0 && h < 24) hourlyBuckets[h].count = row.count;
    }
    
    // ── Process: Active Agents ──
    const onlineAgents = allAgents.filter(a => a.status === 'online');
    
    // ── Process: Agent Leaderboard ──
    // Build lookup maps
    const ticketCountMap = Object.fromEntries(
        agentTicketCounts.map(tc => [tc.assignedTo, tc._count._all])
    );
    const closedCountMap = Object.fromEntries(
        agentClosedCounts.map(cc => [cc.userId, cc._count._all])
    );
    
    // Get per-agent FRT data (for leaderboard FRT column)
    // Only fetch agents who have at least one assignment
    const agentIds = allAgents.map(a => a.id);
    const agentFRTData = await prisma.contact.findMany({
        where: {
            assignedTo: { in: agentIds },
            firstRespondedAt: { not: null },
            ticketOpenedAt: { not: null },
        },
        select: { assignedTo: true, ticketOpenedAt: true, firstRespondedAt: true }
    });
    
    // Calculate per-agent avg FRT
    const agentFRTMap = {};
    for (const t of agentFRTData) {
        if (!agentFRTMap[t.assignedTo]) agentFRTMap[t.assignedTo] = [];
        agentFRTMap[t.assignedTo].push(t.firstRespondedAt - t.ticketOpenedAt);
    }
    
    const agentLeaderboard = allAgents.map(agent => {
        const frtValues = agentFRTMap[agent.id] || [];
        const avgFRTSeconds = frtValues.length > 0
            ? frtValues.reduce((a, b) => a + b, 0) / frtValues.length
            : null;
        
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
        };
    });
    
    // ── Build Response ──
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
            pending: liveQueueCount, // pending = unassigned
        },
        agentLeaderboard,
    });
}));

function escapeCsv(value) {
    if (value == null) return '""';
    const str = String(value);
    return `"${str.replace(/"/g, '""')}"`;
}

function formatCsvTimestamp(ts) {
    if (!ts) return '';
    const d = new Date(ts * 1000);
    return d.toISOString().replace('T', ' ').slice(0, 19);
}

function extractPhone(jid) {
    if (!jid) return '';
    return jid.split('@')[0];
}

/**
 * GET /api/dashboard/export
 *
 * Export all tickets within a date range as CSV.
 * Query params:
 *   - date: ISO date string (default: today)
 *   - channel: "whatsapp" | "all" (default: "all")
 */
router.get('/export', asyncHandler(async (req, res) => {
    const { date, channel } = req.query;
    const { startTs, endTs } = getDayBounds(date);
    const channelFilter = channel && channel !== 'all' ? { channel } : {};

    const [agentMap, sessionMap] = await Promise.all([
        prisma.user.findMany({
            where: { role: { in: ['agent', 'super_admin', 'supervisor'] } },
            select: { id: true, name: true },
        }),
        prisma.session.findMany({
            select: { id: true, name: true },
        }),
    ]);

    const agents = Object.fromEntries(agentMap.map(a => [a.id, a.name]));
    const sessions = Object.fromEntries(sessionMap.map(s => [s.id, s.name]));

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
    ].map(escapeCsv).join(',');

    const rows = [];

    const openTickets = await prisma.contact.findMany({
        where: {
            ticketOpenedAt: { gte: startTs, lt: endTs },
            ...channelFilter,
        },
        orderBy: { ticketOpenedAt: 'desc' },
    });

    for (const t of openTickets) {
        const frtMinutes = t.firstRespondedAt && t.ticketOpenedAt
            ? Math.round((t.firstRespondedAt - t.ticketOpenedAt) / 60)
            : '';
        rows.push([
            escapeCsv(t.ticketNumber),
            escapeCsv(t.name || ''),
            escapeCsv(extractPhone(t.jid)),
            escapeCsv(sessions[t.sessionId] || ''),
            escapeCsv(agents[t.assignedTo] || ''),
            escapeCsv(t.ticketStatus || 'open'),
            escapeCsv(t.tag || ''),
            escapeCsv(formatCsvTimestamp(t.ticketOpenedAt)),
            escapeCsv(''),
            escapeCsv(frtMinutes),
        ].join(','));
    }

    const closedTickets = await prisma.ticketHistory.findMany({
        where: {
            openedAt: { gte: startTs, lt: endTs },
        },
        orderBy: { closedAt: 'desc' },
    });

    for (const t of closedTickets) {
        rows.push([
            escapeCsv(t.ticketNumber),
            escapeCsv(t.contactName || ''),
            escapeCsv(extractPhone(t.jid)),
            escapeCsv(sessions[t.sessionId] || ''),
            escapeCsv(t.assignedName || agents[t.assignedTo] || ''),
            escapeCsv('closed'),
            escapeCsv(''),
            escapeCsv(formatCsvTimestamp(t.openedAt)),
            escapeCsv(formatCsvTimestamp(t.closedAt)),
            escapeCsv(''),
        ].join(','));
    }

    const csv = [header, ...rows].join('\n');
    const filename = `cs-hub-tickets-${date || 'today'}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
}));

module.exports = router;
