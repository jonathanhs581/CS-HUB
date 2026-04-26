const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, makeCacheableSignalKeyStore, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs').promises;
const qrcode = require('qrcode');
const { prisma } = require('./db');
const { emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } = require('./utils/socketRoomManager');
const { mapContact } = require('./utils/fieldMapper');
const { uploadMedia } = require('./utils/supabaseStorage');
const { generateTicketNumber, deriveChannelPrefix } = require('./utils/ticketGenerator');


// Store active sockets
const activeSessions = new Map();

// Track reconnect attempts per session (for exponential backoff, NOT for giving up)
const reconnectAttempts = new Map();

// Track participantNames per session for cleanup (prevent memory leak)
const sessionParticipantNames = new Map();

// Track force deleted sessions to prevent zombie reconnects
const forceDeletedSessions = new Set();

// Store io reference for health check
let _ioRef = null;

const AUTH_DIR = path.join(__dirname, 'auth_sessions');
if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
}

function hasStoredAuth(sessionId) {
    return fs.existsSync(path.join(AUTH_DIR, sessionId, 'creds.json'));
}

const historySyncTimers = new Map();

function emitHistorySyncSoon(io, sessionId) {
    const existing = historySyncTimers.get(sessionId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
        historySyncTimers.delete(sessionId);
        emitGlobal(io, 'history-sync', { sessionId });
    }, 500);

    historySyncTimers.set(sessionId, timer);
}

function normalizeTimestamp(value) {
    if (!value) return 0;
    if (typeof value === 'object') return value.low || value.toNumber?.() || Number(value) || 0;
    return Number(value) || 0;
}

function chunkArray(items, size = 50) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
    return chunks;
}

async function runBatchedTransactions(operations, batchSize = 50) {
    for (const batch of chunkArray(operations, batchSize)) {
        await prisma.$transaction(batch);
    }
}

async function updateExistingChatsFromHistory(sessionId, chats) {
    const validChats = (chats || []).filter(chat => chat.id && chat.id !== 'status@broadcast');
    if (validChats.length === 0) return 0;

    const chatByJid = new Map();
    for (const chat of validChats) chatByJid.set(chat.id, chat);

    const existingContacts = await prisma.contact.findMany({
        where: { sessionId, jid: { in: [...chatByJid.keys()] } },
        select: { jid: true, name: true, lastMessage: true, lastTimestamp: true }
    });

    const updates = [];
    for (const existing of existingContacts) {
        const chat = chatByJid.get(existing.jid);
        if (!chat) continue;

        const fallbackName = existing.jid.split('@')[0];
        const name = chat.name || fallbackName;
        const lastTs = normalizeTimestamp(chat.conversationTimestamp);
        const lastMsg = chat.lastMessage?.message ? (extractMessageText(chat.lastMessage) || '') : '';

        const data = {};
        if ((!existing.name || existing.name === '') && name) data.name = name;
        if (lastMsg && lastMsg !== existing.lastMessage) data.lastMessage = lastMsg;
        if (lastTs > (existing.lastTimestamp || 0)) data.lastTimestamp = lastTs;

        if (Object.keys(data).length > 0) {
            updates.push(prisma.contact.update({
                where: { sessionId_jid: { sessionId, jid: existing.jid } },
                data
            }));
        }
    }

    await runBatchedTransactions(updates);
    return updates.length;
}

async function updateExistingContactNames(sessionId, contacts) {
    const validContacts = (contacts || []).filter(contact => contact.id && contact.id !== 'status@broadcast');
    if (validContacts.length === 0) return 0;

    const nameByJid = new Map();
    for (const contact of validContacts) {
        const fallbackName = contact.id.split('@')[0];
        const name = contact.name || contact.notify || fallbackName;
        if (name && name !== fallbackName) nameByJid.set(contact.id, name);
    }

    if (nameByJid.size === 0) return 0;

    const existingContacts = await prisma.contact.findMany({
        where: { sessionId, jid: { in: [...nameByJid.keys()] } },
        select: { jid: true, name: true }
    });

    const updates = [];
    for (const existing of existingContacts) {
        const name = nameByJid.get(existing.jid);
        if (name && name !== existing.name) {
            updates.push(prisma.contact.update({
                where: { sessionId_jid: { sessionId, jid: existing.jid } },
                data: { name }
            }));
        }
    }

    await runBatchedTransactions(updates);
    return updates.length;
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
 * Sanitize user-supplied text to prevent stored XSS and database bloat.
 * Escapes HTML entities and enforces a maximum length.
 */
function sanitizeText(text, maxLength = 10000) {
    if (!text || typeof text !== 'string') return text;
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;')
        .substring(0, maxLength);
}

/**
 * Create or restore a Baileys session
 */
async function createSession(sessionId, sessionName, io) {
    const sessionDir = path.join(AUTH_DIR, sessionId);
    const hasExistingAuth = hasStoredAuth(sessionId);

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

    // New QR sessions should show scanning. Restored authenticated sessions keep
    // their last visible status until Baileys confirms open or close.
    const existingSession = await prisma.session.findUnique({ where: { id: sessionId } });
    let currentStatus = 'connecting';
    if (existingSession) {
        if (!hasExistingAuth) {
            await prisma.session.update({ where: { id: sessionId }, data: { status: 'scanning' } });
            currentStatus = 'scanning';
        } else {
            currentStatus = existingSession.status || 'connecting';
        }
    } else {
        currentStatus = hasExistingAuth ? 'connecting' : 'scanning';
        await prisma.session.create({ data: { id: sessionId, name: sessionName, status: currentStatus } });
    }
    emitGlobal(io, 'connection-status', { sessionId, status: currentStatus });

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

        // H-3: Sanitize text from WhatsApp to prevent stored XSS
        messageText = sanitizeText(messageText);
        sender = sanitizeText(sender, 200);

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

        // ── STRICT SLA TICKET LIFECYCLE ──
        // Derive channel prefix for ticket numbers
        const sessionRecord = await prisma.session.findUnique({ where: { id: sessionId }, select: { name: true } });
        const channelPrefix = deriveChannelPrefix(sessionRecord?.name);
        const nowTs = Math.floor(Date.now() / 1000);

        if (!existingContact) {
            // ── NEW CONTACT: Create with fresh ticket number ──
            const ticketNumber = generateTicketNumber(channelPrefix);
            await prisma.contact.create({
                data: {
                    sessionId, jid: remoteJid, name: contactName,
                    lastMessage: messageText, lastTimestamp: timestamp,
                    unreadCount: isFromMe ? 0 : 1,
                    ticketNumber, ticketStatus: 'open', ticketOpenedAt: nowTs
                }
            });
            console.log(`[${sessionId}] 🎫 New ticket ${ticketNumber} created for ${remoteJid}`);
        } else if (existingContact.ticketStatus === 'closed' && !isFromMe) {
            // ── CLOSED TICKET + NEW CUSTOMER MESSAGE: Strict SLA — create brand new ticket ──
            const newTicketNumber = generateTicketNumber(channelPrefix);
            const { logAudit } = require('./utils/auditLogger');

            await prisma.$transaction(async (tx) => {
                const currentContact = await tx.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } });
                if (!currentContact || currentContact.ticketStatus !== 'closed') {
                    console.log(`[${sessionId}] ℹ️  Ticket already opened by another process, skipping`);
                    return;
                }

                // Generate new ticket, reset assignment (strict SLA = new lifecycle)
                await tx.contact.update({
                    where: { sessionId_jid: { sessionId, jid: remoteJid } },
                    data: {
                        ticketStatus: 'open',
                        ticketNumber: newTicketNumber,
                        ticketOpenedAt: nowTs,
                        assignedTo: null,
                        assignedAt: null,
                        firstRespondedAt: null,  // H-4: Reset FRT for new ticket lifecycle
                        lastMessage: messageText,
                        lastTimestamp: Math.max(timestamp, currentContact.lastTimestamp || 0),
                        unreadCount: 1
                    }
                });

                // System message indicating new ticket
                const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
                const sysText = `🎫 Tiket baru ${newTicketNumber} dibuat otomatis (pesan baru setelah tiket sebelumnya ditutup)`;
                await tx.message.create({
                    data: {
                        sessionId, remoteJid, sender: 'system', messageText: sysText,
                        timestamp: nowTs, isFromMe: 0, messageId: sysMsgId
                    }
                });
            });

            console.log(`[${sessionId}] 🎫 New ticket ${newTicketNumber} created (strict SLA) for ${remoteJid}`);

            await logAudit({
                userId: 'system', userName: 'System', userRole: 'system',
                action: 'ticket_new_after_close', targetType: 'contact',
                targetId: remoteJid, targetLabel: contactName,
                detail: `New ticket ${newTicketNumber} created after closed ticket`
            });

            const updatedContact = await prisma.contact.findUnique({ where: { sessionId_jid: { sessionId, jid: remoteJid } } });
            if (updatedContact && emitToFrontend) {
                emitGlobal(io, 'ticket-new', { sessionId, jid: remoteJid, ticketNumber: newTicketNumber, contact: mapContact(updatedContact) });
                emitGlobal(io, 'new-message', {
                    sessionId, remoteJid, sender: 'system',
                    messageText: `🎫 Tiket baru ${newTicketNumber} dibuat otomatis (pesan baru setelah tiket sebelumnya ditutup)`,
                    timestamp: nowTs, isFromMe: false, messageId: `sys_${nowTs}`, isGroup: false
                });
            }
        } else {
            // ── EXISTING OPEN TICKET or outgoing message on closed: just update contact ──
            const updateData = {
                lastMessage: messageText,
                lastTimestamp: Math.max(timestamp, existingContact.lastTimestamp || 0),
                unreadCount: unreadCountUpdate,
                name: (!existingContact.name || existingContact.name === '') ? contactName : existingContact.name
            };

            // If contact has no ticket number yet (legacy data), assign one
            if (!existingContact.ticketNumber && existingContact.ticketStatus === 'open') {
                updateData.ticketNumber = generateTicketNumber(channelPrefix);
                updateData.ticketOpenedAt = existingContact.ticketOpenedAt || nowTs;
                console.log(`[${sessionId}] 🎫 Backfilled ticket ${updateData.ticketNumber} for legacy contact ${remoteJid}`);
            }

            await prisma.contact.update({
                where: { sessionId_jid: { sessionId, jid: remoteJid } },
                data: updateData
            });
        }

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
                emitToAssignedAndAdmins(io, assignedTo, 'unread-update', {
                    sessionId, remoteJid, unreadCount: unreadCountUpdate
                });

                // Auto-assign new/unassigned tickets
                if (!isGroup && !assignedTo) {
                    const { autoAssignContact } = require('./utils/autoAssign');
                    await autoAssignContact(sessionId, remoteJid, io);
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

            // Update DB status — wrapped in try/catch so a database hiccup doesn't kill the reconnect logic
            try {
                await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'disconnected' } });
            } catch (dbErr) {
                console.error(`[${sessionId}] DB update failed during disconnect (non-fatal):`, dbErr.message);
            }
            emitGlobal(io, 'connection-status', { sessionId, status: 'disconnected' });
            activeSessions.delete(sessionId);

            const participantNames = sessionParticipantNames.get(sessionId);
            if (participantNames) {
                participantNames.clear();
                sessionParticipantNames.delete(sessionId);
            }

            if (shouldReconnect) {
                // ── PERSISTENT RECONNECT: Never give up ──
                // Uses exponential backoff: 5s, 10s, 20s, 40s, capped at 60s
                const attempts = (reconnectAttempts.get(sessionId) || 0) + 1;
                reconnectAttempts.set(sessionId, attempts);
                const delay = Math.min(5000 * Math.pow(2, attempts - 1), 60000);
                console.log(`[${sessionId}] 🔄 Reconnecting in ${delay / 1000}s (attempt #${attempts})...`);
                setTimeout(() => {
                    createSession(sessionId, sessionName, io).catch((err) => {
                        console.error(`[${sessionId}] Reconnect attempt #${attempts} failed:`, err.message);
                        // The health check will pick this up and retry later
                    });
                }, delay);
            } else {
                console.log(`[${sessionId}] Logged out or force deleted. Cleaning auth.`);
                if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true });
                forceDeletedSessions.delete(sessionId);
            }
        }

        if (connection === 'open' || update.isOnline === true) {
            console.log(`[${sessionId}] ✅ Connected to WhatsApp! (connection: ${connection}, isOnline: ${update.isOnline})`);
            reconnectAttempts.delete(sessionId); // Reset backoff on successful connection
            try {
                await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'connected' } });
            } catch (dbErr) {
                console.error(`[${sessionId}] DB update failed during connect (non-fatal):`, dbErr.message);
            }
            emitGlobal(io, 'connection-status', { sessionId, status: 'connected' });
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
        const isRealTime = type === 'notify';
        
        // Aggressive self-healing: If we are receiving real-time messages, the socket IS connected.
        // Force the status to 'connected' just in case the connection event was missed.
        if (isRealTime) {
            try {
                const currentSession = await prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } });
                if (currentSession && currentSession.status !== 'connected') {
                    console.log(`[${sessionId}] 🩹 Self-healing status to 'connected' (message received while ${currentSession.status})`);
                    await prisma.session.updateMany({ where: { id: sessionId }, data: { status: 'connected' } });
                    emitGlobal(io, 'connection-status', { sessionId, status: 'connected' });
                }
            } catch (err) { }
        }
        if (!isRealTime) return;

        for (const msg of msgs) {
            try { await processMessage(msg, true); } 
            catch (err) { console.error(`[${sessionId}] processMessage error (skipped):`, err.message); }
        }
    });

    sock.ev.on('chats.upsert', async (chats) => {
        try {
            const updated = await updateExistingChatsFromHistory(sessionId, chats);
            if (updated > 0) emitHistorySyncSoon(io, sessionId);
        } catch (err) {
            console.error(`[${sessionId}] chats.upsert error:`, err.message);
        }
    });

    sock.ev.on('chats.update', async (updates) => {
        try {
            const updated = await updateExistingChatsFromHistory(sessionId, updates);
            if (updated > 0) emitHistorySyncSoon(io, sessionId);
        } catch (err) {
            console.error(`[${sessionId}] chats.update error:`, err.message);
        }
    });

    sock.ev.on('contacts.upsert', async (contacts) => {
        try {
            const updated = await updateExistingContactNames(sessionId, contacts);
            if (updated > 0) emitHistorySyncSoon(io, sessionId);
        } catch (err) {
            console.error(`[${sessionId}] contacts.upsert error:`, err.message);
        }
    });

    sock.ev.on('contacts.update', async (updates) => {
        try {
            const updated = await updateExistingContactNames(sessionId, updates);
            if (updated > 0) emitHistorySyncSoon(io, sessionId);
        } catch (err) {
            console.error(`[${sessionId}] contacts.update error:`, err.message);
        }
    });

    sock.ev.on('messaging-history.set', async ({ chats = [], contacts: syncedContacts = [], progress, isLatest, syncType }) => {
        try {
            const [chatUpdates, contactUpdates] = await Promise.all([
                updateExistingChatsFromHistory(sessionId, chats),
                updateExistingContactNames(sessionId, syncedContacts),
            ]);

            if (chatUpdates > 0 || contactUpdates > 0) emitHistorySyncSoon(io, sessionId);
            if (progress != null || isLatest != null) {
                console.log(`[${sessionId}] History sync progress=${progress ?? 'n/a'} isLatest=${isLatest ?? 'n/a'} syncType=${syncType ?? 'n/a'} updates=${chatUpdates + contactUpdates}`);
            }
        } catch (err) {
            console.error(`[${sessionId}] messaging-history.set error:`, err.message);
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

        // ── FRT Tracking: Record first agent response time ──
        // Only fires once per ticket (firstRespondedAt is null) and only for open tickets.
        if (existing && existing.ticketStatus === 'open' && !existing.firstRespondedAt) {
            await prisma.contact.update({
                where: { sessionId_jid: { sessionId, jid } },
                data: { firstRespondedAt: timestamp }
            });
            console.log(`[FRT] ✅ First response recorded for ${jid} at ${timestamp}`);
        }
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
    _ioRef = io; // Store for health check
    const sessions = await prisma.session.findMany({ select: { id: true, name: true } });
<<<<<<< HEAD
    console.log(`[Startup] Restoring ${sessions.length} WA sessions (staggered, 3s apart)...`);

    for (let i = 0; i < sessions.length; i++) {
        const session = sessions[i];
        
        // Skip ghost sessions (no auth files)
        const sessionDir = path.join(AUTH_DIR, session.id);
        const hasAuthFiles = fs.existsSync(sessionDir) && fs.readdirSync(sessionDir).length > 0;
        
        if (!hasAuthFiles) {
            console.log(`[Startup] Skipping ghost session ${session.id} (no auth files). Marking disconnected.`);
            try {
                await prisma.session.update({ where: { id: session.id }, data: { status: 'disconnected' } });
            } catch (dbErr) { }
            continue;
        }

        try {
=======
    for (const session of sessions) {
        try {
            if (!hasStoredAuth(session.id)) {
                await prisma.session.updateMany({ where: { id: session.id }, data: { status: 'disconnected' } });
                console.log(`[Startup] Skipping ${session.id}: no stored WhatsApp auth yet`);
                continue;
            }
>>>>>>> origin/test-1
            await createSession(session.id, session.name, io);
        } catch (err) {
            console.error(`[Startup] Failed to restore ${session.id}:`, err.message);
        }
<<<<<<< HEAD
        // Stagger: wait 3 seconds between sessions to avoid overwhelming WhatsApp servers
        if (i < sessions.length - 1) {
            await new Promise(r => setTimeout(r, 3000));
        }
=======
>>>>>>> origin/test-1
    }

    console.log(`[Startup] ✅ All ${sessions.length} sessions restore initiated.`);

    // Start periodic health check
    startHealthCheck(io);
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

// ──────────── PERIODIC HEALTH CHECK ────────────
// Every 2 minutes, scans for sessions in DB that should be connected
// but don't have an active Baileys socket. Automatically revives them.
let healthCheckInterval = null;

function startHealthCheck(io) {
    if (healthCheckInterval) clearInterval(healthCheckInterval);

    const HEALTH_CHECK_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes

    healthCheckInterval = setInterval(async () => {
        try {
            const dbSessions = await prisma.session.findMany({ select: { id: true, name: true, status: true } });
            let revived = 0;

            for (const session of dbSessions) {
                const hasActiveSocket = activeSessions.has(session.id);
                const isForceDeleted = forceDeletedSessions.has(session.id);
                const authDir = path.join(AUTH_DIR, session.id);
                const hasAuthFiles = fs.existsSync(authDir);

                // Skip sessions that were explicitly deleted or have no auth data
                if (isForceDeleted || !hasAuthFiles) continue;

                // If session has auth files but no active socket → revive it
                if (!hasActiveSocket) {
                    console.log(`[HealthCheck] 🩺 Session ${session.id} (${session.name}) has no active socket. Reviving...`);
                    reconnectAttempts.delete(session.id); // Reset backoff for a fresh start
                    try {
                        await createSession(session.id, session.name, io);
                        revived++;
                    } catch (err) {
                        console.error(`[HealthCheck] Failed to revive ${session.id}:`, err.message);
                    }
                    // Stagger revivals
                    await new Promise(r => setTimeout(r, 3000));
                }
            }

            if (revived > 0) {
                console.log(`[HealthCheck] ✅ Revived ${revived} dead session(s).`);
            }
        } catch (err) {
            console.error('[HealthCheck] Error during health check:', err.message);
        }
    }, HEALTH_CHECK_INTERVAL_MS);

    // Don't let the interval prevent Node.js from exiting during graceful shutdown
    healthCheckInterval.unref();
    console.log(`[HealthCheck] 🩺 Started. Checking every ${HEALTH_CHECK_INTERVAL_MS / 1000}s for dead sessions.`);
}

module.exports = {
    createSession,
    sendMessage,
    getSession,
    deleteSession,
    restoreAllSessions,
    restoreSession,
    newQRSession,
    startHealthCheck,
};
