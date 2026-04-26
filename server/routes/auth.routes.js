const router = require('express').Router();
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const asyncHandler = require('../utils/asyncHandler');
const { getClientIp } = require('../utils/requestHelpers');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { emitToUserAndAdmins } = require('../utils/socketRoomManager');
const { USER_SELECT } = require('../middleware/authMiddleware');

router.get('/me', authMiddleware, asyncHandler(async (req, res) => {

    const [user, latestStateLog] = await Promise.all([
        prisma.user.findUnique({
            where: { id: req.user.userId },
            select: USER_SELECT,
        }),
        prisma.agentStateLog.findFirst({
            where: { userId: req.user.userId },
            orderBy: { changedAt: 'desc' },
            select: { changedAt: true },
        }),
    ]);
    

    if (!user) {
        return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
        ...user,
        statusChangedAt: latestStateLog?.changedAt || null,
    });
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

    const changedAt = Math.floor(Date.now() / 1000);

    await prisma.user.update({
        where: { id: req.user.userId },
        data: { status }
    });

    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'user_status', detail: `${oldStatus} → ${status}`, ipAddress: getClientIp(req)
    }).catch(() => {});

    // Log state transition for dashboard analytics
    prisma.agentStateLog.create({
        data: { userId: req.user.userId, state: status, changedAt }
    }).catch(() => {});

    const user = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, clerkUserId: true, name: true, email: true, role: true, status: true }
    });

    const io = req.app.get('io');
    
    if (io) {
        emitToUserAndAdmins(io, user.id, 'user-status-update', {
            changedAt,
            name: user.name,
            status: user.status,
            userId: user.id,
        });
    }

    // Auto-assign logic for agents coming online (manual status toggle)
    if (status === USER_STATUS.ONLINE && user.role === ROLES.AGENT) {
        setImmediate(() => assignPendingContactsToAgent(req.user.userId, io));
    }

    res.json({
        ...user,
        statusChangedAt: changedAt,
    });
}));

module.exports = router;
