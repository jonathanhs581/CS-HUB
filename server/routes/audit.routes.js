const router = require('express').Router();
const { prisma } = require('../db');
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

    const whereClause = {};

    // Filter by action
    if (req.query.action && req.query.action !== 'Semua Aksi') {
        whereClause.action = req.query.action;
    }

    // Filter by user
    if (req.query.userId && req.query.userId !== 'Semua User') {
        whereClause.userId = req.query.userId;
    }

    // Filter by date range (UNIX timestamp)
    if (req.query.from || req.query.to) {
        whereClause.createdAt = {};
        if (req.query.from) whereClause.createdAt.gte = toSafeInt(req.query.from);
        if (req.query.to) whereClause.createdAt.lte = toSafeInt(req.query.to);
    }

    // Get total count for pagination
    const total = await prisma.auditLog.count({ where: whereClause });

    // Get paginated logs
    const logs = await prisma.auditLog.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset
    });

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
    const actions = await prisma.auditLog.findMany({
        select: { action: true },
        distinct: ['action'],
        orderBy: { action: 'asc' }
    });
    res.json(actions.map(a => a.action));
}));

module.exports = router;
