const router = require('express').Router();
const { dbGet, dbRun, saveDB } = require('../db');
const { generateToken, comparePassword } = require('../auth');
const authMiddleware = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const asyncHandler = require('../utils/asyncHandler');
const { loginRateLimiter, recordFailedAttempt, clearAttempts } = require('../middleware/rateLimiter');
const { getClientIp, maskEmail } = require('../utils/requestHelpers');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { emitToSuperAdmins } = require('../utils/socketRoomManager');

/**
 * Login handler with persistent rate limiting
 */
router.post('/login', loginRateLimiter, asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const ipAddress = getClientIp(req);

    const user = dbGet('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    
    // Check user existence and password
    if (!user || !(await comparePassword(password, user.password_hash))) {
        recordFailedAttempt(cleanEmail);
        const masked = maskEmail(cleanEmail);
        logAudit({
            userId: 'unknown', userName: 'unknown', userRole: 'unknown',
            action: 'login_failed', detail: `Email: ${masked}`, ipAddress
        });
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Success: Clear attempts and update status
    clearAttempts(cleanEmail);
    dbRun('UPDATE users SET status = ? WHERE id = ?', [USER_STATUS.ONLINE, user.id]);
    saveDB();

    logAudit({
        userId: user.id, userName: user.name, userRole: user.role,
        action: 'login', detail: 'Login berhasil', ipAddress
    });

    const token = generateToken(user.id, user.role);
    return res.json({
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role, status: USER_STATUS.ONLINE },
    });
}));

/**
 * Logout handler
 */
router.post('/logout', authMiddleware, asyncHandler(async (req, res) => {
    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'logout', ipAddress: getClientIp(req)
    });
    
    dbRun('UPDATE users SET status = ? WHERE id = ?', [USER_STATUS.OFFLINE, req.user.userId]);
    saveDB();
    
    res.json({ success: true });
}));

/**
 * Get current user session info
 */
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
    const user = dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.user.userId]);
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

    const target = dbGet('SELECT status FROM users WHERE id = ?', [req.user.userId]);
    const oldStatus = target ? target.status : USER_STATUS.OFFLINE;

    dbRun('UPDATE users SET status = ? WHERE id = ?', [status, req.user.userId]);
    saveDB();

    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'user_status', detail: `${oldStatus} → ${status}`, ipAddress: getClientIp(req)
    });

    const user = dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.user.userId]);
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
