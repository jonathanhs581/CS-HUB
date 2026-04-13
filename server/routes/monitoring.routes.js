const router = require('express').Router();
const { dbGet, dbAll, dbRun } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { emitGlobal } = require('../utils/socketRoomManager');

// Protect all monitoring routes
router.use(authMiddleware);
router.use(requireRole('super_admin', 'supervisor'));

function getRecentClause(daysStr, prefix = '') {
    const days = typeof daysStr !== 'undefined' && daysStr !== '' ? parseInt(daysStr) : 30;
    if (days <= 0) return { clause: "", params: [] }; // 0 means all time
    const cutoffMs = Date.now() - (days * 24 * 3600 * 1000);
    const cutoffSec = Math.floor(cutoffMs / 1000);
    const col = prefix ? `${prefix}.last_timestamp` : 'last_timestamp';

    // We still interpolate 'col' because it's an identifier (prefix is system-controlled), 
    // but the actual values (cutoffSec, cutoffMs) are parameterized.
    return {
        clause: ` AND ((${col} < 10000000000 AND ${col} > ?) OR (${col} >= 10000000000 AND ${col} > ?)) `,
        params: [cutoffSec, cutoffMs]
    };
}

// 1. GET /overview
router.get('/overview', (req, res) => {
    try {
        const { clause: rc, params: rcParams } = getRecentClause(req.query.days);

        // total agents
        const agents = dbAll("SELECT id, status FROM users WHERE role = 'agent'");
        const total_agents = agents.length;
        const online_agents = agents.filter(a => a.status === 'online').length;
        const busy_agents = agents.filter(a => ['away', 'lunch', 'dinner'].includes(a.status)).length;
        const offline_agents = agents.filter(a => a.status === 'offline').length;

        // chats today
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const tsToday = Math.floor(startOfToday.getTime() / 1000);
        const chatsTodayRow = dbGet("SELECT COUNT(id) as count FROM messages WHERE timestamp >= ?", [tsToday]);
        const total_chats_today = chatsTodayRow ? chatsTodayRow.count : 0;

        // closed tickets today
        const closedTodayRow = dbGet("SELECT COUNT(id) as count FROM audit_logs WHERE action = 'ticket_closed' AND created_at >= ?", [tsToday]);
        const closed_tickets_today = closedTodayRow ? closedTodayRow.count : 0;

        // total unread
        const unreadRow = dbGet(`SELECT SUM(unread_count) as sum FROM contacts WHERE unread_count > 0 ${rc}`, rcParams);
        const total_unread = unreadRow && unreadRow.sum ? unreadRow.sum : 0;

        // unassigned
        const unassignedRow = dbGet(`SELECT COUNT(*) as count FROM contacts WHERE (assigned_to IS NULL OR assigned_to = '') ${rc}`, rcParams);
        const unassigned_chats = unassignedRow ? unassignedRow.count : 0;

        // urgent
        const urgentRow = dbGet(`SELECT COUNT(*) as count FROM contacts WHERE priority = 'urgent' ${rc}`, rcParams);
        const urgent_chats = urgentRow ? urgentRow.count : 0;

        // sessions
        const sessions = dbAll("SELECT id, name, status FROM sessions");
        for (let s of sessions) {
            const cRow = dbGet("SELECT COUNT(*) as c, SUM(unread_count) as u FROM contacts WHERE session_id = ?", [s.id]);
            s.contact_count = cRow ? cRow.c : 0;
            s.unread_count = (cRow && cRow.u) ? cRow.u : 0;
        }

        res.json({
            total_agents, online_agents, busy_agents, offline_agents,
            total_chats_today, closed_tickets_today, total_unread, unassigned_chats, urgent_chats,
            sessions
        });
    } catch (error) {
        console.error('Monitoring /overview error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 2. GET /agents
router.get('/agents', (req, res) => {
    try {
        const agents = dbAll("SELECT id, name, status FROM users WHERE role = 'agent'");

        // Get ticket counts for all agents in one query (Current active load)
        const ticketCounts = dbAll(`
            SELECT assigned_to as agent_id, COUNT(*) as count, SUM(unread_count) as unread
            FROM contacts
            WHERE assigned_to IS NOT NULL AND ticket_status = 'open'
            GROUP BY assigned_to
        `);

        // Get total closed tickets per agent from audit logs
        const closedCounts = dbAll(`
            SELECT user_id as agent_id, COUNT(*) as closed_count
            FROM audit_logs
            WHERE action = 'ticket_closed'
            GROUP BY user_id
        `);

        // Get last activity for all agents in one query
        const lastActivities = dbAll(`
            SELECT user_id, MAX(created_at) as last_active
            FROM audit_logs
            WHERE action = 'message_sent'
            GROUP BY user_id
        `);

        // Get all agent tickets in a single query with ROW_NUMBER for top 5 per agent
        const agentTickets = dbAll(`
            SELECT 
                c.assigned_to as agent_id,
                c.jid,
                c.name,
                s.name as session_name,
                c.unread_count,
                c.last_message,
                c.tag,
                ROW_NUMBER() OVER (PARTITION BY c.assigned_to ORDER BY c.last_timestamp DESC) as rn
            FROM contacts c
            JOIN sessions s ON c.session_id = s.id
            WHERE c.assigned_to IS NOT NULL
        `);

        // Filter to get only top 5 tickets per agent
        const top5Tickets = agentTickets.filter(t => t.rn <= 5);

        // Group tickets by agent_id
        const ticketsByAgent = {};
        for (const ticket of top5Tickets) {
            if (!ticketsByAgent[ticket.agent_id]) {
                ticketsByAgent[ticket.agent_id] = [];
            }
            ticketsByAgent[ticket.agent_id].push({
                jid: ticket.jid,
                name: ticket.name,
                session_name: ticket.session_name,
                unread_count: ticket.unread_count,
                last_message: ticket.last_message,
                tag: ticket.tag
            });
        }

        for (let a of agents) {
            const countRow = ticketCounts.find(tc => tc.agent_id === a.id);
            a.ticket_count = countRow ? countRow.count : 0;
            a.unread_count = countRow ? countRow.unread : 0;

            const closedRow = closedCounts.find(cc => cc.agent_id === a.id);
            a.closed_count = closedRow ? closedRow.closed_count : 0;

            const activityRow = lastActivities.find(la => la.user_id === a.id);
            a.last_active_at = activityRow ? activityRow.last_active : null;
            a.avg_response_time = null;

            // Use pre-fetched tickets instead of N+1 queries
            a.tickets = ticketsByAgent[a.id] || [];
        }

        res.json(agents);
    } catch (error) {
        console.error('Monitoring /agents error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 3. GET /queue
router.get('/queue', (req, res) => {
    try {
        const { clause: rc, params: rcParams } = getRecentClause(req.query.days, 'c');
        const queue = dbAll(`
            SELECT c.jid, c.name, c.session_id, s.name as session_name, 
                   c.last_message, c.last_timestamp, c.unread_count, c.tag
            FROM contacts c
            JOIN sessions s ON c.session_id = s.id
            WHERE (c.assigned_to IS NULL OR c.assigned_to = '') ${rc}
            ORDER BY c.last_timestamp ASC
        `, rcParams);

        const now = Math.floor(Date.now() / 1000);
        for (let q of queue) {
            const diffMinutes = Math.floor((now - q.last_timestamp) / 60);
            q.waiting_minutes = diffMinutes > 0 ? diffMinutes : 0;
        }

        res.json(queue);
    } catch (error) {
        console.error('Monitoring /queue error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 4. GET /activity
router.get('/activity', (req, res) => {
    try {
        const logs = dbAll("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50");
        const recentMessages = dbAll("SELECT * FROM messages WHERE is_from_me = 0 ORDER BY timestamp DESC LIMIT 50");

        let feed = [];
        const includedActions = ['user_status', 'contact_assigned', 'message_sent'];

        for (let l of logs) {
            if (!includedActions.includes(l.action)) continue;

            let type = 'system';
            let detail = l.detail;

            if (l.action === 'user_status') {
                type = 'status';
                detail = `berubah status → ${l.detail || l.target_label || 'Unknown'}`;
            } else if (l.action === 'contact_assigned') {
                type = 'assign';
                detail = `dialihkan ke ${l.target_label || 'Agent'} oleh ${l.user_name || 'System'}`;
            } else if (l.action === 'message_sent') {
                type = 'reply';
                detail = `membalas ke ${l.target_label}: '${l.detail || '...'}'`;
            }

            feed.push({
                id: `log_${l.id}`,
                timestamp: l.created_at,
                agent_name: l.user_name || 'System',
                contact_name: l.target_label || '',
                type,
                detail
            });
        }

        // Inbound messages
        for (let m of recentMessages) {
            const contact = dbGet("SELECT name, assigned_to FROM contacts WHERE jid = ? AND session_id = ?", [m.remote_jid, m.session_id]);
            let unassigned = false;
            if (contact && (!contact.assigned_to || contact.assigned_to === '')) unassigned = true;

            let customerName = contact && contact.name ? contact.name : m.remote_jid.split('@')[0];
            let detail = `Chat baru masuk: ${customerName}`;
            if (unassigned) detail += ' (belum di-assign)';

            feed.push({
                id: `msg_${m.id}`,
                timestamp: m.timestamp,
                agent_name: customerName,
                contact_name: '',
                type: 'message',
                detail,
                message_text: m.message_text
            });
        }

        // Sort combined feed
        feed.sort((a, b) => b.timestamp - a.timestamp);
        feed = feed.slice(0, 50);

        res.json(feed);
    } catch (error) {
        console.error('Monitoring /activity error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 5. POST /reset-unread
router.post('/reset-unread', (req, res) => {
    try {
        dbRun("UPDATE contacts SET unread_count = 0");
        const io = req.app.get('io');
        if (io) {
            emitGlobal(io, 'unread-update', null);
        }
        res.json({ success: true, message: 'All unread counts reset to 0' });
    } catch (error) {
        console.error('Reset unread error:', error);
        res.status(500).json({ error: 'Failed to reset unread counts' });
    }
});

module.exports = router;
