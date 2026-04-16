const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, makeCacheableSignalKeyStore, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs').promises;
const qrcode = require('qrcode');
const { prisma } = require('./db');
const { emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } = require('./utils/socketRoomManager');
const { mapContact } = require('./utils/fieldMapper');
const { uploadMedia } = require('./utils/supabaseStorage');


// Store active sockets
const activeSessions = new Map();

// Track reconnect attempts per session (prevent infinite loops)
const reconnectAttempts = new Map();
const MAX_RECONNECT_ATTEMPTS = 3;

// Track participantNames per session for cleanup (prevent memory leak)
const sessionParticipantNames = new Map();

// Track force deleted sessions to prevent zombie reconnects
const forceDeletedSessions = new Set();

const AUTH_DIR = path.join(__dirname, 'auth_sessions');
if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
}

/**
 * Extract text content from a Baileys message object
 */
function extractMessageText(msg) {
    try {
        if (!msg || !msg.message) return null;

        const m = msg.message;
        if (!m || typeof m !== 'object') return null;

        // Direct text messages
        if (m.conversation) return m.conversation;
        if (m.extendedTextMessage && m.extendedTextMessage.text) return m.extendedTextMessage.text;

        // Media with captions
        if (m.imageMessage && m.imageMessage.caption) return m.imageMessage.caption;
        if (m.videoMessage && m.videoMessage.caption) return m.videoMessage.caption;
        if (m.documentMessage && m.documentMessage.caption) return m.documentMessage.caption;

        // Named media
        if (m.imageMessage) return '[Image]';
        if (m.videoMessage) return '[Video]';
        if (m.audioMessage) return '[Audio]';
        if (m.stickerMessage) return '[Sticker]';
        if (m.documentMessage) return `[Document: ${(m.documentMessage && m.documentMessage.title) || 'file'}]`;
        if (m.contactMessage) return `[Contact: ${(m.contactMessage && m.contactMessage.displayName) || 'unknown'}]`;
        if (m.locationMessage) return '[Location]';

        // Protocol messages (reactions, polls, etc.)
        if (m.reactionMessage) return null;
        if (m.protocolMessage) return null;
        if (m.senderKeyDistributionMessage) return null;

        return '[Media]';
    } catch (err) {
        console.error('[extractMessageText] TypeError caught:', err.message);
        return null;
    }
}

/**
 * Create or restore a Baileys session
 */
async function createSession(sessionId, sessionName, io) {
    const sessionDir = path.join(AUTH_DIR, sessionId);

    if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
    }

    console.log(`[${sessionId}] Starting Baileys connection...`);

    let state, saveCreds;
    try {
        const authState = await useMultiFileAuthState(sessionDir);
        state = authState.state;
        saveCreds = authState.saveCreds;
    } catch (err) {
        console.error(`[${sessionId}] Auth state error:`, err.message);
        throw err;
    }

    const logger = {
        level: 'silent',
        info: () => { },
        debug: () => { },
        warn: () => { },
        error: () => { },
        trace: () => { },
        child: function () { return this; },
    };

    let sock;
    try {
        const { version, isLatest } = await fetchLatestBaileysVersion();
        console.log(`[${sessionId}] using WA v${version.join('.')}, isLatest: ${isLatest}`);

        sock = makeWASocket({
            version,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            printQRInTerminal: false,
            defaultQueryTimeoutMs: parseInt(process.env.WA_QUERY_TIMEOUT_MS) || 60000,
            connectTimeoutMs: parseInt(process.env.WA_CONNECT_TIMEOUT_MS) || 30000,
            syncFullHistory: false,
            logger,
        });
    } catch (err) {
        console.error(`[${sessionId}] makeWASocket error:`, err.message);
        throw err;
    }

    activeSessions.set(sessionId, sock);

    // Upsert session in DB
    const existingSession = await prisma.session.findUnique({ where: { id: sessionId } });
    if (existingSession) {
        await prisma.session.update({ where: { id: sessionId }, data: { status: 'scanning' } });
    } else {
        await prisma.session.create({ data: { id: sessionId, name: sessionName, status: 'scanning' } });
    }

    const participantNames = new Map();
    sessionParticipantNames.set(sessionId, participantNames);

    async function resolveParticipantName(participantJid, pushName) {
        if (pushName) {
            participantNames.set(participantJid, pushName);
            return pushName;
        }

        if (participantNames.has(participantJid)) {
            return participantNames.get(participantJid);
        }

        const phoneJid = participantJid.replace('@lid', '@s.whatsapp.net');
        const fromContacts = await prisma.contact.findFirst({
            where: {
                sessionId,
                OR: [{ jid: participantJid }, { jid: phoneJid }]
            },
            select: { name: true }
        });

        if (fromContacts?.name && !/^\d{10,}$/.test(fromContacts.name)) {
            participantNames.set(participantJid, fromContacts.name);
            return fromContacts.name;
        }

        const raw = participantJid.split('@')[0];
        if (/^\d{7,15}$/.test(raw)) return `+${raw}`;
        return `User-${raw.slice(-4)}`;
    }

    async function processMessage(msg, emitToFrontend = false) {
        if (!msg.message) return;
        const remoteJid = msg.key?.remoteJid;
        if (!remoteJid || remoteJid === 'status@broadcast') return;

        let messageText = extractMessageText(msg);

        let media_url = null;
        let media_type = null;
        let media_filename = null;
        let media_size = null;

        const m = msg.message;
        let mediaMessage = m?.imageMessage || m?.documentMessage || m?.audioMessage || m?.videoMessage || m?.stickerMessage;

        if (!mediaMessage && m?.ephemeralMessage?.message) {
            const em = m.ephemeralMessage.message;
            mediaMessage = em.imageMessage || em.documentMessage || em.audioMessage || em.videoMessage || em.stickerMessage;
        }
        if (!mediaMessage && m?.viewOnceMessage?.message) {
            const vm = m.viewOnceMessage.message;
            mediaMessage = vm.imageMessage || vm.documentMessage || vm.audioMessage || vm.videoMessage || vm.stickerMessage;
        }

        const isFromMe = msg.key.fromMe ? 1 : 0;
        const timestamp = msg.messageTimestamp
            ? (typeof msg.messageTimestamp === 'object'
                ? (msg.messageTimestamp.low || msg.messageTimestamp.toNumber?.() || Number(msg.messageTimestamp))
                : Number(msg.messageTimestamp))
            : Math.floor(Date.now() / 1000);

        const isGroup = remoteJid.endsWith('@g.us');

        let sender;
        if (isGroup) {
            const participant = msg.key.participant || '';
            sender = await resolveParticipantName(participant, msg.pushName || '');
        } else {
            sender = msg.pushName || remoteJid.split('@')[0];
        }

        const messageId = msg.key.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        if (mediaMessage) {
            try {
                const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;
                const estimatedSize = mediaMessage.fileLength
                    ? (typeof mediaMessage.fileLength === 'object'
                        ? (mediaMessage.fileLength.low || Number(mediaMessage.fileLength))
                        : Number(mediaMessage.fileLength))
                    : 0;

                if (estimatedSize > MAX_MEDIA_SIZE_BYTES) {
                    console.warn(`[${sessionId}] ⚠️  Media too large (${(estimatedSize / 1024 / 1024).toFixed(1)}MB > 50MB limit). Skipping download for ${remoteJid}`);
                    if (!messageText) messageText = `[Media: File too large to download]`;
                } else {
                    const { downloadMediaMessage } = require('@whiskeysockets/baileys');
                    const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
                        logger: console,
                        reuploadRequest: sock.updateMediaMessage
                    });

                    if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
                        console.warn(`[${sessionId}] ⚠️  Downloaded media exceeds 50MB (${(buffer.length / 1024 / 1024).toFixed(1)}MB). Discarding.`);
                        if (!messageText) messageText = `[Media: File too large to store]`;
                    } else {
                        let ext = 'bin';
                        let folder = 'documents';

                        if (mediaMessage.mimetype) {
                            media_type = mediaMessage.mimetype;
                            if (media_type.includes('image')) { ext = 'jpg'; folder = 'images'; }
                            else if (media_type.includes('video')) { ext = 'mp4'; folder = 'video'; }
                            else if (media_type.includes('audio')) { ext = 'mp4'; folder = 'audio'; }
                            if (msg.message.stickerMessage || m?.ephemeralMessage?.message?.stickerMessage) { ext = 'webp'; folder = 'images'; }
                        }

                        if (mediaMessage.fileName) {
                            media_filename = mediaMessage.fileName;
                            const parts = media_filename.split('.');
                            if (parts.length > 1) ext = parts[parts.length - 1];
                        } else {
                            media_filename = `media_${timestamp}.${ext}`;
                        }

                        media_size = buffer.length;

                        const uniqueFilename = `${sessionId}_${messageId}_${timestamp}.${ext}`;
                        
                        // Upload media to Supabase Storage
                        try {
                            media_url = await uploadMedia(buffer, uniqueFilename, media_type || 'application/octet-stream');
                        } catch (uploadErr) {
                            console.error(`[${sessionId}] Supabase upload failed for ${uniqueFilename}:`, uploadErr);
                            media_url = null; // Fallback so message might still be saved without media
                        }

                        if (!messageText) messageText = `[Media: ${media_filename}]`;
                    }
                }
            } catch (err) {
                console.error('Failed to download media:', err.message);
            }
        }

        if (!messageText && !media_url) return;

        const existingContact = await prisma.contact.findUnique({
            where: { sessionId_jid: { sessionId, jid: remoteJid } }
        });
        const contactName = existingContact?.name || (isGroup ? (remoteJid.split('@')[0]) : sender);

        let unreadCountUpdate;
        if (isFromMe) {
            unreadCountUpdate = existingContact?.unreadCount || 0;
        } else {
            unreadCountUpdate = (existingContact?.unreadCount || 0) + 1;
        }

        await prisma.contact.upsert({
            where: { sessionId_jid: { sessionId, jid: remoteJid } },
            create: {
                sessionId, jid: remoteJid, name: contactName,
                lastMessage: messageText, lastTimestamp: timestamp,
                unreadCount: isFromMe ? 0 : 1
            },
            update: {
                lastMessage: messageText,
                lastTimestamp: Math.max(timestamp, existingContact?.lastTimestamp || 0),
                unreadCount: unreadCountUpdate,
                name: (!existingContact?.name || existingContact.name === '') ? contactName : existingContact.name
            }
        });

        // Save message
        try {
            await prisma.message.create({
                data: {
                    sessionId, remoteJid, sender, messageText, timestamp,
                    isFromMe, messageId, mediaUrl: media_url, mediaType: media_type,
                    mediaFilename: media_filename, mediaSize: media_size
                }
            });
        } catch (err) {
            if (err.code !== 'P2002') console.error('Message save error:', err.message);
        }

        if (emitToFrontend) {
            const refreshedContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } });
            const assignedTo = refreshedContact?.assignedTo;

            emitToAssignedAndAdmins(io, assignedTo, 'new-message', {
                sessionId, remoteJid, sender, messageText, timestamp,
                isFromMe: Boolean(isFromMe), messageId, isGroup,
                mediaUrl: media_url, mediaType: media_type, mediaFilename: media_filename, mediaSize: media_size
            });

            if (!isFromMe) {
                let ticketJustReopened = false;
                if (existingContact?.ticketStatus === 'closed') {
                    ticketJustReopened = true;
                    const { logAudit } = require('./utils/auditLogger');
                    const reopenTs = Math.floor(Date.now() / 1000);
                    let keepAssigned = false;
                    let updatedContact = null;

                    await prisma.$transaction(async (tx) => {
                        const currentContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } });
                        if (!currentContact || currentContact.ticketStatus !== 'closed') {
                            console.log(`[${sessionId}] ℹ️  Ticket already reopened by another process, skipping`);
                            return;
                        }

                        if (currentContact.assignedTo) {
                            const maxSetting = await tx.systemSetting.findUnique({ where: { key: 'max_tickets_per_agent' } });
                            const maxTickets = parseInt(maxSetting?.value || '20');
                            const agent = await tx.user.findUnique({ where: { id: currentContact.assignedTo } });
                            const agentTicketCount = await tx.contact.count({ where: { assignedTo: currentContact.assignedTo, ticketStatus: 'open' } });
                            
                            if (agent?.status === 'online' && agentTicketCount < maxTickets) {
                                keepAssigned = true;
                            }
                        }

                        await tx.contact.update({
                            where: { sessionId_jid: { sessionId, jid: remoteJid } },
                            data: {
                                ticketStatus: 'open',
                                assignedTo: keepAssigned ? currentContact.assignedTo : null,
                                assignedAt: keepAssigned ? reopenTs : null
                            }
                        });

                        const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
                        const sysText = "⚠️ Tiket otomatis dibuka kembali karena pesan baru dari pelanggan";
                        
                        await tx.message.create({
                            data: {
                                sessionId, remoteJid, sender: 'system', messageText: sysText,
                                timestamp: reopenTs, isFromMe: 0, messageId: sysMsgId
                            }
                        });

                        updatedContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } });
                    });

                    if (updatedContact) {
                        await logAudit({ userId: 'system', userName: 'System', userRole: 'system', action: 'ticket_auto_reopened', targetType: 'contact', targetId: remoteJid, targetLabel: contactName, detail: keepAssigned ? "Reassigned to " + existingContact.assignedTo : 'Unassigned/Pool' });

                        emitToAssignedAndAdmins(io, updatedContact?.assignedTo, 'ticket-reopened', { sessionId, jid: remoteJid, reopenedBy: 'system', contact: mapContact(updatedContact) });
                        emitToAssignedAndAdmins(io, updatedContact?.assignedTo, 'new-message', {
                            sessionId, remoteJid, sender: 'system', messageText: "⚠️ Tiket otomatis dibuka kembali karena pesan baru dari pelanggan", timestamp: reopenTs,
                            isFromMe: false, messageId: `sys_${reopenTs}`, isGroup: false
                        });
                    }
                }

                emitToAssignedAndAdmins(io, assignedTo, 'unread-update', {
                    sessionId, remoteJid, unreadCount: unreadCountUpdate
                });

                if (!isGroup && !ticketJustReopened) {
                    if (!assignedTo) {
                        const { autoAssignContact } = require('./utils/autoAssign');
                        await autoAssignContact(sessionId, remoteJid, io);
                    }
                }
            }
        }
    }

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log(`[${sessionId}] ✅ QR code received!`);
            try {
                const qrDataUrl = await qrcode.toDataURL(qr, { width: 300 });
                await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'scanning' } });
                io.emit('qr', { sessionId, qr: qrDataUrl });
                emitGlobal(io, 'connection-status', { sessionId, status: 'scanning' });
            } catch (err) {
                console.error(`[${sessionId}] QR conversion error:`, err.message);
            }
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const reason = lastDisconnect?.error?.message || 'Unknown';
            const isForceDeleted = forceDeletedSessions.has(sessionId);
            console.log(`[${sessionId}] Connection closed. Code: ${statusCode}, Reason: ${reason}, ForceDeleted: ${isForceDeleted}`);

            const shouldReconnect = !isForceDeleted && statusCode !== DisconnectReason.loggedOut;
            await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'disconnected' } });
            emitGlobal(io, 'connection-status', { sessionId, status: 'disconnected' });
            activeSessions.delete(sessionId);

            const participantNames = sessionParticipantNames.get(sessionId);
            if (participantNames) {
                participantNames.clear();
                sessionParticipantNames.delete(sessionId);
            }

            if (shouldReconnect) {
                const attempts = (reconnectAttempts.get(sessionId) || 0) + 1;
                reconnectAttempts.set(sessionId, attempts);
                if (attempts <= MAX_RECONNECT_ATTEMPTS) {
                    const delay = Math.min(attempts * 5000, 15000);
                    setTimeout(() => {
                        createSession(sessionId, sessionName, io).catch((err) => {
                            console.error(`[${sessionId}] Reconnect failed:`, err.message);
                        });
                    }, delay);
                } else {
                    console.log(`[${sessionId}] Max reconnect attempts reached.`);
                }
            } else {
                console.log(`[${sessionId}] Logged out or force deleted. Cleaning auth.`);
                if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true });
                forceDeletedSessions.delete(sessionId);
            }
        }

        if (connection === 'open') {
            console.log(`[${sessionId}] ✅ Connected to WhatsApp!`);
            reconnectAttempts.delete(sessionId);
            await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'connected' } });
            emitGlobal(io, 'connection-status', { sessionId, status: 'connected' });
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
        const isRealTime = type === 'notify';
        if (!isRealTime) return;

        for (const msg of msgs) {
            try { await processMessage(msg, true); } 
            catch (err) { console.error(`[${sessionId}] processMessage error (skipped):`, err.message); }
        }
    });

    sock.ev.on('chats.upsert', async (chats) => {
        for (const chat of chats) {
            if (!chat.id || chat.id === 'status@broadcast') continue;
            const name = chat.name || chat.id.split('@')[0];
            const lastTs = chat.conversationTimestamp ? 
                (typeof chat.conversationTimestamp === 'object' ? (chat.conversationTimestamp.low || Number(chat.conversationTimestamp)) : Number(chat.conversationTimestamp)) : 0;
            const lastMsg = chat.lastMessage?.message ? (extractMessageText(chat.lastMessage) || '') : '';
            
            try {
                const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: chat.id } } });
                await prisma.contact.upsert({
                    where: { sessionId_jid: { sessionId, jid: chat.id } },
                    create: { sessionId, jid: chat.id, name, lastMessage: lastMsg, lastTimestamp: lastTs, ticketStatus: 'closed' },
                    update: {
                        name: (!existing?.name || existing.name === '') ? name : existing.name,
                        lastMessage: lastMsg !== '' ? lastMsg : existing?.lastMessage,
                        lastTimestamp: Math.max(lastTs, existing?.lastTimestamp || 0)
                    }
                });
            } catch (err) { console.error(`[${sessionId}] chats.upsert error:`, err.message); }
        }
        emitGlobal(io, 'history-sync', { sessionId });
    });

    sock.ev.on('chats.update', async (updates) => {
        for (const update of updates) {
            if (!update.id || update.id === 'status@broadcast') continue;
            if (update.conversationTimestamp) {
                const newTs = typeof update.conversationTimestamp === 'object'
                    ? (update.conversationTimestamp.low || Number(update.conversationTimestamp))
                    : Number(update.conversationTimestamp);
                try {
                    const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: update.id } } });
                    if (existing && newTs > (existing.lastTimestamp || 0)) {
                        await prisma.contact.update({ where: { sessionId_jid: { sessionId, jid: update.id } }, data: { lastTimestamp: newTs } });
                    }
                } catch (err) { }
            }
        }
    });

    sock.ev.on('contacts.upsert', async (contacts) => {
        for (const contact of contacts) {
            if (!contact.id || contact.id === 'status@broadcast') continue;
            const name = contact.name || contact.notify || contact.id.split('@')[0];
            try {
                const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: contact.id } } });
                if (existing) {
                    await prisma.contact.update({ where: { sessionId_jid: { sessionId, jid: contact.id } }, data: { name } });
                } else {
                    await prisma.contact.create({ data: { sessionId, jid: contact.id, name, lastMessage: '', lastTimestamp: 0, ticketStatus: 'closed' } });
                }
            } catch (err) { }
        }
        emitGlobal(io, 'history-sync', { sessionId });
    });

    sock.ev.on('contacts.update', async (updates) => {
        for (const update of updates) {
            if (!update.id) continue;
            const name = update.name || update.notify;
            if (name) {
                try {
                    await prisma.contact.update({
                        where: { sessionId_jid: { sessionId, jid: update.id } },
                        data: { name }
                    });
                } catch (err) { }
            }
        }
    });

    sock.ev.on('messaging-history.set', async ({ contacts: syncedContacts }) => {
        if (syncedContacts && syncedContacts.length > 0) {
            for (const contact of syncedContacts) {
                try {
                    if (!contact.id || contact.id === 'status@broadcast') continue;
                    const name = contact.name || contact.notify || contact.id.split('@')[0];
                    const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: contact.id } } });
                    if (!existing) {
                        await prisma.contact.create({ data: { sessionId, jid: contact.id, name, lastMessage: '', lastTimestamp: 0, ticketStatus: 'closed' } });
                    } else if (name !== contact.id.split('@')[0]) {
                        await prisma.contact.update({ where: { sessionId_jid: { sessionId, jid: contact.id } }, data: { name } });
                    }
                } catch (err) { console.error(`[${sessionId}] Contact sync err:`, err.message); }
            }
        }
    });

    return sock;
}

async function sendMessage(sessionId, jid, text) {
    const sock = activeSessions.get(sessionId);
    if (!sock) throw new Error('Session not found or not connected');

    const isGroup = jid.endsWith('@g.us');
    const doSend = async () => sock.sendMessage(jid, { text });

    let result;
    try {
        if (isGroup) {
            try { await sock.groupMetadata(jid); } catch (metaErr) { }
        }
        result = await doSend();
    } catch (err) {
        if (isGroup && err.message?.includes('not-acceptable')) {
            await new Promise(r => setTimeout(r, 1000));
            result = await doSend();
        } else {
            throw err;
        }
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const messageId = result.key.id;

    try {
        await prisma.message.create({
            data: { sessionId, remoteJid: jid, sender: 'me', messageText: text, timestamp, isFromMe: 1, messageId }
        });
    } catch (e) { if (e.code !== 'P2002') throw e; }

    try {
        const existing = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid } } });
        await prisma.contact.upsert({
            where: { sessionId_jid: { sessionId, jid } },
            create: { sessionId, jid, name: jid.split('@')[0], lastMessage: text, lastTimestamp: timestamp },
            update: { lastMessage: text, lastTimestamp: timestamp }
        });
    } catch (e) { }

    return { messageId, timestamp };
}

function getSession(sessionId) {
    return activeSessions.get(sessionId);
}

async function deleteSession(sessionId) {
    forceDeletedSessions.add(sessionId);

    const sock = activeSessions.get(sessionId);
    if (sock) {
        try { sock.logout(); } catch (e) { }
        try { sock.end(); } catch (e) { }
        activeSessions.delete(sessionId);
    }
    reconnectAttempts.delete(sessionId);

    const participantNames = sessionParticipantNames.get(sessionId);
    if (participantNames) {
        participantNames.clear();
        sessionParticipantNames.delete(sessionId);
    }

    const sessionDir = path.join(AUTH_DIR, sessionId);
    if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true });

    await prisma.session.deleteMany({ where: { id: sessionId } });
}

async function restoreAllSessions(io) {
    const sessions = await prisma.session.findMany({ select: { id: true, name: true } });
    for (const session of sessions) {
        try { await createSession(session.id, session.name, io); } 
        catch (err) { console.error(`[Startup] Failed to restore ${session.id}:`, err.message); }
    }
}

async function restoreSession(sessionId, io) {
    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new Error('Session not found');
    const existingSock = activeSessions.get(sessionId);
    if (existingSock) {
        try { existingSock.end(); } catch (e) { }
        activeSessions.delete(sessionId);
    }
    reconnectAttempts.delete(sessionId);

    const participantNames = sessionParticipantNames.get(sessionId);
    if (participantNames) {
        participantNames.clear();
        sessionParticipantNames.delete(sessionId);
    }

    await createSession(session.id, session.name, io);
    return { id: session.id, name: session.name, status: 'scanning' };
}

async function newQRSession(sessionId, io) {
    return restoreSession(sessionId, io); // implementation identical
}

module.exports = {
    createSession,
    sendMessage,
    getSession,
    deleteSession,
    restoreAllSessions,
    restoreSession,
    newQRSession,
};
