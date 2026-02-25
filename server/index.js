const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const crypto = require('crypto');
const { initDB, dbRun, dbAll, dbGet, saveDBNow } = require('./db');
const { createSession, sendMessage, deleteSession, restoreAllSessions, restoreSession, newQRSession } = require('./sessionManager');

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

// ──────────── REST API ────────────

// List all sessions
app.get('/api/sessions', (req, res) => {
    const sessions = dbAll('SELECT * FROM sessions ORDER BY created_at ASC');
    res.json(sessions);
});

// Create a new session
app.post('/api/sessions', (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Session name is required' });
        }
        const sessionId = 'wa_' + crypto.randomBytes(6).toString('hex');
        console.log(`[API] Creating session: ${sessionId} (${name.trim()})`);

        // Respond IMMEDIATELY so client gets the sessionId BEFORE any QR arrives
        res.json({ id: sessionId, name: name.trim(), status: 'scanning' });

        // Start Baileys session in the background (fire-and-forget)
        createSession(sessionId, name.trim(), io).catch((err) => {
            console.error(`[API] Background session creation failed for ${sessionId}:`, err.message);
        });
    } catch (err) {
        console.error('Error creating session:', err);
        res.status(500).json({ error: err.message });
    }
});

// Delete a session
app.delete('/api/sessions/:id', (req, res) => {
    try {
        deleteSession(req.params.id);
        io.emit('session-deleted', { sessionId: req.params.id });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Reconnect an existing session
app.post('/api/sessions/:id/reconnect', async (req, res) => {
    try {
        const result = await restoreSession(req.params.id, io);
        res.json(result);
    } catch (err) {
        console.error('Error reconnecting:', err);
        res.status(500).json({ error: err.message });
    }
});

// Generate a new QR for a session (clears auth, forces re-scan)
app.post('/api/sessions/:id/new-qr', async (req, res) => {
    try {
        const result = await newQRSession(req.params.id, io);
        res.json(result);
    } catch (err) {
        console.error('Error generating new QR:', err);
        res.status(500).json({ error: err.message });
    }
});

// Rename a session
app.patch('/api/sessions/:id/rename', (req, res) => {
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

// Get contacts for a session
app.get('/api/sessions/:id/contacts', (req, res) => {
    const contacts = dbAll(
        'SELECT * FROM contacts WHERE session_id = ? ORDER BY last_timestamp DESC',
        [req.params.id]
    );
    res.json(contacts);
});

// Get messages for a contact in a session (paginated, latest 200)
app.get('/api/sessions/:id/messages/:jid', (req, res) => {
    const limit = parseInt(req.query.limit) || 200;
    const before = parseInt(req.query.before) || 0; // timestamp for pagination

    let sql, params;
    if (before > 0) {
        sql = 'SELECT * FROM messages WHERE session_id = ? AND remote_jid = ? AND timestamp < ? ORDER BY timestamp DESC LIMIT ?';
        params = [req.params.id, req.params.jid, before, limit];
    } else {
        sql = 'SELECT * FROM messages WHERE session_id = ? AND remote_jid = ? ORDER BY timestamp DESC LIMIT ?';
        params = [req.params.id, req.params.jid, limit];
    }

    const messages = dbAll(sql, params).reverse(); // Reverse to get chronological order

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
app.post('/api/sessions/:id/contacts/:jid/read', (req, res) => {
    try {
        dbRun(
            'UPDATE contacts SET unread_count = 0 WHERE session_id = ? AND jid = ?',
            [req.params.id, req.params.jid]
        );
        saveDB(); // Debounced save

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

// ──────────── SOCKET.IO ────────────

io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    socket.on('send-message', async ({ sessionId, jid, text }) => {
        console.log(`[socket] send-message from ${socket.id}: sessionId=${sessionId}, jid=${jid}, textLength=${text?.length}`);
        try {
            const result = await sendMessage(sessionId, jid, text);
            console.log(`[send-message] ✅ Sent! messageId=${result.messageId}`);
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
