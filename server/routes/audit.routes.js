const router = require('express').Router();
const { dbGet, dbAll } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const { toSafeInt } = require('../utils/requestHelpers');
const { LIMITS, ROLES } = require('../utils/constants');

/**
 * Get audit logs with pagination and filtering
 */
router.get('/', authMiddleware, requireRole(ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
    const page = Math.max(1, toSafeInt(req.query.page, 1));
    const limit = Math.min(
        LIMITS.AUDIT_LOGS_MAX_PAGE_SIZE,
        Math.max(1, toSafeInt(req.query.limit, LIMITS.AUDIT_LOGS_DEFAULT_PAGE_SIZE))
    );
    const offset = (page - 1) * limit;

    const clauses = [];
    const params = [];

    // Filter by action
    if (req.query.action && req.query.action !== 'Semua Aksi') {
        clauses.push('action = ?');
        params.push(req.query.action);
    }

    // Filter by user
    if (req.query.userId && req.query.userId !== 'Semua User') {
        clauses.push('user_id = ?');
        params.push(req.query.userId);
    }

    // Filter by date range (UNIX timestamp)
    if (req.query.from) {
        clauses.push('created_at >= ?');
        params.push(toSafeInt(req.query.from));
    }
    if (req.query.to) {
        clauses.push('created_at <= ?');
        params.push(toSafeInt(req.query.to));
    }

    const whereSql = clauses.length > 0 ? 'WHERE ' + clauses.join(' AND ') : '';

    // Get total count for pagination
    const countRes = dbGet(`SELECT COUNT(*) as total FROM audit_logs ${whereSql}`, params);
    const total = countRes ? countRes.total : 0;

    // Get paginated logs
    const logs = dbAll(
        `SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    res.json({
        logs,
        total,
        page,
        totalPages: Math.ceil(total / limit)
    });
}));

/**
 * Get list of unique actions for filter dropdown
 */
router.get('/actions', authMiddleware, requireRole(ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
    const actions = dbAll('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC');
    res.json(actions.map(a => a.action));
}));

module.exports = router;
