const router = require('express').Router();
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, saveDB, saveDBNow, dbTransaction } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { createSession, deleteSession, restoreSession, newQRSession } = require('../sessionManager');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const { emitToUserAndAdmins, emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } = require('../utils/socketRoomManager');

router.get('/', authMiddleware, (req, res) => {
    const sessions = dbAll('SELECT * FROM sessions ORDER BY created_at ASC');
    res.json(sessions);
});

router.get('/assigned', authMiddleware, (req, res) => {
    const { userId, role } = req.user;
    const { sessionId } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    // Status filter: 'open' (default), 'closed', or 'all' — enables Reopen feature
    const statusParam = (req.query.status || 'open').toLowerCase();

    let conditions = [];

    if (statusParam === 'open') {
        conditions.push("c.ticket_status = 'open'");
    } else if (statusParam === 'closed') {
        conditions.push("c.ticket_status = 'closed'");
    } else {
        conditions.push("1=1");
    }

    let params = [];

    if (role === 'agent') {
        conditions.push('c.assigned_to = ?');
        params.push(userId);
        if (sessionId && sessionId !== 'all') {
            conditions.push('c.session_id = ?');
            params.push(sessionId);
        }
    } else {
        if (sessionId && sessionId !== 'all') {
            conditions.push('c.session_id = ?');
            params.push(sessionId);
        }
    }

    const whereClause = 'WHERE ' + conditions.join(' AND ');

    const countRow = dbGet(
        `SELECT COUNT(*) as total FROM contacts c
         JOIN sessions s ON s.id = c.session_id
         ${whereClause}`,
        params
    );
    const total = countRow ? countRow.total : 0;

    const contacts = dbAll(
        `SELECT c.*, s.name as session_name FROM contacts c
         JOIN sessions s ON s.id = c.session_id
         ${whereClause}
         ORDER BY c.last_timestamp DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    res.json({
        data: contacts,
        meta: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1
        }
    });
});

router.post('/', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Session name is required' });
        }
        const sessionId = 'wa_' + crypto.randomBytes(6).toString('hex');
        console.log(`[API] Creating session: ${sessionId} (${name.trim()})`);

        res.json({ id: sessionId, name: name.trim(), status: 'scanning' });

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_added', targetType: 'session', targetLabel: name.trim(), ipAddress: req.ip || req.headers['x-forwarded-for'] });

        const io = req.app.get('io');
        createSession(sessionId, name.trim(), io).catch((err) => {
            console.error(`[API] Background session creation failed for ${sessionId}:`, err.message);
        });
    } catch (err) {
        console.error('Error creating session:', err);
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', authMiddleware, requireRole('super_admin'), (req, res) => {
    try {
        const target = dbGet('SELECT name FROM sessions WHERE id = ?', [req.params.id]);
        deleteSession(req.params.id);
        const io = req.app.get('io');
        if (io) emitGlobal(io, 'session-deleted', { sessionId: req.params.id });
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_deleted', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/:id/reconnect', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const io = req.app.get('io');
        const result = await restoreSession(req.params.id, io);
        const target = dbGet('SELECT name FROM sessions WHERE id = ?', [req.params.id]);
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_reconnected', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json(result);
    } catch (err) {
        console.error('Error reconnecting:', err);
        res.status(500).json({ error: err.message });
    }
});

router.post('/:id/new-qr', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const io = req.app.get('io');
        const result = await newQRSession(req.params.id, io);
        res.json(result);
    } catch (err) {
        console.error('Error generating new QR:', err);
        res.status(500).json({ error: err.message });
    }
});

const fs = require('fs');
const path = require('path');
const multer = require('multer');

const upload = multer({
    limits: { fileSize: 16 * 1024 * 1024 }, // 16MB
    fileFilter: (req, file, cb) => {
        const ext = file.originalname.split('.').pop().toLowerCase();
        const allowed = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'zip', 'mp3', 'ogg', 'm4a', 'wav', 'mp4', 'mov', 'avi'];
        if (allowed.includes(ext)) return cb(null, true);
        cb(new Error('Invalid file type.'));
    }
});

router.post('/:id/send-media', authMiddleware, upload.single('file'), async (req, res) => {
    try {
        const { id: sessionId } = req.params;
        const { jid, caption } = req.body;
        if (!jid) return res.status(400).json({ error: 'jid is required' });
        if (!req.file) return res.status(400).json({ error: 'File is required' });
        if (caption && caption.length > 1000) {
            return res.status(400).json({ error: 'Caption exceeds 1000 characters limit' });
        }
        if (req.file.originalname && req.file.originalname.length > 255) {
            return res.status(400).json({ error: 'Filename exceeds 255 characters limit' });
        }

        const { getSession } = require('../sessionManager');
        const sock = getSession(sessionId);
        if (!sock) return res.status(404).json({ error: 'Session not found' });

        const buffer = req.file.buffer;
        const mimetype = req.file.mimetype;
        const originalName = req.file.originalname;

        let sendOptions = {};
        if (mimetype.includes('image')) {
            sendOptions = { image: buffer, caption: caption || '' };
        } else if (mimetype.includes('video')) {
            sendOptions = { video: buffer, caption: caption || '' };
        } else if (mimetype.includes('audio')) {
            sendOptions = { audio: buffer, mimetype, ptt: false };
        } else {
            sendOptions = { document: buffer, mimetype, fileName: originalName, caption: caption || '' };
        }

        const result = await sock.sendMessage(jid, sendOptions);

        const timestamp = Math.floor(Date.now() / 1000);
        const messageId = result.key.id;

        const ext = originalName.split('.').pop().toLowerCase();
        let folder = 'documents';
        if (mimetype.includes('image')) folder = 'images';
        else if (mimetype.includes('video')) folder = 'video';
        else if (mimetype.includes('audio')) folder = 'audio';

        const uniqueFilename = `${sessionId}_${messageId}_${timestamp}.${ext}`;
        const filePath = path.join(__dirname, '..', 'media', folder, uniqueFilename);
        fs.writeFileSync(filePath, buffer);

        const media_url = `/media/${folder}/${uniqueFilename}`;
        const media_type = mimetype;
        const media_size = buffer.length;

        // Save DB
        dbRun(
            `INSERT OR IGNORE INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id, media_url, media_type, media_filename, media_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [sessionId, jid, 'me', caption || '[Media]', timestamp, 1, messageId, media_url, media_type, originalName, media_size]
        );

        // Update contacts
        dbRun(
            `INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(session_id, jid) DO UPDATE SET
                last_message = excluded.last_message,
                last_timestamp = excluded.last_timestamp`,
            [sessionId, jid, jid.split('@')[0], caption || '[Media]', timestamp]
        );
        saveDB();

        res.json({ messageId, timestamp, media_url, media_type, media_filename: originalName, media_size, is_from_me: 1, message_text: caption || '[Media]' });
    } catch (err) {
        console.error('Error sending media:', err.message);
        res.status(500).json({ error: err.message });
    }
});

router.patch('/:id/rename', authMiddleware, requireRole('super_admin'), (req, res) => {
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

router.get('/:id/contacts', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    const countRow = dbGet(
        'SELECT COUNT(*) as total FROM contacts WHERE session_id = ?',
        [req.params.id]
    );
    const total = countRow ? countRow.total : 0;

    const contacts = dbAll(
        'SELECT * FROM contacts WHERE session_id = ? ORDER BY last_timestamp DESC LIMIT ? OFFSET ?',
        [req.params.id, limit, offset]
    );

    res.json({
        data: contacts,
        meta: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1
        }
    });
});

router.get('/:id/contacts/:jid', authMiddleware, (req, res) => {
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

router.patch('/:sessionId/contacts/:jid/assign', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    const { sessionId, jid } = req.params;
    const { userId } = req.body;

    const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    let assignedUser = null;
    if (userId) {
        assignedUser = dbGet('SELECT id, name, role FROM users WHERE id = ?', [userId]);
        if (!assignedUser) return res.status(404).json({ error: 'User not found' });
    }

    const nowTs = userId ? Math.floor(Date.now() / 1000) : null;
    // If re-assigning from one agent to another, notify the OLD agent too
    const previousAssignee = contact.assigned_to;

    dbRun('UPDATE contacts SET assigned_to = ?, assigned_at = ?, ticket_status = ? WHERE session_id = ? AND jid = ?', [userId || null, nowTs, 'open', sessionId, jid]);
    saveDB();

    const updated = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    const io = req.app.get('io');
    if (io) {
        const assignPayload = {
            sessionId,
            jid,
            assignedTo: assignedUser ? { id: assignedUser.id, name: assignedUser.name } : null,
            fullContact: updated,
        };
        // Notify new agent + super admins
        if (assignedUser) {
            emitToUserAndAdmins(io, assignedUser.id, 'contact-assigned', assignPayload);
        } else {
            emitToSuperAdmins(io, 'contact-assigned', assignPayload);
        }
        // Notify old agent if different from new
        if (previousAssignee && previousAssignee !== userId) {
            emitToUserAndAdmins(io, previousAssignee, 'contact-assigned', assignPayload);
        }
    }

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'chat_assigned', targetType: 'contact', targetId: jid, targetLabel: contact.name, detail: `Assigned to: ${assignedUser ? assignedUser.name : 'Unassigned'}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

    res.json(updated);
});

router.post('/:sessionId/contacts/:jid/transfer', authMiddleware, (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const { userId: newUserId } = req.body;

        // BAC: Agent can only transfer their own tickets
        const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
        if (!contact) return res.status(404).json({ error: 'Contact not found' });
        if (req.user.role === 'agent' && contact.assigned_to !== req.user.userId) {
            return res.status(403).json({ error: 'You can only transfer tickets assigned to you' });
        }

        const assignedUser = dbGet('SELECT id, name, status FROM users WHERE id = ?', [newUserId]);
        if (!assignedUser) return res.status(404).json({ error: 'Agen tujuan tidak ditemukan' });

        if (assignedUser.status !== 'online') {
            return res.status(400).json({ error: 'AGENT_OFFLINE', message: 'Target agent is currently inactive.' });
        }

        let updatedContact = null;

        // Wrap transfer operations in transaction for data consistency
        dbTransaction(() => {
            // Update contacts (No last_message overwrite) — Reset assigned_at for SLA restart
            const transferTs = Math.floor(Date.now() / 1000);
            dbRun('UPDATE contacts SET assigned_to = ?, assigned_at = ?, unread_count = unread_count + 1 WHERE session_id = ? AND jid = ?', [newUserId, transferTs, sessionId, jid]);

            // Insert System Message
            const timestamp = Math.floor(Date.now() / 1000);
            const msgId = `sys_${Date.now()}`;
            const systemText = `🔄 Chat ditransfer dari ${req.user.name} kepada ${assignedUser.name}`;
            
            dbRun(
                'INSERT INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [sessionId, jid, 'SYSTEM', systemText, timestamp, 1, msgId]
            );

            // Fetch updated contact after transaction
            updatedContact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
        });

        saveDBNow();

        const io = req.app.get('io');
        if (io && updatedContact) {
            const assignPayload = { sessionId, jid, assignedTo: { id: assignedUser.id, name: assignedUser.name }, fullContact: updatedContact };
            const msgPayload = { sessionId, remoteJid: jid, sender: 'SYSTEM', messageText: `🔄 Chat ditransfer dari ${req.user.name} kepada ${assignedUser.name}`, timestamp: Math.floor(Date.now() / 1000), isFromMe: true };

            // Notify NEW agent (receiver) + super admins
            emitToUserAndAdmins(io, newUserId, 'contact-assigned', assignPayload);
            emitToUserAndAdmins(io, newUserId, 'new-message', msgPayload);

            // Notify OLD agent (sender) to remove from their list
            if (contact.assigned_to && contact.assigned_to !== newUserId) {
                emitToUserAndAdmins(io, contact.assigned_to, 'contact-assigned', assignPayload);
                emitToUserAndAdmins(io, contact.assigned_to, 'new-message', msgPayload);
            }
        }
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Transfer failed' });
    }
});

router.get('/:id/messages/:jid', authMiddleware, (req, res) => {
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

    dbRun(
        'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
        [req.params.id, req.params.jid]
    );
    const io = req.app.get('io');
    if (io) {
        // Scoped: notify the assigned agent + super admins
        const assignedContact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.id, req.params.jid]);
        emitToAssignedAndAdmins(io, assignedContact?.assigned_to, 'unread-update', {
            sessionId: req.params.id,
            remoteJid: req.params.jid,
            unreadCount: 0
        });
    }

    res.json(messages);
});

router.post('/:id/contacts/:jid/read', authMiddleware, (req, res) => {
    try {
        // BAC: Agent can only mark-as-read their own assigned contacts
        if (req.user.role === 'agent') {
            const contact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.id, req.params.jid]);
            if (!contact || contact.assigned_to !== req.user.userId) {
                return res.status(403).json({ error: 'Not assigned to you' });
            }
        }

        dbRun(
            'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
            [req.params.id, req.params.jid]
        );
        saveDB();

        const io = req.app.get('io');
        if (io) {
            // Scoped: notify the assigned agent + super admins
            emitToAssignedAndAdmins(io, contact?.assigned_to, 'unread-update', {
                sessionId: req.params.id,
                remoteJid: req.params.jid,
                unreadCount: 0
            });
        }

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/:sessionId/contacts/:jid/notes', authMiddleware, (req, res) => {
    try {
        // BAC: Agent can only read notes for their own assigned contacts
        if (req.user.role === 'agent') {
            const contact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.sessionId, req.params.jid]);
            if (!contact || contact.assigned_to !== req.user.userId) {
                return res.status(403).json({ error: 'Not assigned to you' });
            }
        }

        const notes = dbAll(
            'SELECT * FROM internal_notes WHERE session_id = ? AND contact_jid = ? ORDER BY created_at DESC',
            [req.params.sessionId, req.params.jid]
        );
        res.json(notes);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/:sessionId/contacts/:jid/notes', authMiddleware, (req, res) => {
    try {
        // BAC: Agent can only add notes to their own assigned contacts
        if (req.user.role === 'agent') {
            const contact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.sessionId, req.params.jid]);
            if (!contact || contact.assigned_to !== req.user.userId) {
                return res.status(403).json({ error: 'Not assigned to you' });
            }
        }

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

router.delete('/:sessionId/contacts/:jid/notes/:noteId', authMiddleware, (req, res) => {
    try {
        const note = dbGet('SELECT * FROM internal_notes WHERE id = ?', [req.params.noteId]);
        if (!note) return res.status(404).json({ error: 'Note not found' });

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

router.patch('/:sessionId/contacts/:jid/tag', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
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
        saveDB();

        const io = req.app.get('io');
        if (io) {
            // Scoped: notify assigned agent + super admins
            const tagContact = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [req.params.sessionId, req.params.jid]);
            emitToAssignedAndAdmins(io, tagContact?.assigned_to, 'contact-tagged', {
                sessionId: req.params.sessionId,
                jid: req.params.jid,
                tag: tag
            });
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: tag ? 'contact_tagged' : 'contact_untagged', targetType: 'contact', targetId: req.params.jid, detail: tag || 'untagged', ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ──────────── CLOSE TICKET ────────────
router.post('/:sessionId/contacts/:jid/close', authMiddleware, (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const decodedJid = decodeURIComponent(jid);
        const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, decodedJid]);
        if (!contact) return res.status(404).json({ error: 'Contact not found' });

        // BAC: Agent can only close their own ticket, Super Admin can close any
        if (req.user.role === 'agent' && contact.assigned_to !== req.user.userId) {
            return res.status(403).json({ error: 'You can only close tickets assigned to you' });
        }

        if (contact.ticket_status === 'closed') {
            return res.status(400).json({ error: 'Ticket is already closed' });
        }

        dbRun('UPDATE contacts SET ticket_status = ? WHERE session_id = ? AND jid = ?', ['closed', sessionId, decodedJid]);
        
        // System Message for History
        const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
        const sysText = `🚫 Tiket ditutup oleh ${req.user.name}`;
        const closeTs = Math.floor(Date.now() / 1000);
        dbRun(
            "INSERT INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [sessionId, decodedJid, 'system', sysText, closeTs, 0, sysMsgId]
        );
        
        saveDBNow();

        const io = req.app.get('io');
        if (io) {
            emitToAssignedAndAdmins(io, contact.assigned_to, 'ticket-closed', { sessionId, jid: decodedJid, closedBy: req.user.userId });
            emitToAssignedAndAdmins(io, contact.assigned_to, 'new-message', {
                sessionId, remoteJid: decodedJid, sender: 'system', messageText: sysText, timestamp: closeTs,
                isFromMe: false, messageId: sysMsgId, isGroup: false
            });
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'ticket_closed', targetType: 'contact', targetId: decodedJid, targetLabel: contact.name, ipAddress: req.ip || req.headers['x-forwarded-for'] });

        // Auto-Assign Loop: fill the freed slot with a pending ticket
        if (contact.assigned_to) {
            assignPendingContactsToAgent(contact.assigned_to, io);
        }

        res.json({ success: true, message: 'Ticket closed' });
    } catch (err) {
        console.error('Close ticket error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ──────────── REOPEN TICKET ────────────
router.post('/:sessionId/contacts/:jid/reopen', authMiddleware, (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const decodedJid = decodeURIComponent(jid);
        const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, decodedJid]);
        if (!contact) return res.status(404).json({ error: 'Contact not found' });

        // BAC: Agent can only reopen their own ticket, Super Admin can reopen any
        if (req.user.role === 'agent' && contact.assigned_to !== req.user.userId) {
            return res.status(403).json({ error: 'You can only reopen tickets assigned to you' });
        }

        if (contact.ticket_status === 'open') {
            return res.status(400).json({ error: 'Ticket is already open' });
        }

        const reopenTs = Math.floor(Date.now() / 1000);
        dbRun('UPDATE contacts SET ticket_status = ?, assigned_at = ? WHERE session_id = ? AND jid = ?', ['open', reopenTs, sessionId, decodedJid]);

        // System Message for History
        const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
        const sysText = `🔄 Tiket dibuka kembali secara manual oleh ${req.user.name}`;
        dbRun(
            "INSERT INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [sessionId, decodedJid, 'system', sysText, reopenTs, 0, sysMsgId]
        );

        saveDBNow();

        // Fetch updated contact for frontend
        const updated = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, decodedJid]);

        const io = req.app.get('io');
        if (io) {
            emitToAssignedAndAdmins(io, contact.assigned_to, 'ticket-reopened', { sessionId, jid: decodedJid, reopenedBy: req.user.userId, contact: updated });
            emitToAssignedAndAdmins(io, contact.assigned_to, 'new-message', {
                sessionId, remoteJid: decodedJid, sender: 'system', messageText: sysText, timestamp: reopenTs,
                isFromMe: false, messageId: sysMsgId, isGroup: false
            });
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'ticket_reopened', targetType: 'contact', targetId: decodedJid, targetLabel: contact.name, ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json({ success: true, message: 'Ticket reopened', contact: updated });
    } catch (err) {
        console.error('Reopen ticket error:', err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
