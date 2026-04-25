const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

require('dotenv').config();
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const { initDB, prisma } = require('./db');
const { sendMessage, restoreAllSessions } = require('./sessionManager');
const { verifyToken } = require('@clerk/backend');
const { logAudit } = require('./utils/auditLogger');
const { findOrCreateUser } = require('./middleware/authMiddleware');

// ──────────── STARTUP READINESS FLAG ────────────
// Prevents Socket.IO auth and routes from hitting uninitialized DB
let isReady = false;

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
    pingInterval: 25000, // Send ping every 25s
    pingTimeout: 20000,  // Close connection if no pong in 20s (detect zombie connections)
});

app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(compression());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// ──────────── RATE LIMITING (C-2 Security Fix) ────────────
const globalLimiter = rateLimit({
    windowMs: 60 * 1000,   // 1 minute window
    max: 100,              // 100 requests per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
    // /auth/me is the client bootstrap identity check. Blocking it because
    // unrelated polling hit the shared IP limit causes false sync failures.
    skip: (req) => req.method === 'GET' && req.path === '/auth/me',
});
app.use('/api/', globalLimiter);

// Strict limiter for user management (prevents Clerk API quota burn)
const userMgmtLimiter = rateLimit({ windowMs: 60_000, max: 60, message: { error: 'Rate limit exceeded on user management' } });
app.use('/api/users', userMgmtLimiter);

// Media upload limiter
const uploadLimiter = rateLimit({ windowMs: 60_000, max: 20, message: { error: 'Too many uploads, slow down' } });
app.use('/api/sessions/:id/send-media', uploadLimiter);

// ──────────── REQUEST LOGGING MIDDLEWARE ────────────
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`[HTTP] ${req.method} ${req.originalUrl} → ${res.statusCode} (${duration}ms)`);
    });
    next();
});

const authMiddleware = require('./middleware/authMiddleware');

// Provide io instance to routers
app.set('io', io);

// ──────────── HEALTH CHECK ENDPOINT ────────────
app.get('/api/health', (req, res) => {
    const dbStatus = isReady ? 'connected' : 'initializing';
    res.json({
        status: 'OK',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        database: dbStatus,
        memory: {
            rss: `${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
            heapUsed: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
        },
    });
});

// Route imports
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/users', require('./routes/users.routes'));
app.use('/api/sessions', require('./routes/sessions.routes'));
app.use('/api/settings', require('./routes/settings.routes'));
app.use('/api/canned-responses', require('./routes/canned.routes'));
app.use('/api/audit-logs', require('./routes/audit.routes'));
app.use('/api/monitoring', require('./routes/monitoring.routes'));
app.use('/api/dashboard', require('./routes/dashboard.routes'));

// ──────────── SOCKET.IO ────────────

const { addSocket, removeSocket, markUserOnline, markUserOffline } = require('./utils/socketRoomManager');
const { assignPendingContactsToAgent } = require('./utils/autoAssign');
const { ROLES } = require('./utils/constants');

// Clerk token authentication middleware for Socket.IO
io.use(async (socket, next) => {
    if (!isReady) {
        console.warn('[SocketAuth] ⚠️  Rejected connection — server not ready yet');
        return next(new Error('Server starting up, please retry'));
    }

    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Unauthorized'));

    try {
        const payload = await verifyToken(token, {
            secretKey: process.env.CLERK_SECRET_KEY,
            authorizedParties: allowedOrigins,
        });

        if (!payload.sub) return next(new Error('Unauthorized'));

        const user = await findOrCreateUser(payload);

        // Block unset users from establishing socket connections
        if (user.role === ROLES.UNSET) {
            return next(new Error('Account pending approval'));
        }

        socket.user = {
            userId: user.id,
            role: user.role,
            name: user.name || 'Unknown',
        };
        next();
    } catch (err) {
        console.error('[SocketAuth] ❌ Validation failed:', err.message);
        next(new Error('Unauthorized'));
    }
});

io.on('connection', (socket) => {
    const { userId, role, name } = socket.user;
    console.log(`[Socket] ✅ Connected: ${socket.id} | user=${userId} | role=${role} | name=${name}`);

    // ── 1. Join role-based rooms ──
    if (role === ROLES.SUPER_ADMIN) {
        socket.join('superadmin');
        console.log(`[Socket] 👑 ${name} joined 'superadmin' room`);
    } else {
        socket.join(`agent_${userId}`);
        console.log(`[Socket] 🎧 ${name} joined 'agent_${userId}' room`);
    }

    // ── 2. Register in online tracking ──
    addSocket(userId, socket.id);
    markUserOnline(io, userId).catch(err => console.error('[Socket] markUserOnline error:', err.message));

    // ── 3. Auto-assign pending tickets when an agent comes online ──
    if (role === ROLES.AGENT) {
        setImmediate(() => assignPendingContactsToAgent(userId, io));
    }

    // ── 4. Send-message handler (H-2: Auth check + Socket throttle) ──
    const msgTimestamps = [];
    socket.on('send-message', async ({ sessionId, jid, text }) => {
        console.log(`[socket] send-message from ${socket.id}: sessionId=${sessionId}, jid=${jid}, textLength=${text?.length}`);

        // Socket-level rate throttle: max 30 messages per minute per connection
        const now = Date.now();
        msgTimestamps.push(now);
        while (msgTimestamps.length > 0 && msgTimestamps[0] < now - 60000) msgTimestamps.shift();
        if (msgTimestamps.length > 30) {
            return socket.emit('message-error', { error: 'Rate limit exceeded. Max 30 messages/minute.' });
        }

        try {
            // H-2: Authorization — agents can only message contacts assigned to them
            if (socket.user.role === ROLES.AGENT) {
                const contact = await prisma.contact.findUnique({
                    where: { sessionId_jid: { sessionId, jid } },
                    select: { assignedTo: true }
                });
                if (!contact || contact.assignedTo !== socket.user.userId) {
                    return socket.emit('message-error', { error: 'You are not assigned to this contact' });
                }
            }

            const result = await sendMessage(sessionId, jid, text);
            console.log(`[send-message] ✅ Sent! messageId=${result.messageId}`);
            logAudit({ userId: socket.user.userId, userName: socket.user.name, userRole: socket.user.role, action: 'message_sent', targetType: 'contact', targetId: jid, detail: (text || '').substring(0, 50), ipAddress: socket.handshake.address }).catch(() => {});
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
            socket.emit('message-error', { error: 'Failed to send message' });
        }
    });

    // ── 5. Disconnect handler — online tracking + DB status sync ──
    socket.on('disconnect', () => {
        console.log(`[Socket] ❌ Disconnected: ${socket.id} | user=${userId}`);
        const isFullyOffline = removeSocket(userId, socket.id);
        if (isFullyOffline) {
            markUserOffline(io, userId).catch(err => console.error('[Socket] markUserOffline error:', err.message));
            console.log(`[Socket] 📴 ${name} is FULLY OFFLINE (no remaining tabs)`);
        } else {
            console.log(`[Socket] ℹ️  ${name} still has other active tabs`);
        }
    });
});

// ──────────── GLOBAL ERROR HANDLERS ────────────

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Global Express error handler (4 args required for Express to recognize it)
app.use((err, req, res, next) => {
    console.error('[GlobalError]', err.stack || err.message);
    if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ──────────── CRASH LOG UTILITY ────────────
const CRASH_LOG_PATH = path.join(__dirname, 'crash.log');

function writeCrashLog(type, err) {
    try {
        const timestamp = new Date().toISOString();
        const entry = `\n[${timestamp}] ${type}\n${err?.stack || err}\n${'─'.repeat(60)}\n`;
        fs.appendFileSync(CRASH_LOG_PATH, entry);
    } catch (_) { /* best-effort — don't crash while logging a crash */ }
}

// ──────────── PROCESS-LEVEL ERROR HANDLERS (P1-8 Audit Fix) ────────────

// Handle unhandled promise rejections — log but DON'T crash
process.on('unhandledRejection', (reason, promise) => {
    console.error('\n[UnhandledRejection] ⚠️  Promise rejection not caught:');
    console.error(reason?.stack || reason);
    writeCrashLog('UnhandledRejection', reason);
    // Do NOT exit — the server can usually recover from rejected promises
});

// Track sequential crashes to prevent infinite restart loops
let uncaughtCount = 0;
let lastUncaughtTime = 0;

process.on('uncaughtException', (err, origin) => {
    const now = Date.now();
    console.error('\n[UncaughtException] 💥 FATAL ERROR:');
    console.error('  Origin:', origin);
    console.error(err.stack || err);
    writeCrashLog(`UncaughtException (origin: ${origin})`, err);

    // Emergency DB save — no longer needed for Prisma
    // (Prisma writes are immediate, so state isn't lost on crash)
    console.log('[UncaughtException] ✅ Emergency DB state is safe with Postgres.');

    // Track rapid sequential crashes (3 within 30s = bail out)
    if (now - lastUncaughtTime < 30000) {
        uncaughtCount++;
    } else {
        uncaughtCount = 1;
    }
    lastUncaughtTime = now;

    if (uncaughtCount >= 3) {
        console.error('[UncaughtException] 🛑 3 crashes in 30s — process state is unrecoverable. Shutting down.');
        gracefulShutdown('UNCAUGHT_EXCEPTION_FLOOD');
        return;
    }

    // For a single uncaught exception, log it but try to keep running.
    // If it's a known-fatal type (e.g., out-of-memory, cannot allocate), exit.
    const fatalPatterns = ['ENOMEM', 'ERR_IPC_CHANNEL_CLOSED', 'ERR_WORKER_OUT_OF_MEMORY'];
    const isTrulyFatal = fatalPatterns.some(p => (err.code || err.message || '').includes(p));

    if (isTrulyFatal) {
        console.error('[UncaughtException] 🛑 Fatal system error — shutting down gracefully.');
        gracefulShutdown('FATAL_UNCAUGHT_EXCEPTION');
    } else {
        console.error('[UncaughtException] ⚠️  Non-fatal — server will attempt to continue running.\n');
    }
});

// ──────────── GRACEFUL SHUTDOWN ────────────
let isShuttingDown = false;

function gracefulShutdown(reason = 'UNKNOWN') {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n[Shutdown] 🔄 Graceful shutdown initiated (reason: ${reason})`);

    // 1. Stop accepting new connections
    server.close(() => {
        console.log('[Shutdown] ✅ HTTP server closed — no more connections.');
    });

    // 2. Close all Socket.IO connections
    try {
        io.disconnectSockets(true);
        console.log('[Shutdown] ✅ Socket.IO sockets disconnected.');
    } catch (_) {}

    // 3. Emergency DB save
    // (No longer needed with Prisma/Postgres, state is automatically saved)
    console.log('[Shutdown] 💾 Database state is preserved with Postgres.');

    // 4. Allow 5 seconds for drain, then force exit
    setTimeout(() => {
        console.error('[Shutdown] ⏰ Drain timeout reached — forcing exit.');
        process.exit(1);
    }, 5000).unref();
}

// ──────────── START ────────────

const PORT = process.env.PORT || 3001;

async function start() {
    await initDB();
    isReady = true; // DB initialized — allow Socket.IO auth
    console.log('[Startup] ✅ Database initialized. Server is ready.');

    server.listen(PORT, () => {
        console.log(`\n🚀 WA Dashboard server running on http://localhost:${PORT}\n`);
        
        // Restore WhatsApp sessions in background — errors should NOT crash the server
        restoreAllSessions(io).catch((err) => {
            console.error('[Startup] ❌ restoreAllSessions failed (non-fatal):', err.message);
            writeCrashLog('restoreAllSessions', err);
        });
    });
}

start().catch((err) => {
    console.error('[Startup] 💥 FATAL: Server failed to start:', err.stack || err);
    writeCrashLog('StartupFailure', err);
    process.exit(1);
});
