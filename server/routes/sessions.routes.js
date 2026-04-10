const router = require('express').Router();
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, saveDB, saveDBNow } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { createSession, deleteSession, restoreSession, newQRSession } = require('../sessionManager');

router.get('/', authMiddleware, (req, res) => {
    const sessions = dbAll('SELECT * FROM sessions ORDER BY created_at ASC');
    res.json(sessions);
});

router.get('/assigned', authMiddleware, (req, res) => {
    const { userId, role } = req.user;
    const { sessionId } = req.query;

    let contacts;
    if (role === 'agent') {
        if (sessionId) {
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 WHERE c.assigned_to = ? AND c.session_id = ?
                 ORDER BY c.last_timestamp DESC`,
                [userId, sessionId]
            );
        } else {
            contacts = dbAll(
                `SELECT c.*, s.name as session_name FROM contacts c
                 JOIN sessions s ON s.id = c.session_id
                 WHERE c.assigned_to = ?
                 ORDER BY c.last_timestamp DESC`,
                [userId]
            );
        }
    } else {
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
        if (io) io.emit('session-deleted', { sessionId: req.params.id });
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_deleted', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/:id/reconnect', authMiddleware, async (req, res) => {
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

router.post('/:id/new-qr', authMiddleware, async (req, res) => {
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
    const contacts = dbAll(
        'SELECT * FROM contacts WHERE session_id = ? ORDER BY last_timestamp DESC',
        [req.params.id]
    );
    res.json(contacts);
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

    dbRun('UPDATE contacts SET assigned_to = ? WHERE session_id = ? AND jid = ?', [userId || null, sessionId, jid]);
    saveDB();

    const updated = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    const io = req.app.get('io');
    if (io) {
        io.emit('contact-assigned', {
            sessionId,
            jid,
            assignedTo: assignedUser ? { id: assignedUser.id, name: assignedUser.name } : null,
        });
    }

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'chat_assigned', targetType: 'contact', targetId: jid, targetLabel: contact.name, detail: `Assigned to: ${assignedUser ? assignedUser.name : 'Unassigned'}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

    res.json(updated);
});

router.post('/:sessionId/contacts/:jid/transfer', authMiddleware, (req, res) => {
    const { sessionId, jid } = req.params;
    const { userId: newUserId } = req.body;

    const contact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    // agents can only transfer contacts they currently own
    if (req.user.role === 'agent' && contact.assigned_to !== req.user.userId) {
        return res.status(403).json({ error: 'Not assigned to you' });
    }

    if (!newUserId) return res.status(400).json({ error: 'New user ID is required' });

    const assignedUser = dbGet('SELECT id, name, role FROM users WHERE id = ?', [newUserId]);
    if (!assignedUser) return res.status(404).json({ error: 'Target user not found' });

    dbRun('UPDATE contacts SET assigned_to = ? WHERE session_id = ? AND jid = ?', [newUserId, sessionId, jid]);
    saveDB();

    const updated = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, jid]);
    const io = req.app.get('io');
    if (io) {
        io.emit('contact-assigned', {
            sessionId,
            jid,
            assignedTo: { id: assignedUser.id, name: assignedUser.name },
            transferredBy: req.user.userId
        });
    }

    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'chat_transferred', targetType: 'contact', targetId: jid, targetLabel: contact.name, detail: `Transferred to: ${assignedUser.name}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

    res.json(updated);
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
        io.emit('unread-update', {
            sessionId: req.params.id,
            remoteJid: req.params.jid,
            unreadCount: 0
        });
    }

    res.json(messages);
});

router.post('/:id/contacts/:jid/read', authMiddleware, (req, res) => {
    try {
        dbRun(
            'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
            [req.params.id, req.params.jid]
        );
        saveDB();

        const io = req.app.get('io');
        if (io) {
            io.emit('unread-update', {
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
            io.emit('contact-tagged', {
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

module.exports = router;
