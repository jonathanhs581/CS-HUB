const router = require('express').Router();
const { dbGet, dbRun, saveDB } = require('../db');
const { generateToken, comparePassword } = require('../auth');
const authMiddleware = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');

// Rate limiting state
const loginAttempts = new Map();

function checkRateLimit(email) {
    const now = Date.now();
    const entry = loginAttempts.get(email) || { count: 0, lockedUntil: 0 };
    if (entry.lockedUntil > now) {
        const remaining = Math.ceil((entry.lockedUntil - now) / 1000 / 60);
        return { locked: true, remaining };
    }
    return { locked: false };
}

function recordFailedAttempt(email) {
    const now = Date.now();
    const entry = loginAttempts.get(email) || { count: 0, lockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= 5) {
        entry.lockedUntil = now + 15 * 60 * 1000;
        entry.count = 0;
    }
    loginAttempts.set(email, entry);
}

function clearAttempts(email) {
    loginAttempts.delete(email);
}

router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const rl = checkRateLimit(email);
    if (rl.locked) {
        return res.status(429).json({ error: `Too many failed attempts. Try again in ${rl.remaining} minute(s).` });
    }

    const user = dbGet('SELECT * FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (!user) {
        recordFailedAttempt(email);
        logAudit({ userId: 'unknown', userName: 'unknown', userRole: 'unknown', action: 'login_failed', detail: 'Email: ' + email, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    const valid = await comparePassword(password, user.password_hash);
    if (!valid) {
        recordFailedAttempt(email);
        logAudit({ userId: 'unknown', userName: 'unknown', userRole: 'unknown', action: 'login_failed', detail: 'Email: ' + email, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    clearAttempts(email);
    dbRun('UPDATE users SET status = ? WHERE id = ?', ['online', user.id]);
    saveDB();

    logAudit({ userId: user.id, userName: user.name, userRole: user.role, action: 'login', detail: 'Login berhasil', ipAddress: req.ip || req.headers['x-forwarded-for'] });

    const token = generateToken(user.id, user.role);
    return res.json({
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role, status: 'online' },
    });
});

router.post('/logout', authMiddleware, (req, res) => {
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'logout', ipAddress: req.ip || req.headers['x-forwarded-for'] });
    dbRun('UPDATE users SET status = ? WHERE id = ?', ['offline', req.user.userId]);
    saveDB();
    res.json({ success: true });
});

router.get('/me', authMiddleware, (req, res) => {
    const user = dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.user.userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

router.patch('/status', authMiddleware, (req, res) => {
    const { status } = req.body;
    const allowed = ['online', 'away', 'lunch', 'dinner', 'offline'];
    if (!status || !allowed.includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }
    const target = dbGet('SELECT status FROM users WHERE id = ?', [req.user.userId]);
    const oldStatus = target ? target.status : 'offline';

    dbRun('UPDATE users SET status = ? WHERE id = ?', [status, req.user.userId]);
    saveDB();

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'status_changed', detail: `${oldStatus} → ${status}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

    const user = dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.user.userId]);
    const io = req.app.get('io');
    if (io) {
        io.emit('user-status-update', { userId: user.id, name: user.name, status: user.status });
    }

    if (status === 'online' && user.role === 'agent') {
        setImmediate(() => assignPendingContactsToAgent(req.user.userId, io));
    }

    res.json(user);
});

module.exports = router;
