const router = require('express').Router();
const { dbGet, dbRun, dbAll, saveDB } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.get('/', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const rows = dbAll('SELECT key, value FROM system_settings');
        const result = {};
        for (const row of rows) {
            const numVal = Number(row.value);
            result[row.key] = row.key === 'auto_assign_enabled'
                ? row.value === 'true'
                : isNaN(numVal) ? row.value : numVal;
        }
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Public SLA settings — accessible to ALL authenticated users (agents need this for the timer)
router.get('/sla', authMiddleware, (req, res) => {
    try {
        const yellow = dbGet("SELECT value FROM system_settings WHERE key = 'sla_yellow_mins'");
        const red = dbGet("SELECT value FROM system_settings WHERE key = 'sla_red_mins'");
        res.json({
            sla_yellow_mins: parseInt(yellow?.value || '15'),
            sla_red_mins: parseInt(red?.value || '60'),
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const { max_tickets_per_agent, auto_assign_enabled } = req.body;
        const now = Math.floor(Date.now() / 1000);
        if (max_tickets_per_agent !== undefined) {
            const v = parseInt(max_tickets_per_agent);
            if (isNaN(v) || v < 1 || v > 100) return res.status(400).json({ error: 'max_tickets_per_agent must be 1-100' });
            dbRun('UPDATE system_settings SET value=?, updated_by=?, updated_at=? WHERE key=?', [String(v), req.user.userId, now, 'max_tickets_per_agent']);
        }
        if (auto_assign_enabled !== undefined) {
            dbRun('UPDATE system_settings SET value=?, updated_by=?, updated_at=? WHERE key=?', [auto_assign_enabled ? 'true' : 'false', req.user.userId, now, 'auto_assign_enabled']);
        }
        // SLA configuration
        const { sla_yellow_mins, sla_red_mins } = req.body;
        if (sla_yellow_mins !== undefined) {
            const v = parseInt(sla_yellow_mins);
            if (isNaN(v) || v < 1 || v > 1440) return res.status(400).json({ error: 'sla_yellow_mins must be 1-1440' });
            dbRun('UPDATE system_settings SET value=?, updated_by=?, updated_at=? WHERE key=?', [String(v), req.user.userId, now, 'sla_yellow_mins']);
        }
        if (sla_red_mins !== undefined) {
            const v = parseInt(sla_red_mins);
            if (isNaN(v) || v < 1 || v > 1440) return res.status(400).json({ error: 'sla_red_mins must be 1-1440' });
            dbRun('UPDATE system_settings SET value=?, updated_by=?, updated_at=? WHERE key=?', [String(v), req.user.userId, now, 'sla_red_mins']);
        }
        saveDB();
        const rows = dbAll('SELECT key, value FROM system_settings');
        const result = {};
        for (const row of rows) {
            const numVal = Number(row.value);
            result[row.key] = row.key === 'auto_assign_enabled'
                ? row.value === 'true'
                : isNaN(numVal) ? row.value : numVal;
        }
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Since the request asks settings.routes.js to handle /api/agents/workload
router.get('/agents/workload', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const maxSetting = dbGet("SELECT value FROM system_settings WHERE key='max_tickets_per_agent'");
        const maxTickets = parseInt(maxSetting?.value || '20');
        const agents = dbAll(`
            SELECT u.id, u.name, u.status,
            COUNT(c.id) as ticket_count
            FROM users u
            LEFT JOIN contacts c ON c.assigned_to = u.id
            WHERE u.role = 'agent'
            GROUP BY u.id
            ORDER BY u.name ASC
        `);
        const unassigned = dbGet('SELECT COUNT(*) as cnt FROM contacts WHERE assigned_to IS NULL');
        res.json({
            agents: agents.map(a => ({ ...a, max_tickets: maxTickets })),
            unassigned_count: unassigned?.cnt || 0
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
