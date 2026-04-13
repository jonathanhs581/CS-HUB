const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, makeCacheableSignalKeyStore, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs').promises;
const qrcode = require('qrcode');
const { dbRun, dbAll, dbGet, saveDB, saveDBNow, dbTransaction } = require('./db');
const { emitToAssignedAndAdmins, emitGlobal, emitToSuperAdmins } = require('./utils/socketRoomManager');


// Store active sockets
const activeSessions = new Map();

// Track reconnect attempts per session (prevent infinite loops)
const reconnectAttempts = new Map();
const MAX_RECONNECT_ATTEMPTS = 3;

// Track participantNames per session for cleanup (prevent memory leak)
const sessionParticipantNames = new Map();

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

    // Custom logger that's quiet but surfaces important info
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
    const existing = dbGet('SELECT id FROM sessions WHERE id = ?', [sessionId]);
    if (existing) {
        dbRun('UPDATE sessions SET status = ? WHERE id = ?', ['scanning', sessionId]);
    } else {
        dbRun('INSERT INTO sessions (id, name, status) VALUES (?, ?, ?)', [sessionId, sessionName, 'scanning']);
    }

    // ─── Helper: process & store a single message ───
    // Cache: participant JID → display name (built from pushName over time)
    const participantNames = new Map();
    
    // Store reference for cleanup when session closes
    sessionParticipantNames.set(sessionId, participantNames);

    function resolveParticipantName(participantJid, pushName) {
        // If we have pushName, cache it and return
        if (pushName) {
            participantNames.set(participantJid, pushName);
            return pushName;
        }

        // Check our in-memory cache
        if (participantNames.has(participantJid)) {
            return participantNames.get(participantJid);
        }

        // Look up in contacts DB (they may have a @s.whatsapp.net entry)
        const phoneJid = participantJid.replace('@lid', '@s.whatsapp.net');
        const fromContacts = dbGet(
            'SELECT name FROM contacts WHERE session_id = ? AND (jid = ? OR jid = ?)',
            [sessionId, participantJid, phoneJid]
        );
        if (fromContacts?.name && !/^\d{10,}$/.test(fromContacts.name)) {
            participantNames.set(participantJid, fromContacts.name);
            return fromContacts.name;
        }

        // Last resort: format the number or show short ID
        const raw = participantJid.split('@')[0];
        // If it looks like a phone number (starts with country code, reasonable length)
        if (/^\d{7,15}$/.test(raw)) {
            return `+${raw}`;
        }
        // LID or other weird ID — show last 4 digits
        return `User-${raw.slice(-4)}`;
    }

    async function processMessage(msg, emitToFrontend = false) {
        if (!msg.message) return;
        const remoteJid = msg.key?.remoteJid;
        if (!remoteJid || remoteJid === 'status@broadcast') return;

        let messageText = extractMessageText(msg);

        // -- Media Extraction logic --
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

        // Resolve sender name
        let sender;
        if (isGroup) {
            const participant = msg.key.participant || '';
            sender = resolveParticipantName(participant, msg.pushName || '');
        } else {
            sender = msg.pushName || remoteJid.split('@')[0];
        }

        const messageId = msg.key.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        if (mediaMessage) {
            try {
                // Check media size before downloading (protect disk space)
                const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024; // 50MB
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

                    // Double-check actual buffer size after download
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
                        const filePath = path.join(__dirname, 'media', folder, uniqueFilename);

                        // Ensure directory exists
                        const dirPath = path.join(__dirname, 'media', folder);
                        if (!fs.existsSync(dirPath)) {
                            fs.mkdirSync(dirPath, { recursive: true });
                        }

                        // Async write to avoid blocking event loop
                        await fsPromises.writeFile(filePath, buffer);
                        media_url = `/media/${folder}/${uniqueFilename}`;

                        if (!messageText) messageText = `[Media: ${media_filename}]`;
                    }
                }
            } catch (err) {
                console.error('Failed to download media:', err.message);
            }
        }

        if (!messageText && !media_url) return;

        // Save/update contact — for groups, don't overwrite group name with participant name
        const existingContact = dbGet('SELECT name, ticket_status, assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, remoteJid]);
        const contactName = existingContact?.name || (isGroup ? (remoteJid.split('@')[0]) : sender);

        dbRun(
            `INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp, unread_count)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(session_id, jid) DO UPDATE SET
                last_message = excluded.last_message,
                last_timestamp = MAX(excluded.last_timestamp, contacts.last_timestamp),
                unread_count = CASE WHEN ? = 0 THEN contacts.unread_count + 1 ELSE contacts.unread_count END,
                name = CASE WHEN contacts.name = '' OR contacts.name IS NULL THEN excluded.name ELSE contacts.name END`,
            [sessionId, remoteJid, contactName, messageText, timestamp, isFromMe ? 0 : 1, isFromMe]
        );

        // Fetch new unread count if it's an incoming message
        let newUnreadCount = 0;
        if (!isFromMe) {
            const updatedContact = dbGet('SELECT unread_count FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, remoteJid]);
            newUnreadCount = updatedContact?.unread_count || 0;
        }

        // Save message — include sender for group messages
        dbRun(
            `INSERT OR IGNORE INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id, media_url, media_type, media_filename, media_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [sessionId, remoteJid, sender, messageText, timestamp, isFromMe, messageId, media_url, media_type, media_filename, media_size]
        );

        // Emit real-time messages to frontend (scoped to assigned agent + super admins)
        if (emitToFrontend) {
            // Determine who this contact is assigned to for scoped emission
            const contactAssignment = dbGet('SELECT assigned_to FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, remoteJid]);
            const assignedTo = contactAssignment?.assigned_to;

            emitToAssignedAndAdmins(io, assignedTo, 'new-message', {
                sessionId, remoteJid, sender, messageText, timestamp,
                isFromMe: Boolean(isFromMe), messageId, isGroup,
                mediaUrl: media_url, mediaType: media_type, mediaFilename: media_filename, mediaSize: media_size
            });

            if (!isFromMe) {
                // Feature: Auto Reopen Logic - Wrapped in transaction to prevent race condition
                let ticketJustReopened = false;
                if (existingContact?.ticket_status === 'closed') {
                    ticketJustReopened = true;
                    const { logAudit } = require('./utils/auditLogger');
                    const reopenTs = Math.floor(Date.now() / 1000);
                    let keepAssigned = false;
                    let updatedContact = null;

                    // Use transaction to ensure atomicity
                    dbTransaction(() => {
                        // Re-fetch contact to ensure it's still closed (race condition check)
                        // Combined query: contact + agent status + ticket count in one JOIN
                        const currentContact = dbGet('SELECT c.ticket_status, c.assigned_to, u.status as agent_status, tc.count as agent_ticket_count FROM contacts c LEFT JOIN users u ON u.id = c.assigned_to LEFT JOIN (SELECT assigned_to, COUNT(*) as count FROM contacts WHERE ticket_status = ? GROUP BY assigned_to) tc ON tc.assigned_to = c.assigned_to WHERE c.session_id = ? AND c.jid = ?', ['open', sessionId, remoteJid]);
                        if (!currentContact || currentContact.ticket_status !== 'closed') {
                            console.log(`[${sessionId}] ℹ️  Ticket already reopened by another process, skipping`);
                            return;
                        }

                        if (currentContact.assigned_to) {
                            const maxSetting = dbGet("SELECT value FROM system_settings WHERE key='max_tickets_per_agent'");
                            const maxTickets = parseInt(maxSetting?.value || '20');
                            
                            if (currentContact.agent_status === 'online' && (currentContact.agent_ticket_count || 0) < maxTickets) {
                                keepAssigned = true;
                            }
                        }

                        if (keepAssigned) {
                            dbRun("UPDATE contacts SET ticket_status = 'open', assigned_at = ? WHERE session_id = ? AND jid = ?", [reopenTs, sessionId, remoteJid]);
                        } else {
                            dbRun("UPDATE contacts SET ticket_status = 'open', assigned_to = NULL, assigned_at = NULL WHERE session_id = ? AND jid = ?", [sessionId, remoteJid]);
                        }

                        const sysMsgId = `sys_${Date.now()}_${Math.random().toString(36).substring(2,6)}`;
                        const sysText = "⚠️ Tiket otomatis dibuka kembali karena pesan baru dari pelanggan";
                        dbRun(
                            "INSERT INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            [sessionId, remoteJid, 'system', sysText, reopenTs, 0, sysMsgId]
                        );

                        // Fetch updated contact after transaction
                        updatedContact = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, remoteJid]);
                    });

                    if (updatedContact) {
                        logAudit({ userId: 'system', userName: 'System', userRole: 'system', action: 'ticket_auto_reopened', targetType: 'contact', targetId: remoteJid, targetLabel: contactName, detail: keepAssigned ? "Reassigned to " + existingContact.assigned_to : 'Unassigned/Pool' });

                        emitToAssignedAndAdmins(io, updatedContact?.assigned_to, 'ticket-reopened', { sessionId, jid: remoteJid, reopenedBy: 'system', contact: updatedContact });
                        
                        emitToAssignedAndAdmins(io, updatedContact?.assigned_to, 'new-message', {
                            sessionId, remoteJid, sender: 'system', messageText: "⚠️ Tiket otomatis dibuka kembali karena pesan baru dari pelanggan", timestamp: reopenTs,
                            isFromMe: false, messageId: `sys_${reopenTs}`, isGroup: false
                        });
                    }
                }

                // Scoped unread update: only to assigned agent + super admins
                emitToAssignedAndAdmins(io, assignedTo, 'unread-update', {
                    sessionId,
                    remoteJid,
                    unreadCount: newUnreadCount
                });

                // Auto-assign: only for incoming 1:1 (non-group) messages
                // Skip if ticket was just reopened — reopen logic already handled assignment
                if (!isGroup && !ticketJustReopened) {
                    const contact = dbGet(
                        'SELECT assigned_to FROM contacts WHERE session_id=? AND jid=?',
                        [sessionId, remoteJid]
                    );
                    if (!contact?.assigned_to) {
                        const { autoAssignContact } = require('./utils/autoAssign');
                        autoAssignContact(sessionId, remoteJid, io);
                    }
                }
            }
        }
    }

    // ─── Connection updates ───
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log(`[${sessionId}] ✅ QR code received!`);
            try {
                const qrDataUrl = await qrcode.toDataURL(qr, { width: 300 });
                console.log(`[${sessionId}] ✅ Emitting QR to clients (${qrDataUrl.length} bytes)`);
                dbRun('UPDATE sessions SET status = ? WHERE id = ?', ['scanning', sessionId]);
                io.emit('qr', { sessionId, qr: qrDataUrl });
                emitGlobal(io, 'connection-status', { sessionId, status: 'scanning' });
            } catch (err) {
                console.error(`[${sessionId}] QR conversion error:`, err.message);
            }
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const reason = lastDisconnect?.error?.message || 'Unknown';
            console.log(`[${sessionId}] Connection closed. Code: ${statusCode}, Reason: ${reason}`);

            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
            dbRun('UPDATE sessions SET status = ? WHERE id = ?', ['disconnected', sessionId]);
            emitGlobal(io, 'connection-status', { sessionId, status: 'disconnected' });
            activeSessions.delete(sessionId);

            // Cleanup participantNames Map to prevent memory leak
            const participantNames = sessionParticipantNames.get(sessionId);
            if (participantNames) {
                participantNames.clear();
                sessionParticipantNames.delete(sessionId);
                console.log(`[${sessionId}] ✅ Cleaned up participantNames Map (${participantNames.size} entries freed)`);
            }

            if (shouldReconnect) {
                const attempts = (reconnectAttempts.get(sessionId) || 0) + 1;
                reconnectAttempts.set(sessionId, attempts);
                if (attempts <= MAX_RECONNECT_ATTEMPTS) {
                    const delay = Math.min(attempts * 5000, 15000);
                    console.log(`[${sessionId}] Reconnecting (attempt ${attempts}/${MAX_RECONNECT_ATTEMPTS}) in ${delay / 1000}s...`);
                    setTimeout(() => {
                        createSession(sessionId, sessionName, io).catch((err) => {
                            console.error(`[${sessionId}] Reconnect failed:`, err.message);
                        });
                    }, delay);
                } else {
                    console.log(`[${sessionId}] Max reconnect attempts reached.`);
                }
            } else {
                console.log(`[${sessionId}] Logged out. Cleaning auth.`);
                if (fs.existsSync(sessionDir)) {
                    fs.rmSync(sessionDir, { recursive: true, force: true });
                }
            }
        }

        if (connection === 'open') {
            console.log(`[${sessionId}] ✅ Connected to WhatsApp!`);
            reconnectAttempts.delete(sessionId);
            dbRun('UPDATE sessions SET status = ? WHERE id = ?', ['connected', sessionId]);
            emitGlobal(io, 'connection-status', { sessionId, status: 'connected' });
        }
    });

    sock.ev.on('creds.update', saveCreds);

    // ─── Messages ───
    sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
        const isRealTime = type === 'notify';

        // DROP history sync messages entirely — only process real-time (post-connect)
        if (!isRealTime) {
            console.log(`[${sessionId}] messages.upsert: type=${type}, count=${msgs.length} — SKIPPED (history)`);
            return;
        }

        console.log(`[${sessionId}] messages.upsert: type=notify, count=${msgs.length}`);
        for (const msg of msgs) {
            try {
                await processMessage(msg, true);
            } catch (err) {
                console.error(`[${sessionId}] processMessage error (skipped):`, err.message);
            }
        }
        saveDB();
    });

    // ─── Chats (conversation list) ───
    sock.ev.on('chats.upsert', (chats) => {
        console.log(`[${sessionId}] 📋 chats.upsert: ${chats.length} chats`);
        for (const chat of chats) {
            if (!chat.id || chat.id === 'status@broadcast') continue;
            const name = chat.name || chat.id.split('@')[0];
            const lastTs = chat.conversationTimestamp
                ? (typeof chat.conversationTimestamp === 'object'
                    ? (chat.conversationTimestamp.low || Number(chat.conversationTimestamp))
                    : Number(chat.conversationTimestamp))
                : 0;
            const lastMsg = chat.lastMessage?.message
                ? (extractMessageText(chat.lastMessage) || '')
                : '';
            // Bug Konyol Fix: Use ON CONFLICT DO UPDATE to preserve assigned_to, ticket_status, tag, etc.
            dbRun(
                `INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp, ticket_status)
                 VALUES (?, ?, ?, ?, ?, 'closed')
                 ON CONFLICT(session_id, jid) DO UPDATE SET
                    name = CASE WHEN contacts.name = '' OR contacts.name IS NULL THEN excluded.name ELSE contacts.name END,
                    last_message = CASE WHEN excluded.last_message != '' THEN excluded.last_message ELSE contacts.last_message END,
                    last_timestamp = MAX(excluded.last_timestamp, contacts.last_timestamp)`,
                [sessionId, chat.id, name, lastMsg, lastTs]
            );
        }
        saveDB();
        emitGlobal(io, 'history-sync', { sessionId });
    });

    sock.ev.on('chats.update', (updates) => {
        console.log(`[${sessionId}] 📋 chats.update: ${updates.length} updates`);
        for (const update of updates) {
            if (!update.id || update.id === 'status@broadcast') continue;
            // Update existing contact's timestamp if newer
            const existing = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, update.id]);
            if (existing && update.conversationTimestamp) {
                const newTs = typeof update.conversationTimestamp === 'object'
                    ? (update.conversationTimestamp.low || Number(update.conversationTimestamp))
                    : Number(update.conversationTimestamp);
                if (newTs > (existing.last_timestamp || 0)) {
                    dbRun('UPDATE contacts SET last_timestamp = ? WHERE session_id = ? AND jid = ?',
                        [newTs, sessionId, update.id]);
                }
            }
        }
        saveDB();
    });

    // ─── Contacts ───
    sock.ev.on('contacts.upsert', (contacts) => {
        console.log(`[${sessionId}] 👤 contacts.upsert: ${contacts.length} contacts`);
        for (const contact of contacts) {
            if (!contact.id || contact.id === 'status@broadcast') continue;
            const name = contact.name || contact.notify || contact.id.split('@')[0];
            // Only update the name, don't overwrite message data
            const existing = dbGet('SELECT * FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, contact.id]);
            if (existing) {
                dbRun('UPDATE contacts SET name = ? WHERE session_id = ? AND jid = ?',
                    [name, sessionId, contact.id]);
            } else {
                dbRun('INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp, ticket_status) VALUES (?, ?, ?, ?, ?, ?)',
                    [sessionId, contact.id, name, '', 0, 'closed']);
            }
        }
        saveDB();
        emitGlobal(io, 'history-sync', { sessionId });
    });

    sock.ev.on('contacts.update', (updates) => {
        for (const update of updates) {
            if (!update.id) continue;
            const name = update.name || update.notify;
            if (name) {
                dbRun('UPDATE contacts SET name = ? WHERE session_id = ? AND jid = ?',
                    [name, sessionId, update.id]);
            }
        }
        saveDB();
    });

    // ─── History sync (Baileys 6.x) ───
    // ARCHITECTURE DECISION: We DROP past history entirely.
    // Only contact names are synced (lightweight). Chats and messages are skipped
    // to prevent event loop blocking on first connect.
    sock.ev.on('messaging-history.set', ({ chats, contacts: syncedContacts, messages: syncedMsgs, isLatest }) => {
        const chatCount = chats?.length || 0;
        const contactCount = syncedContacts?.length || 0;
        const msgCount = syncedMsgs?.length || 0;
        console.log(`[${sessionId}] 📋 messaging-history.set: ${chatCount} chats (SKIPPED), ${contactCount} contacts (names only), ${msgCount} msgs (SKIPPED), isLatest=${isLatest}`);

        // Only sync contact names — this is lightweight and useful for display
        if (syncedContacts && syncedContacts.length > 0) {
            for (const contact of syncedContacts) {
                try {
                    if (!contact.id || contact.id === 'status@broadcast') continue;
                    const name = contact.name || contact.notify || contact.id.split('@')[0];
                    const existing = dbGet('SELECT id FROM contacts WHERE session_id = ? AND jid = ?', [sessionId, contact.id]);
                    if (!existing) {
                        dbRun('INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp, ticket_status) VALUES (?, ?, ?, ?, ?, ?)',
                            [sessionId, contact.id, name, '', 0, 'closed']);
                    } else if (name !== contact.id.split('@')[0]) {
                        dbRun('UPDATE contacts SET name = ? WHERE session_id = ? AND jid = ?',
                            [name, sessionId, contact.id]);
                    }
                } catch (err) {
                    console.error(`[${sessionId}] Contact sync error (skipped):`, err.message);
                }
            }
            saveDB();
        }

        // Chats and messages are intentionally NOT processed.
        // New tickets will only appear from real-time messages.upsert (type=notify).
    });

    return sock;
}

/**
 * Send a message
 */
async function sendMessage(sessionId, jid, text) {
    console.log(`[sendMessage] sessionId=${sessionId}, jid=${jid}, textLength=${text?.length}`);
    const sock = activeSessions.get(sessionId);
    if (!sock) {
        console.error(`[sendMessage] ❌ Session ${sessionId} not found`);
        throw new Error('Session not found or not connected');
    }

    const isGroup = jid.endsWith('@g.us');

    const doSend = async () => {
        console.log(`[sendMessage] 🚀 Sending to Baileys...`);
        const result = await sock.sendMessage(jid, { text });
        console.log(`[sendMessage] ✅ Baileys success:`, JSON.stringify(result?.key));
        return result;
    };

    let result;
    try {
        // For groups: pre-fetch metadata to ensure sender keys are distributed
        if (isGroup) {
            try {
                console.log(`[sendMessage] 📋 Pre-fetching group metadata for ${jid}...`);
                await sock.groupMetadata(jid);
                console.log(`[sendMessage] ✅ Group metadata fetched`);
            } catch (metaErr) {
                console.warn(`[sendMessage] ⚠️ Could not prefetch group metadata: ${metaErr.message}`);
            }
        }

        result = await doSend();
    } catch (err) {
        console.error(`[sendMessage] ❌ Baileys error:`, err.message);

        // If not-acceptable for a group, wait a bit then retry once
        if (isGroup && err.message?.includes('not-acceptable')) {
            console.log(`[sendMessage] 🔄 Retrying group send after 1s...`);
            await new Promise(r => setTimeout(r, 1000));
            try {
                result = await doSend();
            } catch (retryErr) {
                console.error(`[sendMessage] ❌ Retry also failed:`, retryErr.message);
                throw retryErr;
            }
        } else {
            throw err;
        }
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const messageId = result.key.id;

    dbRun(
        `INSERT OR IGNORE INTO messages (session_id, remote_jid, sender, message_text, timestamp, is_from_me, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, jid, 'me', text, timestamp, 1, messageId]
    );
    // Avoid overwriting group name with raw number JID if contact already exists
    dbRun(
        `INSERT INTO contacts (session_id, jid, name, last_message, last_timestamp)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(session_id, jid) DO UPDATE SET
            last_message = excluded.last_message,
            last_timestamp = excluded.last_timestamp`,
        [sessionId, jid, jid.split('@')[0], text, timestamp]
    );
    saveDB();

    return { messageId, timestamp };
}



function getSession(sessionId) {
    return activeSessions.get(sessionId);
}

function deleteSession(sessionId) {
    const sock = activeSessions.get(sessionId);
    if (sock) {
        try { sock.end(); } catch (e) { }
        activeSessions.delete(sessionId);
    }
    reconnectAttempts.delete(sessionId);

    // Cleanup participantNames Map to prevent memory leak
    const participantNames = sessionParticipantNames.get(sessionId);
    if (participantNames) {
        participantNames.clear();
        sessionParticipantNames.delete(sessionId);
        console.log(`[${sessionId}] ✅ Cleaned up participantNames Map in deleteSession`);
    }

    const sessionDir = path.join(AUTH_DIR, sessionId);
    if (fs.existsSync(sessionDir)) {
        fs.rmSync(sessionDir, { recursive: true, force: true });
    }
    dbRun('DELETE FROM sessions WHERE id = ?', [sessionId]);
    dbRun('DELETE FROM contacts WHERE session_id = ?', [sessionId]);
    dbRun('DELETE FROM messages WHERE session_id = ?', [sessionId]);
    saveDBNow();
}

async function restoreAllSessions(io) {
    const sessions = dbAll('SELECT id, name FROM sessions');
    console.log(`[Startup] Found ${sessions.length} sessions to restore`);
    for (const session of sessions) {
        console.log(`[Startup] Restoring: ${session.name} (${session.id})`);
        try {
            await createSession(session.id, session.name, io);
        } catch (err) {
            console.error(`[Startup] Failed to restore ${session.id}:`, err.message);
        }
    }
}

async function restoreSession(sessionId, io) {
    const session = dbGet('SELECT id, name FROM sessions WHERE id = ?', [sessionId]);
    if (!session) throw new Error('Session not found');
    const existingSock = activeSessions.get(sessionId);
    if (existingSock) {
        try { existingSock.end(); } catch (e) { }
        activeSessions.delete(sessionId);
    }
    reconnectAttempts.delete(sessionId);

    // Cleanup participantNames Map to prevent memory leak
    const participantNames = sessionParticipantNames.get(sessionId);
    if (participantNames) {
        participantNames.clear();
        sessionParticipantNames.delete(sessionId);
        console.log(`[${sessionId}] ✅ Cleaned up participantNames Map in restoreSession`);
    }

    await createSession(session.id, session.name, io);
    return { id: session.id, name: session.name, status: 'scanning' };
}

async function newQRSession(sessionId, io) {
    const session = dbGet('SELECT id, name FROM sessions WHERE id = ?', [sessionId]);
    if (!session) throw new Error('Session not found');
    const existingSock = activeSessions.get(sessionId);
    if (existingSock) {
        try { existingSock.end(); } catch (e) { }
        activeSessions.delete(sessionId);
    }
    reconnectAttempts.delete(sessionId);

    // Cleanup participantNames Map to prevent memory leak
    const participantNames = sessionParticipantNames.get(sessionId);
    if (participantNames) {
        participantNames.clear();
        sessionParticipantNames.delete(sessionId);
        console.log(`[${sessionId}] ✅ Cleaned up participantNames Map in newQRSession`);
    }

    const sessionDir = path.join(AUTH_DIR, sessionId);
    if (fs.existsSync(sessionDir)) {
        fs.rmSync(sessionDir, { recursive: true, force: true });
    }
    await createSession(session.id, session.name, io);
    return { id: session.id, name: session.name, status: 'scanning' };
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
