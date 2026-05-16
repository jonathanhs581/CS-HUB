const router = require('express').Router();
const { mapContact, mapMessage, mapTicketHistory } = require('../utils/fieldMapper');
const crypto = require('crypto');
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { createSession, deleteSession, restoreSession, newQRSession } = require('../sessionManager');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const { emitToUserAndAdmins, emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } = require('../utils/socketRoomManager');
const { generateTicketNumber, deriveChannelPrefix } = require('../utils/ticketGenerator');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { uploadMedia } = require('../utils/supabaseStorage');

router.get('/', authMiddleware, async (req, res) => {
    try {
        const sessions = await prisma.session.findMany({
            select: { id: true, name: true, status: true, createdAt: true },
            orderBy: { createdAt: 'asc' }
        });
        res.json(sessions);
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/assigned', authMiddleware, async (req, res) => {
    try {
        const { userId, role } = req.user;
        const { sessionId } = req.query;
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
        const offset = (page - 1) * limit;

        const statusParam = (req.query.status || 'open').toLowerCase();

        let whereClause = {};

        if (statusParam === 'open' || statusParam === 'closed') {
            whereClause.ticketStatus = statusParam;
        }

        if (role === 'agent') {
            whereClause.assignedTo = userId;
            if (sessionId && sessionId !== 'all') whereClause.sessionId = sessionId;
        } else {
            if (sessionId && sessionId !== 'all') whereClause.sessionId = sessionId;
        }

        const [total, contacts] = await Promise.all([
            prisma.contact.count({ where: whereClause }),
            prisma.contact.findMany({
                where: whereClause,
                select: {
                    id: true,
                    sessionId: true,
                    jid: true,
                    name: true,
                    lastMessage: true,
                    lastTimestamp: true,
                    unreadCount: true,
                    assignedTo: true,
                    tag: true,
                    priority: true,
                    assignedAt: true,
                    ticketStatus: true,
                    ticketNumber: true,
                    ticketOpenedAt: true,
                    session: { select: { name: true } },
                },
                orderBy: { lastTimestamp: 'desc' },
                take: limit,
                skip: offset
            })
        ]);

        const formattedContacts = contacts.map(c => mapContact(c));

        res.json({
            data: formattedContacts,
            meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 }
        });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ error: 'Session name is required' });
        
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

router.delete('/:id', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const target = await prisma.session.findUnique({ where: { id: req.params.id } });
        await deleteSession(req.params.id);
        const io = req.app.get('io');
        if (io) emitGlobal(io, 'session-deleted', { sessionId: req.params.id });
        
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'session_deleted', targetType: 'session', targetLabel: target ? target.name : req.params.id, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/:id/reconnect', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const io = req.app.get('io');
        const result = await restoreSession(req.params.id, io);
        const target = await prisma.session.findUnique({ where: { id: req.params.id } });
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
        if (caption && caption.length > 1000) return res.status(400).json({ error: 'Caption exceeds limits' });
        if (req.file.originalname && req.file.originalname.length > 255) return res.status(400).json({ error: 'Filename exceeds limits' });

        const { getSession } = require('../sessionManager');
        const sock = getSession(sessionId);
        if (!sock) return res.status(404).json({ error: 'Session not found' });

        const buffer = req.file.buffer;
        const mimetype = req.file.mimetype;
        const originalName = req.file.originalname;

        let sendOptions = {};
        if (mimetype.includes('image')) { sendOptions = { image: buffer, caption: caption || '' }; }
        else if (mimetype.includes('video')) { sendOptions = { video: buffer, caption: caption || '' }; }
        else if (mimetype.includes('audio')) { sendOptions = { audio: buffer, mimetype, ptt: false }; }
        else { sendOptions = { document: buffer, mimetype, fileName: originalName, caption: caption || '' }; }

        const result = await sock.sendMessage(jid, sendOptions);
        const timestamp = Math.floor(Date.now() / 1000);
        const messageId = result.key.id;

        const ext = originalName.split('.').pop().toLowerCase();
        let folder = 'documents';
        if (mimetype.includes('image')) folder = 'images';
        else if (mimetype.includes('video')) folder = 'video';
        else if (mimetype.includes('audio')) folder = 'audio';

        const uniqueFilename = `${sessionId}_${messageId}_${timestamp}.${ext}`;
        let media_url;
        try {
            media_url = await uploadMedia(buffer, uniqueFilename, mimetype || 'application/octet-stream');
        } catch (uploadErr) {
            console.error(`Supabase upload failed for ${uniqueFilename}:`, uploadErr);
            return res.status(500).json({ error: 'Failed to upload media to cloud storage' });
        }

        await prisma.message.create({
            data: {
                sessionId, remoteJid: jid, sender: 'me', messageText: caption || '[Media]',
                timestamp, isFromMe: 1, messageId, mediaUrl: media_url, mediaType: mimetype,
                mediaFilename: originalName, mediaSize: buffer.length
            }
        });

        const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        await prisma.contact.upsert({
            where: { sessionId_jid: { sessionId, jid } },
            create: { sessionId, jid, name: jid.split('@')[0], lastMessage: caption || '[Media]', lastTimestamp: timestamp },
            update: { lastMessage: caption || '[Media]', lastTimestamp: timestamp }
        });

        res.json({ messageId, timestamp, media_url, media_type: mimetype, media_filename: originalName, media_size: buffer.length, is_from_me: 1, message_text: caption || '[Media]' });
    } catch (err) {
        if (err.code === 'P2002') console.warn('Message duplicate skipped');
        else res.status(500).json({ error: err.message });
    }
});

router.patch('/:id/rename', authMiddleware, requireRole('super_admin'), async (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
        
        await prisma.session.update({
            where: { id: req.params.id },
            data: { name: name.trim() }
        });
        res.json({ success: true, name: name.trim() });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/:id/contacts', authMiddleware, requireRole('super_admin', 'supervisor'), async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
        const offset = (page - 1) * limit;

        const total = await prisma.contact.count({ where: { sessionId: req.params.id } });
        const contacts = await prisma.contact.findMany({
            where: { sessionId: req.params.id },
            orderBy: { lastTimestamp: 'desc' },
            take: limit,
            skip: offset
        });

        res.json({ data: contacts, meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 } });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/:id/contacts/:jid', authMiddleware, async (req, res) => {
    try {
        const contact = await prisma.contact.findUnique({
            where: { sessionId_jid: { sessionId: req.params.id, jid: decodeURIComponent(req.params.jid) } }
        });
        if (!contact) return res.status(404).json({ error: 'Contact not found' });
        if (req.user.role === 'agent' && contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'Not assigned to you' });
        res.json(contact);
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.patch('/:sessionId/contacts/:jid/assign', authMiddleware, requireRole('super_admin', 'supervisor'), async (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const { userId } = req.body;

        const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        if (!contact) return res.status(404).json({ error: 'Contact not found' });

        let assignedUser = null;
        if (userId) {
            assignedUser = await prisma.user.findUnique({ where: { id: userId } });
            if (!assignedUser) return res.status(404).json({ error: 'User not found' });
        }

        const nowTs = userId ? Math.floor(Date.now() / 1000) : null;
        const previousAssignee = contact.assignedTo;

        const updated = await prisma.contact.update({
            where: { sessionId_jid: { sessionId, jid } },
            data: { assignedTo: userId || null, assignedAt: nowTs, ticketStatus: 'open' }
        });

        const io = req.app.get('io');
        if (io) {
            const assignPayload = { sessionId, jid, assignedTo: assignedUser ? { id: assignedUser.id, name: assignedUser.name } : null, fullContact: mapContact(updated) };
            if (assignedUser) emitToUserAndAdmins(io, assignedUser.id, 'contact-assigned', assignPayload);
            else emitToSuperAdmins(io, 'contact-assigned', assignPayload);
            if (previousAssignee && previousAssignee !== userId) emitToUserAndAdmins(io, previousAssignee, 'contact-assigned', assignPayload);
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'chat_assigned', targetType: 'contact', targetId: jid, targetLabel: contact.name, detail: `Assigned to: ${assignedUser ? assignedUser.name : 'Unassigned'}`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json(mapContact(updated));
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/:sessionId/contacts/:jid/transfer', authMiddleware, async (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const { userId: newUserId } = req.body;

        const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        if (!contact) return res.status(404).json({ error: 'Contact not found' });
        if (req.user.role === 'agent' && contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'You can only transfer tickets assigned to you' });

        const assignedUser = await prisma.user.findUnique({ where: { id: newUserId } });
        if (!assignedUser) return res.status(404).json({ error: 'Agen tujuan tidak ditemukan' });
        if (assignedUser.status !== 'online') return res.status(400).json({ error: 'AGENT_OFFLINE', message: 'Target agent is currently inactive.' });

        let updatedContact = null;
        const transferTs = Math.floor(Date.now() / 1000);
        const msgId = `sys_${Date.now()}`;
        const systemText = `🔄 Chat ditransfer dari ${req.user.name} kepada ${assignedUser.name}`;

        await prisma.$transaction(async (tx) => {
            await tx.contact.update({
                where: { sessionId_jid: { sessionId, jid } },
                data: { assignedTo: newUserId, assignedAt: transferTs, unreadCount: { increment: 1 } }
            });

            await tx.message.create({
                data: { sessionId, remoteJid: jid, sender: 'SYSTEM', messageText: systemText, timestamp: transferTs, isFromMe: 1, messageId: msgId }
            });

            updatedContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        });

        const io = req.app.get('io');
        if (io && updatedContact) {
            const assignPayload = { sessionId, jid, assignedTo: { id: assignedUser.id, name: assignedUser.name }, fullContact: mapContact(updatedContact) };
            const msgPayload = { sessionId, remoteJid: jid, sender: 'SYSTEM', messageText: systemText, timestamp: transferTs, isFromMe: true };

            emitToUserAndAdmins(io, newUserId, 'contact-assigned', assignPayload);
            emitToUserAndAdmins(io, newUserId, 'new-message', msgPayload);

            if (contact.assignedTo && contact.assignedTo !== newUserId) {
                emitToUserAndAdmins(io, contact.assignedTo, 'contact-assigned', assignPayload);
                emitToUserAndAdmins(io, contact.assignedTo, 'new-message', msgPayload);
            }
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Transfer failed' });
    }
});

router.get('/:id/messages/:jid', authMiddleware, async (req, res) => {
    try {
        const sessionId = req.params.id;
        const jid = req.params.jid;
        let contact = null;

        if (req.user.role === 'agent') {
            contact = await prisma.contact.findUnique({
                where: { sessionId_jid: { sessionId, jid } },
                select: { assignedTo: true }
            });
            if (!contact || contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'You are not assigned to this contact' });
        }
        const limit = parseInt(req.query.limit) || 200;
        const before = parseInt(req.query.before) || 0;

        let messages;
        if (before > 0) {
            messages = await prisma.message.findMany({
                where: { sessionId, remoteJid: jid, timestamp: { lt: before } },
                orderBy: { timestamp: 'desc' },
                take: limit
            });
        } else {
            messages = await prisma.message.findMany({
                where: { sessionId, remoteJid: jid },
                orderBy: { timestamp: 'desc' },
                take: limit
            });
        }
        messages = messages.reverse();

        res.json(messages.map(m => mapMessage(m)));

        const io = req.app.get('io');
        setImmediate(async () => {
            try {
                await prisma.contact.updateMany({
                    where: { sessionId, jid },
                    data: { unreadCount: 0 }
                });

                if (io) {
                    const assignedContact = contact || await prisma.contact.findUnique({
                        where: { sessionId_jid: { sessionId, jid } },
                        select: { assignedTo: true }
                    });
                    if (assignedContact) {
                        emitToAssignedAndAdmins(io, assignedContact.assignedTo, 'unread-update', { sessionId, remoteJid: jid, unreadCount: 0 });
                    }
                }
            } catch (err) {
                console.error('[Route] Async read receipt error:', err.message);
            }
        });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/:id/contacts/:jid/read', authMiddleware, async (req, res) => {
    try {
        const sessionId = req.params.id;
        const jid = req.params.jid;
        const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        
        if (!contact) return res.json({ success: true }); // Nothing to mark as read
        if (req.user.role === 'agent') {
            if (contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'Not assigned to you' });
        }

        await prisma.contact.updateMany({
            where: { sessionId, jid },
            data: { unreadCount: 0 }
        });

        const io = req.app.get('io');
        if (io) {
            emitToAssignedAndAdmins(io, contact.assignedTo, 'unread-update', { sessionId, remoteJid: jid, unreadCount: 0 });
        }

        res.json({ success: true });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/:sessionId/contacts/:jid/notes', authMiddleware, async (req, res) => {
    try {
        if (req.user.role === 'agent') {
            const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId: req.params.sessionId, jid: req.params.jid } } });
            if (!contact || contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'Not assigned to you' });
        }

        const notes = await prisma.internalNote.findMany({
            where: { sessionId: req.params.sessionId, contactJid: req.params.jid },
            orderBy: { createdAt: 'desc' }
        });
        res.json(notes);
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/:sessionId/contacts/:jid/notes', authMiddleware, async (req, res) => {
    try {
        if (req.user.role === 'agent') {
            const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId: req.params.sessionId, jid: req.params.jid } } });
            if (!contact || contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'Not assigned to you' });
        }

        const { note } = req.body;
        if (!note || note.trim().length === 0) return res.status(400).json({ error: 'Note cannot be empty' });
        if (note.length > 1000) return res.status(400).json({ error: 'Note exceeds 1000 characters limit' });

        const noteId = crypto.randomUUID();
        const createdAt = Math.floor(Date.now() / 1000); 

        const createdNote = await prisma.internalNote.create({
            data: {
                id: noteId, sessionId: req.params.sessionId, contactJid: req.params.jid, note: note.trim(),
                createdById: req.user.userId, createdByName: req.user.name, createdAt
            }
        });

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'note_added', targetType: 'contact', targetId: req.params.jid, detail: note.trim().substring(0, 50), ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json(createdNote);
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.delete('/:sessionId/contacts/:jid/notes/:noteId', authMiddleware, async (req, res) => {
    try {
        const note = await prisma.internalNote.findUnique({ where: { id: req.params.noteId } });
        if (!note) return res.status(404).json({ error: 'Note not found' });

        if (note.createdById !== req.user.userId && req.user.role !== 'super_admin') return res.status(403).json({ error: 'Forbidden. You do not have permission to delete this note.' });

        await prisma.internalNote.delete({ where: { id: req.params.noteId } });
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'note_deleted', targetType: 'contact', targetId: req.params.jid, detail: note.note.substring(0, 50), ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.patch('/:sessionId/contacts/:jid/tag', authMiddleware, requireRole('super_admin', 'supervisor'), async (req, res) => {
    try {
        const { tag } = req.body;
        const validTags = ['billing', 'technical', 'complaint', 'refund', 'general', 'urgent', null];
        if (tag !== undefined && !validTags.includes(tag)) return res.status(400).json({ error: 'Invalid tag value' });

        await prisma.contact.update({
            where: { sessionId_jid: { sessionId: req.params.sessionId, jid: req.params.jid } },
            data: { tag }
        });

        const io = req.app.get('io');
        if (io) {
            const tagContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId: req.params.sessionId, jid: req.params.jid } } });
            emitToAssignedAndAdmins(io, tagContact?.assignedTo, 'contact-tagged', { sessionId: req.params.sessionId, jid: req.params.jid, tag: tag });
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: tag ? 'contact_tagged' : 'contact_untagged', targetType: 'contact', targetId: req.params.jid, detail: tag || 'untagged', ipAddress: req.ip || req.headers['x-forwarded-for'] });

        res.json({ success: true });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/:sessionId/contacts/:jid/close', authMiddleware, async (req, res) => {
    try {
        const { sessionId, jid } = req.params;
        const decodedJid = decodeURIComponent(jid);
        const contact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: decodedJid } } });
        if (!contact) return res.status(404).json({ error: 'Contact not found' });

        if (req.user.role === 'agent' && contact.assignedTo !== req.user.userId) return res.status(403).json({ error: 'You can only close tickets assigned to you' });
        if (contact.ticketStatus === 'closed') return res.status(400).json({ error: 'Ticket is already closed' });

        const closeTs = Math.floor(Date.now() / 1000);
        const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
        const sysText = `🚫 Ticket ${contact.ticketNumber || ''} closed by ${req.user.name}`;

        // Archive ticket to TicketHistory for SLA tracking & search
        if (contact.ticketNumber) {
            const assignedUser = contact.assignedTo
                ? await prisma.user.findUnique({ where: { id: contact.assignedTo }, select: { name: true } })
                : null;

            await prisma.ticketHistory.create({
                data: {
                    id: crypto.randomUUID(),
                    ticketNumber: contact.ticketNumber,
                    sessionId,
                    jid: decodedJid,
                    contactName: contact.name || '',
                    assignedTo: contact.assignedTo,
                    assignedName: assignedUser?.name || null,
                    openedAt: contact.ticketOpenedAt || closeTs,
                    closedAt: closeTs,
                    closedBy: req.user.userId,
                    closedByName: req.user.name,
                }
            });
        }

        // Seal the ticket permanently
        await prisma.contact.update({
            where: { sessionId_jid: { sessionId, jid: decodedJid } },
            data: { ticketStatus: 'closed' }
        });

        await prisma.message.create({
            data: { sessionId, remoteJid: decodedJid, sender: 'system', messageText: sysText, timestamp: closeTs, isFromMe: 0, messageId: sysMsgId }
        });

        const io = req.app.get('io');
        if (io) {
            emitToAssignedAndAdmins(io, contact.assignedTo, 'ticket-closed', { sessionId, jid: decodedJid, closedBy: req.user.userId, ticketNumber: contact.ticketNumber });
            emitToAssignedAndAdmins(io, contact.assignedTo, 'new-message', { sessionId, remoteJid: decodedJid, sender: 'system', messageText: sysText, timestamp: closeTs, isFromMe: false, messageId: sysMsgId, isGroup: false });
        }

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'ticket_closed', targetType: 'contact', targetId: decodedJid, targetLabel: contact.name, detail: `Ticket ${contact.ticketNumber || 'N/A'} sealed`, ipAddress: req.ip || req.headers['x-forwarded-for'] });

        if (contact.assignedTo) {
            await assignPendingContactsToAgent(contact.assignedTo, io);
        }

        res.json({ success: true, message: 'Ticket closed and sealed', ticketNumber: contact.ticketNumber });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * Search tickets by ticket number — searches both active contacts and archived history.
 */
router.get('/tickets/search', authMiddleware, async (req, res) => {
    try {
        const { q } = req.query;
        if (!q || q.trim().length < 3) return res.status(400).json({ error: 'Search query must be at least 3 characters' });

        const query = q.trim().toUpperCase();

        // M-4: Role-based scoping. Agents only see their own assigned/closed tickets.
        let activeFilter = {};
        let archiveFilter = {};
        if (req.user.role === 'agent') {
            activeFilter = { assignedTo: req.user.userId };
            archiveFilter = { closedBy: req.user.userId };
        }

        // Search active tickets
        const activeTickets = await prisma.contact.findMany({
            where: { ticketNumber: { contains: query, mode: 'insensitive' }, ...activeFilter },
            include: { session: { select: { name: true } } },
            take: 20
        });

        // Search archived tickets
        const archivedTickets = await prisma.ticketHistory.findMany({
            where: { ticketNumber: { contains: query, mode: 'insensitive' }, ...archiveFilter },
            orderBy: { closedAt: 'desc' },
            take: 20
        });

        res.json({
            active: activeTickets.map(c => mapContact(c)),
            archived: archivedTickets.map(t => mapTicketHistory(t)),
        });
    } catch (err) {
        console.error('[Route] Error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;
