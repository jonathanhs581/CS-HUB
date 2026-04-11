const express = require('express');
// trigger restart
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

require('dotenv').config();
const helmet = require('helmet');
const compression = require('compression');

const { initDB, dbGet } = require('./db');
const { sendMessage, restoreAllSessions } = require('./sessionManager');
const { verifyToken } = require('./auth');
const { logAudit } = require('./utils/auditLogger');

const app = express();
const server = http.createServer(app);

const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',')
    : ['http://localhost:5173', 'http://localhost:3000'];

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'PUT'],
    },
});

app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(compression());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const path = require('path');
const authMiddleware = require('./middleware/authMiddleware');

// Provide io instance to routers
app.set('io', io);

// Route imports
app.use('/media', express.static(path.join(__dirname, 'media')));
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/users', require('./routes/users.routes'));
app.use('/api/sessions', require('./routes/sessions.routes'));
app.use('/api/settings', require('./routes/settings.routes'));
app.use('/api/canned-responses', require('./routes/canned.routes'));
app.use('/api/audit-logs', require('./routes/audit.routes'));
app.use('/api/monitoring', require('./routes/monitoring.routes'));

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
    } catch (err) {
        console.error('[SocketAuth] ❌ Validation failed:', err.message);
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

// ──────────── GLOBAL ERROR HANDLERS ────────────

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('[GlobalError]', err.message);
    res.status(500).json({ error: 'Internal server error' });
});

// Handle unhandled promise rejections (prevent crash)
process.on('unhandledRejection', (reason) => {
    console.error('[UnhandledRejection]', reason);
});

process.on('uncaughtException', (err) => {
    console.error('\n[UncaughtException] 💥 FATAL CRASH:');
    console.error(err.stack || err);
    
    // Save DB to prevent data loss — use a try/catch to avoid secondary crash
    try {
        const { saveDBNow } = require('./db');
        if (typeof saveDBNow === 'function') {
            console.log('[UncaughtException] 💾 Attempting emergency DB save...');
            saveDBNow();
            console.log('[UncaughtException] ✅ Emergency save completed.');
        }
    } catch (saveErr) {
        console.error('[UncaughtException] ❌ Emergency save failed:', saveErr.message);
    }
    
    // Always exit on uncaughtException — the process state is now undefined
    console.error('[UncaughtException] 👋 Exiting process with code 1\n');
    process.exit(1);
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
