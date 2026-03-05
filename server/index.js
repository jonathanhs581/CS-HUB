const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const crypto = require('crypto');
const { initDB, dbRun, dbAll, dbGet, saveDB, saveDBNow } = require('./db');
const { createSession, sendMessage, deleteSession, restoreAllSessions, restoreSession, newQRSession } = require('./sessionManager');
const { generateToken, verifyToken, comparePassword } = require('./auth');
const authMiddleware = require('./middleware/authMiddleware');
const { requireRole } = require('./middleware/roleMiddleware');
const { logAudit } = require('./utils/auditLogger');
const { autoAssignContact, assignPendingContactsToAgent } = require('./utils/autoAssign');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: ['http://localhost:5173', 'http://localhost:3000'],
        methods: ['GET', 'POST'],
    },
});

app.use(cors());
app.use(express.json());

// ──────────── RATE LIMITING (in-memory) ────────────
const loginAttempts = new Map(); // email → { count, lockedUntil }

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
        entry.lockedUntil = now + 15 * 60 * 1000; // 15 min
        entry.count = 0;
    }
    loginAttempts.set(email, entry);
}

function clearAttempts(email) {
    loginAttempts.delete(email);
}

// ──────────── AUTH ROUTES ────────────

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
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

// POST /api/auth/logout
app.post('/api/auth/logout', authMiddleware, (req, res) => {
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'logout', ipAddress: req.ip || req.headers['x-forwarded-for'] });
    dbRun('UPDATE users SET status = ? WHERE id = ?', ['offline', req.user.userId]);
    saveDB();
    res.json({ success: true });
});

// GET /api/auth/me
app.get('/api/auth/me', authMiddleware, (req, res) => {
    const user = dbGet('SELECT id, name, email, role, status FROM users WHERE id = ?', [req.user.userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

// ──────────── USER MANAGEMENT (super_admin only) ────────────
const { hashPassword } = require('./auth');

// GET /api/users
app.get('/api/users', authMiddleware, requireRole('super_admin'), (req, res) => {
    const users = dbAll('SELECT id, name, email, role, status, created_at FROM users ORDER BY created_at ASC');
    res.json(users);
});

// POST /api/users
app.post('/api/users', authMiddleware, requireRole('super_admin'), async (req, res) => {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password || !role) {
        return res.status(400).json({ error: 'All fields are required' });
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
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_created', targetType: 'user', targetId: id, targetLabel: name.trim(), ipAddress: req.ip || req.headers['x-forwarded-for'] });
    const user = dbGet('SELECT id, name, email, role, status, created_at FROM users WHERE id = ?', [id]);
    res.json(user);
});

// PATCH /api/users/:id
app.patch('/api/users/:id', authMiddleware, requireRole('super_admin'), async (req, res) => {
    const { id } = req.params;
    const { name, email, role, password } = req.body;

    const target = dbGet('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'User not found' });

    // Cannot change own role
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

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_updated', targetType: 'user', targetId: id, targetLabel: target.name, detail: changedKeys.join(', '), ipAddress: req.ip || req.headers['x-forwarded-for'] });

    const user = dbGet('SELECT id, name, email, role, status, created_at FROM users WHERE id = ?', [id]);
    res.json(user);
});

// DELETE /api/users/:id
app.delete('/api/users/:id', authMiddleware, requireRole('super_admin'), (req, res) => {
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
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_deleted', targetType: 'user', targetId: id, targetLabel: target.name, ipAddress: req.ip || req.headers['x-forwarded-for'] });
    res.json({ success: true });
});

// PATCH /api/auth/status
app.patch('/api/auth/status', authMiddleware, (req, res) => {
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
    io.emit('user-status-update', { userId: user.id, name: user.name, status: user.status });

    // If agent just came online, try to assign pending unassigned contacts
    if (status === 'online' && user.role === 'agent') {
        setImmediate(() => assignPendingContactsToAgent(req.user.userId, io));
    }

    res.json(user);
});

// ──────────── REST API (Protected) ────────────

// List all sessions (all roles: agents need the list to know which session they belong to)
app.get('/api/sessions', authMiddleware, (req, res) => {
    const sessions = dbAll('SELECT * FROM sessions ORDER BY created_at ASC');
    res.json(sessions);
});

// GET /api/sessions/assigned — agent sees only assigned contacts; supervisor/admin sees all
app.get('/api/sessions/assigned', authMiddleware, (req, res) => {
    const { userId, role } = req.user;
    const { sessionId } = req.query; // optional — filter by specific session

    let contacts;
    if (role === 'agent') {
        if (sessionId) {
            // Agent, session-scoped: only contacts assigned to them in this session
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 WHERE c.assigned_to = ? AND c.session_id = ?
                 ORDER BY c.last_timestamp DESC`,
                [userId, sessionId]
            );
        } else {
            // Agent, all sessions (used for notification counts etc.)
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 WHERE c.assigned_to = ?
                 ORDER BY c.last_timestamp DESC`,
                [userId]
            );
        }
    } else {
        // Admin/supervisor: see all contacts (optionally filtered by session)
        if (sessionId) {
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 WHERE c.session_id = ?
                 ORDER BY c.last_timestamp DESC`,
                [sessionId]
            );
        } else {
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 ORDER BY c.last_timestamp DESC`
            );
        }
    }
    res.json(contacts);
});

// Create a new session (super_admin only)
app.post('/api/sessions', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Session name is required' });
        }
        const sessionId = 'wa_' + crypto.randomBytes(6).toString('hex');
        console.log(`[API] Creating session: ${sessionId} (${name.trim()})`);

        // Respond IMMEDIATELY so client gets the sessionId BEFORE any QR arrives
        res.json({ id: sessionId, name: name.trim(), status: 'scanning' });

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_added', targetType: 'session', targetLabel: name.trim(), ipAddress: req.ip || req.headers['x-forwarded-for'] });

        // Start Baileys session in the background (fire-and-forget)
        createSession(sessionId, name.trim(), io).catch((err) => {
            console.error(`[API] Background session creation failed for ${sessionId}:`, err.message);
        });
    } catch (err) {
        console.error('Error creating session:', err);
        res.status(500).json({ error: err.message });
    }
});

// Delete a session (super_admin only)
app.delete('/api/sessions/:id', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const target = dbGet('SELECT name FROM sessions WHERE id = ?', [req.params.id]);
        deleteSession(req.params.id);
        io.emit('session-deleted', { sessionId: req.params.id });
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_deleted', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Reconnect an existing session
app.post('/api/sessions/:id/reconnect', authMiddleware, async (req, res) => {
    try {
        const result = await restoreSession(req.params.id, io);
        const target = dbGet('SELECT name FROM sessions WHERE id = ?', [req.params.id]);
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_reconnected', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json(result);
    } catch (err) {
        console.error('Error reconnecting:', err);
        res.status(500).json({ error: err.message });
    }
});

// Generate a new QR for a session (clears auth, forces re-scan)
app.post('/api/sessions/:id/new-qr', authMiddleware, async (req, res) => {
    try {
        const result = await newQRSession(req.params.id, io);
        res.json(result);
    } catch (err) {
        console.error('Error generating new QR:', err);
        res.status(500).json({ error: err.message });
    }
});

// Rename a session (super_admin only)
app.patch('/api/sessions/:id/rename', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Name is required' });
        }
        dbRun('UPDATE sessions SET name = ? WHERE id = ?', [name.trim(), req.params.id]);
        saveDBNow();
        res.json({ success: true, name: name.trim() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get contacts for a session (super_admin + supervisor; agents use /assigned)
app.get('/api/sessions/:id/contacts', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    const contacts = dbAll(
        'SELECT * FROM contacts WHERE session_id = ? ORDER BY last_timestamp DESC',
        [req.params.id]
    );
    res.json(contacts);
});

// Get a single contact — all roles (agent check: must be assigned to them)
app.get('/api/sessions/:id/contacts/:jid', authMiddleware, (req, res) => {
    const contact = dbGet(
        'SELECT * FROM contacts WHERE session_id = ? AND jid = ?',
        [req.params.id, decodeURIComponent(req.params.jid)]
    );
    if (!contact) return res.status(404).json({ error: 'Contact not found' });
    if (req.user.role === 'agent' && contact.assigned_to !== req.user.userId) {
        return res.status(403).json({ error: 'Not assigned to you' });
    }
    res.json(contact);
});

// Assign contact to agent (super_admin + supervisor)
app.patch('/api/sessions/:sessionId/contacts/:jid/assign', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    const { sessionId, jid } = req.params;
    const { userId } = req.body;

    const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    let assignedUser = null;
    if (userId) {
        assignedUser = dbGet('SELECT id, name, role FROM users WHERE id = ?', [userId]);
        if (!assignedUser) return res.status(404).json({ error: 'User not found' });
    }

    dbRun('UPDATE contacts SET assigned_to = ? WHERE session_id = ? AND jid = ?', [userId || null, sessionId, jid]);
    saveDB();

    const updated = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    io.emit('contact-assigned', {
        sessionId,
        jid,
        assignedTo: assignedUser ? { id: assignedUser.id, name: assignedUser.name } : null,
    });

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'chat_assigned', targetType: 'contact', targetId: jid, targetLabel: contact.name, detail: `Assigned to: ${assignedUser ? assignedUser.name : 'Unassigned'}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

    res.json(updated);
});

// Get messages for a contact in a session (paginated, latest 200) (super_admin + supervisor + assigned agent)
app.get('/api/sessions/:id/messages/:jid', authMiddleware, (req, res) => {
    // Agents can only view messages for contacts assigned to them
    if (req.user.role === 'agent') {
        const contact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.id, req.params.jid]);
        if (!contact || contact.assigned_to !== req.user.userId) {
            return res.status(403).json({ error: 'You are not assigned to this contact' });
        }
    }
    const limit = parseInt(req.query.limit) || 200;
    const before = parseInt(req.query.before) || 0;

    let sql, params;
    if (before > 0) {
        sql = 'SELECT * FROM messages WHERE session_id = ? AND remote_jid = ? AND timestamp < ? ORDER BY timestamp DESC LIMIT ?';
        params = [req.params.id, req.params.jid, before, limit];
    } else {
        sql = 'SELECT * FROM messages WHERE session_id = ? AND remote_jid = ? ORDER BY timestamp DESC LIMIT ?';
        params = [req.params.id, req.params.jid, limit];
    }

    const messages = dbAll(sql, params).reverse();

    // Reset unread count and notify frontend
    dbRun(
        'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
        [req.params.id, req.params.jid]
    );
    io.emit('unread-update', {
        sessionId: req.params.id,
        remoteJid: req.params.jid,
        unreadCount: 0
    });

    res.json(messages);
});

// Mark a contact as read
app.post('/api/sessions/:id/contacts/:jid/read', authMiddleware, (req, res) => {
    try {
        dbRun(
            'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
            [req.params.id, req.params.jid]
        );
        saveDB();

        io.emit('unread-update', {
            sessionId: req.params.id,
            remoteJid: req.params.jid,
            unreadCount: 0
        });

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ──────────── SYSTEM SETTINGS ────────────

app.get('/api/settings', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const rows = dbAll('SELECT key, value FROM system_settings');
        const result = {};
        for (const row of rows) {
            result[row.key] = row.key === 'auto_assign_enabled' ? row.value === 'true' : Number(row.value);
        }
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/settings', authMiddleware, requireRole('super_admin'), (req, res) => {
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
        saveDB();
        const rows = dbAll('SELECT key, value FROM system_settings');
        const result = {};
        for (const row of rows) {
            result[row.key] = row.key === 'auto_assign_enabled' ? row.value === 'true' : Number(row.value);
        }
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/agents/workload', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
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

// ──────────── CANNED RESPONSES ────────────

// GET /api/canned-responses — all roles
app.get('/api/canned-responses', authMiddleware, (req, res) => {
    try {
        const { sessionId } = req.query;
        let rows;
        if (sessionId) {
            // Return global (null) + session-specific
            rows = dbAll(
                `SELECT * FROM canned_responses WHERE session_id IS NULL OR session_id = ? ORDER BY category ASC, title ASC`,
                [sessionId]
            );
        } else {
            rows = dbAll(`SELECT * FROM canned_responses ORDER BY category ASC, title ASC`);
        }
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/canned-responses — supervisor + super_admin
app.post('/api/canned-responses', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const { title, shortcut, content, category = 'umum', session_id = null } = req.body;
        if (!title?.trim() || !shortcut?.trim() || !content?.trim()) {
            return res.status(400).json({ error: 'title, shortcut, and content are required' });
        }
        if (!shortcut.startsWith('/')) {
            return res.status(400).json({ error: 'Shortcut must start with /' });
        }
        if (content.length > 1000) {
            return res.status(400).json({ error: 'Content exceeds 1000 character limit' });
        }
        const existing = dbGet('SELECT id FROM canned_responses WHERE shortcut = ?', [shortcut.trim()]);
        if (existing) return res.status(409).json({ error: 'Shortcut already taken' });

        const id = crypto.randomUUID();
        const now = Date.now();
        dbRun(
            'INSERT INTO canned_responses (id, session_id, title, shortcut, content, category, created_by_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, session_id || null, title.trim(), shortcut.trim(), content.trim(), category, req.user.userId, req.user.name, now]
        );
        saveDB();
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'knowledge_base_added', targetType: 'canned_response', targetLabel: shortcut.trim(), ipAddress: req.ip || req.headers['x-forwarded-for'] });
        const created = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        res.json(created);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/canned-responses/:id — supervisor + super_admin
app.patch('/api/canned-responses/:id', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const { id } = req.params;
        const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        if (!target) return res.status(404).json({ error: 'Canned response not found' });

        const { title, shortcut, content, category } = req.body;
        if (shortcut && !shortcut.startsWith('/')) {
            return res.status(400).json({ error: 'Shortcut must start with /' });
        }
        if (shortcut && shortcut !== target.shortcut) {
            const dup = dbGet('SELECT id FROM canned_responses WHERE shortcut = ? AND id != ?', [shortcut.trim(), id]);
            if (dup) return res.status(409).json({ error: 'Shortcut already taken' });
        }
        if (content && content.length > 1000) {
            return res.status(400).json({ error: 'Content exceeds 1000 character limit' });
        }

        const updates = [];
        const params = [];
        if (title) { updates.push('title = ?'); params.push(title.trim()); }
        if (shortcut) { updates.push('shortcut = ?'); params.push(shortcut.trim()); }
        if (content) { updates.push('content = ?'); params.push(content.trim()); }
        if (category) { updates.push('category = ?'); params.push(category); }

        if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

        params.push(id);
        dbRun(`UPDATE canned_responses SET ${updates.join(', ')} WHERE id = ?`, params);
        saveDB();
        const updated = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/canned-responses/:id — supervisor + super_admin
app.delete('/api/canned-responses/:id', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [req.params.id]);
        if (!target) return res.status(404).json({ error: 'Canned response not found' });
        dbRun('DELETE FROM canned_responses WHERE id = ?', [req.params.id]);
        saveDB();
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'knowledge_base_deleted', targetType: 'canned_response', targetLabel: target.shortcut, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ──────────── AUDIT LOGS ────────────

app.get('/api/audit-logs', authMiddleware, requireRole('super_admin'), (req, res) => {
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

app.get('/api/audit-logs/actions', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const actions = dbAll('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC');
        res.json(actions.map(a => a.action));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ──────────── INTERNAL NOTES & TAGS ────────────

// Get internal notes for a contact
app.get('/api/sessions/:sessionId/contacts/:jid/notes', authMiddleware, (req, res) => {
    try {
        const notes = dbAll(
            'SELECT * FROM internal_notes WHERE session_id = ? AND contact_jid = ? ORDER BY created_at DESC',
            [req.params.sessionId, req.params.jid]
        );
        res.json(notes);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Add an internal note
app.post('/api/sessions/:sessionId/contacts/:jid/notes', authMiddleware, (req, res) => {
    try {
        const { note } = req.body;
        if (!note || note.trim().length === 0) {
            return res.status(400).json({ error: 'Note cannot be empty' });
        }
        if (note.length > 1000) {
            return res.status(400).json({ error: 'Note exceeds 1000 characters limit' });
        }

        const noteId = crypto.randomUUID();
        const createdAt = Date.now();
        const createdById = req.user.userId;
        const createdByName = req.user.name;

        dbRun(
            'INSERT INTO internal_notes (id, session_id, contact_jid, note, created_by_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [noteId, req.params.sessionId, req.params.jid, note.trim(), createdById, createdByName, createdAt]
        );
        saveDBNow();

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'note_added', targetType: 'contact', targetId: req.params.jid, detail: note.trim().substring(0, 50), ipAddress: req.ip || req.headers['x-forwarded-for'] });

        const createdNote = dbGet('SELECT * FROM internal_notes WHERE id = ?', [noteId]);
        res.json(createdNote);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Delete an internal note
app.delete('/api/sessions/:sessionId/contacts/:jid/notes/:noteId', authMiddleware, (req, res) => {
    try {
        const note = dbGet('SELECT * FROM internal_notes WHERE id = ?', [req.params.noteId]);
        if (!note) return res.status(404).json({ error: 'Note not found' });

        // Only creator OR super_admin can delete
        if (note.created_by_id !== req.user.userId && req.user.role !== 'super_admin') {
            return res.status(403).json({ error: 'Forbidden. You do not have permission to delete this note.' });
        }

        dbRun('DELETE FROM internal_notes WHERE id = ?', [req.params.noteId]);
        saveDBNow();
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'note_deleted', targetType: 'contact', targetId: req.params.jid, detail: note.note.substring(0, 50), ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Update chat tag (super_admin + supervisor only)
app.patch('/api/sessions/:sessionId/contacts/:jid/tag', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const { tag } = req.body;

        const validTags = ['billing', 'teknis', 'komplain', 'refund', 'umum', 'urgent', null];
        if (tag !== undefined && !validTags.includes(tag)) {
            return res.status(400).json({ error: 'Invalid tag value' });
        }

        dbRun(
            'UPDATE contacts SET tag = ? WHERE session_id = ? AND jid = ?',
            [tag, req.params.sessionId, req.params.jid]
        );
        saveDB(); // Save on next cycle is fine

        io.emit('contact-tagged', {
            sessionId: req.params.sessionId,
            jid: req.params.jid,
            tag: tag
        });

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: tag ? 'contact_tagged' : 'contact_untagged', targetType: 'contact', targetId: req.params.jid, detail: tag || 'untagged', ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// ──────────── SOCKET.IO ────────────

// JWT authentication middleware for Socket.IO
io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Unauthorized'));
    try {
        const payload = verifyToken(token);
        // Enrich with name from DB (same as authMiddleware)
        const userRow = dbGet('SELECT name FROM users WHERE id = ?', [payload.userId]);
        socket.user = {
            userId: payload.userId,
            role: payload.role,
            name: userRow?.name || 'Unknown',
        };
        next();
    } catch {
        next(new Error('Unauthorized'));
    }
});

io.on('connection', (socket) => {
    console.log(`Client connected: ${socket.id} (user: ${socket.user?.userId})`);

    socket.on('send-message', async ({ sessionId, jid, text }) => {
        console.log(`[socket] send-message from ${socket.id}: sessionId=${sessionId}, jid=${jid}, textLength=${text?.length}`);
        try {
            const result = await sendMessage(sessionId, jid, text);
            console.log(`[send-message] ✅ Sent! messageId=${result.messageId}`);
            logAudit({ userId: socket.user.userId, userName: socket.user.name, userRole: socket.user.role, action: 'message_sent', targetType: 'contact', targetId: jid, detail: (text || '').substring(0, 50), ipAddress: socket.handshake.address });
            socket.emit('message-sent', {
                sessionId,
                remoteJid: jid,
                messageText: text,
                timestamp: result.timestamp,
                messageId: result.messageId,
                isFromMe: true,
            });
        } catch (err) {
            console.error(`[send-message] ❌ Error:`, err.message);
            socket.emit('message-error', { error: err.message });
        }
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

// ──────────── START ────────────

const PORT = process.env.PORT || 3001;

async function start() {
    await initDB();
    server.listen(PORT, async () => {
        console.log(`\n🚀 WA Dashboard server running on http://localhost:${PORT}\n`);
        await restoreAllSessions(io);
    });
}

start().catch(console.error);
