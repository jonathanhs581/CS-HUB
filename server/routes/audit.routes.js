const router = require('express').Router();
const { dbGet, dbAll } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.get('/', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
        const offset = (page - 1) * limit;

        const clauses = [];
        const params = [];

        if (req.query.action && req.query.action !== 'Semua Aksi') {
            clauses.push('action = ?');
            params.push(req.query.action);
        }
        if (req.query.userId && req.query.userId !== 'Semua User') {
            clauses.push('user_id = ?');
            params.push(req.query.userId);
        }
        if (req.query.from) {
            clauses.push('created_at >= ?');
            params.push(parseInt(req.query.from));
        }
        if (req.query.to) {
            clauses.push('created_at <= ?');
            params.push(parseInt(req.query.to));
        }

        const whereSql = clauses.length > 0 ? 'WHERE ' + clauses.join(' AND ') : '';
        const countRes = dbGet(`SELECT COUNT(*) as total FROM audit_logs ${whereSql}`, params);
        const total = countRes ? countRes.total : 0;

        const logs = dbAll(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

        res.json({
            logs,
            total,
            page,
            totalPages: Math.ceil(total / limit)
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/actions', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const actions = dbAll('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC');
        res.json(actions.map(a => a.action));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
