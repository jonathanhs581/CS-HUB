const router = require('express').Router();
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const asyncHandler = require('../utils/asyncHandler');
const { getClientIp } = require('../utils/requestHelpers');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { emitToSuperAdmins } = require('../utils/socketRoomManager');

/**
 * Get current user session info
 */
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, name: true, email: true, role: true, status: true }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
}));

/**
 * Patch user status (online/away/etc)
 */
router.patch('/status', authMiddleware, asyncHandler(async (req, res) => {
    const { status } = req.body;
    const allowed = Object.values(USER_STATUS);
    
    if (!status || !allowed.includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }

    const target = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { status: true }
    });
    const oldStatus = target ? target.status : USER_STATUS.OFFLINE;

    await prisma.user.update({
        where: { id: req.user.userId },
        data: { status }
    });

    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'user_status', detail: `${oldStatus} → ${status}`, ipAddress: getClientIp(req)
    }).catch(() => {});

    const user = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, name: true, email: true, role: true, status: true }
    });

    const io = req.app.get('io');
    
    if (io) {
        // Only super admins need to see agent status changes
        emitToSuperAdmins(io, 'user-status-update', { userId: user.id, name: user.name, status: user.status });
    }

    // Auto-assign logic for agents coming online (manual status toggle)
    if (status === USER_STATUS.ONLINE && user.role === ROLES.AGENT) {
        setImmediate(() => assignPendingContactsToAgent(req.user.userId, io));
    }

    res.json(user);
}));

module.exports = router;
