import './instrument'
import express from 'express'
import http from 'node:http'
import { Server } from 'socket.io'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import 'dotenv/config'
import './config/validateEnv'
import * as Sentry from '@sentry/node'
import helmet from 'helmet'
import compression from 'compression'
import rateLimit from 'express-rate-limit'

import { initDB, prisma } from './db'
import {
  sendMessage,
  restoreAllSessions,
  stopSessionManager,
} from './sessionManager'
import { verifyToken } from '@clerk/backend'
import { logAudit } from './utils/auditLogger'
import { findOrCreateUser } from './middleware/authMiddleware'
import {
  addSocket,
  removeSocket,
  markUserOnline,
  markUserOffline,
  joinTenantRooms,
} from './utils/socketRoomManager'
import { assignPendingContactsToAgent } from './utils/autoAssign'
import { DEFAULT_TENANT, ROLES } from './utils/constants'

import authRoutes from './routes/auth.routes'
import usersRoutes from './routes/users.routes'
import sessionsRoutes from './routes/sessions.routes'
import settingsRoutes from './routes/settings.routes'
import cannedRoutes from './routes/canned.routes'
import auditRoutes from './routes/audit.routes'
import monitoringRoutes from './routes/monitoring.routes'
import dashboardRoutes from './routes/dashboard.routes'
import mediaRoutes from './routes/media.routes'

let isReady = false
let isShuttingDown = false

const app = express()
const server = http.createServer(app)

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',')
  : ['http://localhost:5173', 'http://localhost:3000']

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'PUT'],
  },
  pingInterval: 25000,
  pingTimeout: 20000,
})

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-origin' },
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } },
  })
)
app.use(compression())
app.use(cors({ origin: allowedOrigins }))
app.use(express.json({ limit: '1mb' }))

app.set('trust proxy', 1)

const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
})
app.use('/api/', globalLimiter)

const userMgmtLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  message: { error: 'Rate limit exceeded on user management' },
})
app.use('/api/users', userMgmtLimiter)

const uploadLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: { error: 'Too many uploads, slow down' },
})
app.use('/api/sessions/:id/send-media', uploadLimiter)

app.use((req, res, next) => {
  const start = Date.now()
  res.on('finish', () => {
    const duration = Date.now() - start
    console.log(
      `[HTTP] ${req.method} ${req.path} -> ${res.statusCode} (${duration}ms)`
    )
  })
  next()
})

app.set('io', io)

app.get('/api/health', (_req, res) => {
  const dbStatus = isReady ? 'connected' : 'initializing'
  res.json({
    status: 'OK',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database: dbStatus,
    ready: isReady && !isShuttingDown,
    memory: {
      rss: `${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
      heapUsed: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
    },
  })
})

app.get('/api/ready', async (_req, res) => {
  if (!isReady || isShuttingDown) {
    return res.status(503).json({
      status: 'NOT_READY',
      ready: false,
      database: isReady ? 'connected' : 'initializing',
    })
  }

  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({
      status: 'READY',
      ready: true,
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[Readiness] Database check failed:', (err as Error).message)
    res.status(503).json({
      status: 'NOT_READY',
      ready: false,
      database: 'unavailable',
    })
  }
})

app.use('/api/auth', authRoutes)
app.use('/api/users', usersRoutes)
app.use('/api/sessions', sessionsRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/canned-responses', cannedRoutes)
app.use('/api/audit-logs', auditRoutes)
app.use('/api/monitoring', monitoringRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/media', mediaRoutes)

Sentry.setupExpressErrorHandler(app)

io.use(async (socket, next) => {
  if (!isReady) {
    console.warn('[SocketAuth] Rejected connection — server not ready yet')
    return next(new Error('Server starting up, please retry'))
  }

  const token = (socket.handshake.auth as any)?.token as string | undefined
  if (!token) return next(new Error('Unauthorized'))

  try {
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
      authorizedParties: allowedOrigins,
    })

    if (!payload.sub) return next(new Error('Unauthorized'))

    const user = await findOrCreateUser(payload)

    if (user.role === ROLES.UNSET) {
      return next(new Error('Account pending approval'))
    }

    ;(socket as any).user = {
      userId: user.id,
      role: user.role,
      name: user.name || 'Unknown',
      tenantId: user.tenantId || DEFAULT_TENANT.ID,
    }
    next()
  } catch (err) {
    console.error('[SocketAuth] Validation failed:', (err as Error).message)
    next(new Error('Unauthorized'))
  }
})

interface SocketUser {
  userId: string
  role: string
  name: string
  tenantId: string
}

io.on('connection', (socket) => {
  const { userId, role, name, tenantId } = (socket as any).user as SocketUser
  console.log(
    `[Socket] Connected: ${socket.id} | user=${userId} | role=${role} | name=${name}`
  )

  joinTenantRooms(socket, tenantId, userId, role)

  addSocket(userId, socket.id)
  markUserOnline(io, userId).catch((err) =>
    console.error('[Socket] markUserOnline error:', (err as Error).message)
  )

  if (role === ROLES.AGENT) {
    setImmediate(() => assignPendingContactsToAgent(userId, io))
  }

  const msgTimestamps: number[] = []
  socket.on(
    'send-message',
    async ({
      sessionId,
      jid,
      text,
    }: {
      sessionId: string
      jid: string
      text: string
    }) => {
      if (
        typeof sessionId !== 'string' ||
        typeof jid !== 'string' ||
        typeof text !== 'string' ||
        !sessionId.trim() ||
        !jid.trim() ||
        !text.trim() ||
        sessionId.length > 100 ||
        jid.length > 200 ||
        text.length > 4096
      ) {
        return socket.emit('message-error', { error: 'Invalid message' })
      }

      const now = Date.now()
      msgTimestamps.push(now)
      while (msgTimestamps.length > 0 && msgTimestamps[0] < now - 60000)
        msgTimestamps.shift()
      if (msgTimestamps.length > 30) {
        return socket.emit('message-error', {
          error: 'Rate limit exceeded. Max 30 messages/minute.',
        })
      }

      try {
        const session = await prisma.session.findUnique({
          where: { id: sessionId },
          select: { tenantId: true },
        })
        if (!session || session.tenantId !== tenantId) {
          return socket.emit('message-error', { error: 'Session not found' })
        }

        if (role === ROLES.AGENT) {
          const contact = await prisma.contact.findUnique({
            where: { sessionId_jid: { sessionId, jid } },
            select: { assignedTo: true, tenantId: true },
          })
          if (!contact || contact.tenantId !== tenantId || contact.assignedTo !== userId) {
            return socket.emit('message-error', {
              error: 'You are not assigned to this contact',
            })
          }
        }

        const result = await sendMessage(sessionId, jid, text, tenantId)
        logAudit({
          tenantId,
          userId,
          userName: name,
          userRole: role,
          action: 'message_sent',
          targetType: 'contact',
          targetId: jid,
          detail: '[message sent]',
          ipAddress: socket.handshake.address,
        }).catch(() => {})
        socket.emit('message-sent', {
          sessionId,
          remoteJid: jid,
          messageText: text,
          timestamp: result.timestamp,
          messageId: result.messageId,
          isFromMe: true,
        })
      } catch (err) {
        console.error('[send-message] Error:', (err as Error).message)
        socket.emit('message-error', { error: 'Failed to send message' })
      }
    }
  )

  socket.on('disconnect', () => {
    const isFullyOffline = removeSocket(userId, socket.id)
    if (isFullyOffline) {
      markUserOffline(io, userId).catch((err) =>
        console.error('[Socket] markUserOffline error:', (err as Error).message)
      )
    }
  })
})

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' })
})

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if ((err as any).type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body too large' })
    }

    console.error('[GlobalError]', err.stack || err.message)
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' })
    }
  }
)

const CRASH_LOG_PATH = path.join(__dirname, 'crash.log')

function writeCrashLog(type: string, err: unknown) {
  try {
    const timestamp = new Date().toISOString()
    const error = err as Error
    const entry = [
      '',
      `[${timestamp}] ${type}`,
      `name=${error?.name || 'Error'}`,
      `message=${error?.message || String(err)}`,
      error?.stack || '',
      '---',
      '',
    ].join('\n')
    fs.appendFileSync(CRASH_LOG_PATH, entry)
  } catch (_) {}
}

process.on('unhandledRejection', (reason) => {
  console.error('\n[UnhandledRejection] Promise rejection not caught:')
  console.error((reason as any)?.stack || reason)
  writeCrashLog('UnhandledRejection', reason)
})

let uncaughtCount = 0
let lastUncaughtTime = 0

process.on('uncaughtException', (err: Error, origin: string) => {
  const now = Date.now()
  console.error('\n[UncaughtException] FATAL ERROR:')
  console.error('  Origin:', origin)
  console.error(err.stack || err)
  writeCrashLog(`UncaughtException (origin: ${origin})`, err)

  if (now - lastUncaughtTime < 30000) {
    uncaughtCount++
  } else {
    uncaughtCount = 1
  }
  lastUncaughtTime = now

  if (uncaughtCount >= 3) {
    console.error(
      '[UncaughtException] 3 crashes in 30s — process state is unrecoverable. Shutting down.'
    )
    gracefulShutdown('UNCAUGHT_EXCEPTION_FLOOD', 1)
    return
  }

  const fatalPatterns = [
    'ENOMEM',
    'ERR_IPC_CHANNEL_CLOSED',
    'ERR_WORKER_OUT_OF_MEMORY',
  ]
  const isTrulyFatal = fatalPatterns.some((p) =>
    ((err as any).code || err.message || '').includes(p)
  )

  if (isTrulyFatal) {
    console.error(
      '[UncaughtException] Fatal system error — shutting down gracefully.'
    )
    gracefulShutdown('FATAL_UNCAUGHT_EXCEPTION', 1)
  } else {
    console.error(
      '[UncaughtException] Non-fatal — server will attempt to continue running.\n'
    )
  }
})

function gracefulShutdown(reason = 'UNKNOWN', exitCode = 0) {
  if (isShuttingDown) return
  isShuttingDown = true
  isReady = false
  console.log(`\n[Shutdown] Graceful shutdown initiated (reason: ${reason})`)

  const finishShutdown = () => {
    prisma
      .$disconnect()
      .catch((err) => {
        console.error(
          '[Shutdown] Prisma disconnect failed:',
          (err as Error).message
        )
      })
      .finally(() => {
        process.exit(exitCode)
      })
  }

  stopSessionManager()
  try {
    io.disconnectSockets(true)
  } catch (_) {}

  if (!server.listening) {
    finishShutdown()
    return
  }

  server.close((err?: Error) => {
    if (err) {
      console.error('[Shutdown] HTTP server close failed:', err.message)
    }
    console.log('[Shutdown] HTTP server closed - no more connections.')
    finishShutdown()
  })

  setTimeout(() => {
    console.error('[Shutdown] Drain timeout reached - forcing exit.')
    process.exit(1)
  }, 5000).unref()
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'))
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))

const PORT = process.env.PORT || 3001

async function start() {
  await initDB()
  isReady = true
  console.log('[Startup] Database initialized. Server is ready.')

  server.listen(typeof PORT === 'string' ? parseInt(PORT) : PORT, () => {
    console.log(`\nWA Dashboard server running on http://localhost:${PORT}\n`)

    restoreAllSessions(io).catch((err) => {
      console.error(
        '[Startup] restoreAllSessions failed (non-fatal):',
        (err as Error).message
      )
      writeCrashLog('restoreAllSessions', err)
    })
  })
}

start().catch((err) => {
  console.error(
    '[Startup] FATAL: Server failed to start:',
    (err as Error).stack || err
  )
  writeCrashLog('StartupFailure', err)
  process.exit(1)
})
