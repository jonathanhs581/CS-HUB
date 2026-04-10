const router = require('express').Router();
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, saveDB } = require('../db');
const { hashPassword } = require('../auth');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');

router.get('/', authMiddleware, requireRole('super_admin'), (req, res) => {
    const users = dbAll('SELECT id, name, email, role, status, created_at FROM users ORDER BY created_at ASC');
    res.json(users);
});

router.get('/agents', authMiddleware, requireRole('super_admin', 'supervisor', 'agent'), (req, res) => {
    const agents = dbAll("SELECT id, name, status FROM users WHERE role = 'agent' ORDER BY name ASC");
    res.json(agents);
});

router.post('/', authMiddleware, requireRole('super_admin'), async (req, res) => {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password || !role) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    const validRoles = ['super_admin', 'supervisor', 'agent'];
    if (!validRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }
    const existing = dbGet('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing) {
        return res.status(409).json({ error: 'Email already taken' });
    }
    const id = 'user_' + crypto.randomBytes(6).toString('hex');
    const hash = await hashPassword(password);
    const now = Math.floor(Date.now() / 1000);
    dbRun(
        'INSERT INTO users (id, name, email, password_hash, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, name.trim(), email.toLowerCase().trim(), hash, role, 'offline', now]
    );
    saveDB();
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_created', targetType: 'user', targetId: id, targetLabel: name.trim(), ipAddress: req.headers['x-forwarded-for'] || req.ip });
    const user = dbGet('SELECT id, name, email, role, status, created_at FROM users WHERE id = ?', [id]);
    res.json(user);
});

router.patch('/:id', authMiddleware, requireRole('super_admin'), async (req, res) => {
    const { id } = req.params;
    const { name, email, role, password } = req.body;

    const target = dbGet('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (role && id === req.user.userId) {
        return res.status(400).json({ error: 'Cannot change your own role' });
    }

    const validRoles = ['super_admin', 'supervisor', 'agent'];
    if (role && !validRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }

    if (email && email.toLowerCase().trim() !== target.email) {
        const dup = dbGet('SELECT id FROM users WHERE email = ? AND id != ?', [email.toLowerCase().trim(), id]);
        if (dup) return res.status(409).json({ error: 'Email already taken' });
    }

    const updates = [];
    const params = [];
    if (name) { updates.push('name = ?'); params.push(name.trim()); }
    if (email) { updates.push('email = ?'); params.push(email.toLowerCase().trim()); }
    if (role) { updates.push('role = ?'); params.push(role); }
    if (password) {
        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }
        const hash = await hashPassword(password);
        updates.push('password_hash = ?');
        params.push(hash);
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    params.push(id);
    dbRun(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDB();

    const changedKeys = [];
    if (name) changedKeys.push('name');
    if (email) changedKeys.push('email');
    if (role) changedKeys.push('role');
    if (password) changedKeys.push('password');

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_updated', targetType: 'user', targetId: id, targetLabel: target.name, detail: changedKeys.join(', '), ipAddress: req.headers['x-forwarded-for'] || req.ip });

    const user = dbGet('SELECT id, name, email, role, status, created_at FROM users WHERE id = ?', [id]);
    res.json(user);
});

router.delete('/:id', authMiddleware, requireRole('super_admin'), (req, res) => {
    const { id } = req.params;
    if (id === req.user.userId) {
        return res.status(400).json({ error: 'Cannot delete your own account' });
    }
    const target = dbGet('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (target.role === 'super_admin') {
        const superAdminCount = dbAll("SELECT id FROM users WHERE role = 'super_admin'").length;
        if (superAdminCount <= 1) {
            return res.status(400).json({ error: 'Cannot delete the last super admin' });
        }
    }

    dbRun('DELETE FROM users WHERE id = ?', [id]);
    saveDB();
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_deleted', targetType: 'user', targetId: id, targetLabel: target.name, ipAddress: req.headers['x-forwarded-for'] || req.ip });
    res.json({ success: true });
});

module.exports = router;
