import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const repoRoot = dirname(serverRoot)
const defaultTenantId = '00000000-0000-0000-0000-000000000001'

function readServer(relativePath) {
  return readFileSync(join(serverRoot, relativePath), 'utf8').replaceAll('\r\n', '\n')
}

function readRepo(relativePath) {
  return readFileSync(join(repoRoot, relativePath), 'utf8').replaceAll('\r\n', '\n')
}

describe('tenant productization guardrails', () => {
  test('default tenant migrations exist and backfill every tenant-owned table', () => {
    const migrationOne = join(serverRoot, 'prisma/migrations/20260529090000_add_tenant_skeleton/migration.sql')
    const migrationTwo = join(serverRoot, 'prisma/migrations/20260529093000_backfill_default_tenant/migration.sql')

    expect(existsSync(migrationOne)).toBe(true)
    expect(existsSync(migrationTwo)).toBe(true)

    const addTenant = readFileSync(migrationOne, 'utf8').replaceAll('\r\n', '\n')
    const backfill = readFileSync(migrationTwo, 'utf8').replaceAll('\r\n', '\n')

    expect(addTenant).toContain('CREATE TABLE "tenants"')
    expect(backfill).toContain(defaultTenantId)
    expect(backfill).toContain('RAISE EXCEPTION')

    for (const table of [
      'sessions',
      'contacts',
      'messages',
      'users',
      'internal_notes',
      'audit_logs',
      'canned_responses',
      'system_settings',
      'ticket_history',
      'agent_state_logs',
      'auth_creds',
      'auth_keys',
    ]) {
      expect(addTenant).toContain(`ALTER TABLE "${table}" ADD COLUMN "tenant_id"`)
      expect(backfill).toContain(`UPDATE "${table}" SET "tenant_id"`)
      expect(backfill).toContain(`FROM "${table}" WHERE "tenant_id" IS NULL`)
    }
  })

  test('request and socket write paths thread tenant context explicitly', () => {
    const index = readServer('index.ts')
    const sessionsRoute = readServer('routes/sessions.routes.ts')
    const sessionManager = readServer('sessionManager.ts')
    const messageProcessor = readServer('utils/messageProcessor.ts')
    const historySync = readServer('utils/historySync.ts')
    const autoAssign = readServer('utils/autoAssign.ts')

    expect(index).toContain('tenantId: user.tenantId || DEFAULT_TENANT.ID')
    expect(index).toContain('sendMessage(sessionId, jid, text, tenantId)')
    expect(index).toContain('logAudit({\n          tenantId,')

    expect(sessionsRoute).toContain('createSession(sessionId, name.trim(), io, req.user!.tenantId)')

    expect(sessionManager).toContain('tenantId: string = DEFAULT_TENANT.ID')
    expect(sessionManager).toContain('const effectiveTenantId = tenantId || DEFAULT_TENANT.ID')
    expect(sessionManager).toContain('processMessage(msg, sessionId, io, sock, participantNames, true, effectiveTenantId)')
    expect(sessionManager).toContain('updateExistingChatsFromHistory(sessionId, chats, effectiveTenantId)')
    expect(sessionManager).toContain('updateExistingContactNames(sessionId, contacts, effectiveTenantId)')

    expect(messageProcessor).toContain('tenantId: string = DEFAULT_TENANT.ID')
    expect(messageProcessor).toContain('tenantId: effectiveTenantId')
    expect(messageProcessor).toContain('autoAssignContact(sessionId, remoteJid, io, effectiveTenantId)')

    expect(historySync).toContain('tenantId: string = DEFAULT_TENANT.ID')
    expect(historySync).toContain('data.tenantId = effectiveTenantId')

    expect(autoAssign).toContain('autoAssignContact(sessionId: string, jid: string, io: Server, tenantId: string = DEFAULT_TENANT.ID)')
    expect(autoAssign).toContain('tenantId: agentTenantId')
  })

  test('startup compatibility backfill is present for deployment gaps', () => {
    const db = readServer('db.ts')

    expect(db).toContain('await ensureDefaultTenantBackfill()')
    expect(db).toContain('prisma.tenant.upsert')

    for (const model of [
      'session',
      'contact',
      'message',
      'user',
      'internalNote',
      'auditLog',
      'cannedResponse',
      'systemSetting',
      'ticketHistory',
      'agentStateLog',
      'authCreds',
      'authKey',
    ]) {
      expect(db).toContain(`prisma.${model}`)
    }
    expect(db).toContain('const count = await model.count({ where: { tenantId: null } })')
    expect(db).toContain('if (backfills.length > 0)')
    expect(db).toContain('model.updateMany({ where: { tenantId: null }, data: { tenantId: DEFAULT_TENANT.ID } })')
  })

  test('tenant isolation guardrails are enforced in source', () => {
    const index = readServer('index.ts')
    const socketRoomManager = readServer('utils/socketRoomManager.ts')
    const sessionsRoute = readServer('routes/sessions.routes.ts')
    const mediaRoute = readServer('routes/media.routes.ts')

    expect(index).toContain('joinTenantRooms(socket, tenantId, userId, role)')
    expect(index).toContain('if (!session || session.tenantId !== tenantId)')
    expect(index).toContain('if (!contact || contact.tenantId !== tenantId || contact.assignedTo !== userId)')

    expect(socketRoomManager).toContain('tenantRoom(tenantId)')
    expect(socketRoomManager).toContain('tenantSuperAdminRoom(tenantId)')
    expect(socketRoomManager).toContain('emitToTenantAssignedAndAdmins')
    expect(socketRoomManager).not.toContain('io.emit(')

    expect(sessionsRoute).toContain('contact.tenantId !== req.user!.tenantId')
    expect(sessionsRoute).toContain('session.tenantId !== req.user!.tenantId')
    expect(mediaRoute).toContain('where: { tenantId: req.user!.tenantId, mediaUrl }')
  })

  test('Migration 4 slice 1 scopes core session/contact/message/media reads', () => {
    const sessionsRoute = readServer('routes/sessions.routes.ts')
    const mediaRoute = readServer('routes/media.routes.ts')
    const monitoringRoute = readServer('routes/monitoring.routes.ts')
    const dashboardRoute = readServer('routes/dashboard.routes.ts')

    expect(sessionsRoute).toContain('where: { tenantId: req.user!.tenantId }')
    expect(sessionsRoute).toContain('contact.tenantId !== req.user!.tenantId')
    expect(sessionsRoute).toContain('session.tenantId !== req.user!.tenantId')
    expect(sessionsRoute).toContain('where: { tenantId: req.user!.tenantId, sessionId: req.params.id }')
    expect(sessionsRoute).toContain('where: { tenantId: req.user!.tenantId, sessionId, remoteJid: jid }')
    expect(sessionsRoute).toContain('where: { tenantId: req.user!.tenantId, sessionId, jid }')
    expect(sessionsRoute).toContain('tenantId: req.user!.tenantId,\n        sessionId: req.params.sessionId as string')
    expect(sessionsRoute).toContain('tenantId: req.user!.tenantId,\n        ticketNumber: { contains: query, mode: \'insensitive\' }')

    expect(mediaRoute).toContain('where: { tenantId: req.user!.tenantId, mediaUrl }')
    expect(mediaRoute).toContain('contact.tenantId !== req.user!.tenantId')

    expect(monitoringRoute).toContain('tenantId: req.user!.tenantId,\n        action: { in:')
    expect(monitoringRoute).toContain('where: { tenantId: req.user!.tenantId, isFromMe: 0 }')
    expect(monitoringRoute).toContain('where: { tenantId: req.user!.tenantId }')

    expect(dashboardRoute).toContain('tenantId: req.user!.tenantId,\n        role: { in:')
    expect(dashboardRoute).toContain('where: { tenantId: req.user!.tenantId },')
    expect(dashboardRoute).toContain('tenantId: req.user!.tenantId,\n      ticketOpenedAt:')
    expect(dashboardRoute).toContain('tenantId: req.user!.tenantId,\n      openedAt:')
  })

  test('Migration 4 slice 2 scopes peripheral, aggregate, and settings reads', () => {
    const schema = readServer('prisma/schema.prisma')
    const usersRoute = readServer('routes/users.routes.ts')
    const cannedRoute = readServer('routes/canned.routes.ts')
    const auditRoute = readServer('routes/audit.routes.ts')
    const monitoringRoute = readServer('routes/monitoring.routes.ts')
    const dashboardRoute = readServer('routes/dashboard.routes.ts')
    const settingsRoute = readServer('routes/settings.routes.ts')
    const autoAssign = readServer('utils/autoAssign.ts')

    expect(schema).toContain('id        String  @id @default(uuid())')
    expect(schema).toContain('@@unique([tenantId, key])')

    expect(usersRoute).toContain('where: { tenantId: req.user!.tenantId }')
    expect(usersRoute).toContain('target.tenantId !== req.user!.tenantId')
    expect(usersRoute).toContain("where: { tenantId: req.user!.tenantId, role: 'super_admin' }")

    expect(cannedRoute).toContain('verifyTenantSession')
    expect(cannedRoute).toContain('let whereClause: any = { tenantId: req.user!.tenantId }')
    expect(cannedRoute).toContain('target.tenantId !== req.user!.tenantId')

    expect(auditRoute).toContain('const whereClause: any = { tenantId: req.user!.tenantId }')
    expect(auditRoute).toContain('where: { tenantId: req.user!.tenantId }')

    expect(monitoringRoute).toContain("where: { tenantId: req.user!.tenantId, role: 'agent' }")
    expect(monitoringRoute).toContain("where: { tenantId: req.user!.tenantId, key: 'max_tickets_per_agent' }")
    expect(monitoringRoute).toContain("const whereClause: any = { tenantId: req.user!.tenantId, assignedTo: null, ticketStatus: 'open', ...rc }")

    expect(dashboardRoute).toContain("tenantId: req.user!.tenantId,\n      key: { in: ['sla_red_mins', 'sla_yellow_mins'] },")
    expect(dashboardRoute).toContain('WHERE tenant_id = ${req.user!.tenantId}')

    expect(settingsRoute).toContain('where: { tenantId: req.user!.tenantId }')
    expect(settingsRoute).toContain('tenantId_key: { tenantId: req.user!.tenantId')
    expect(settingsRoute).toContain("where: { tenantId: req.user!.tenantId, key: 'max_tickets_per_agent' }")
    expect(settingsRoute).toContain("where: { tenantId: req.user!.tenantId, assignedTo: null }")

    expect(autoAssign).toContain("where: { tenantId: effectiveTenantId, key: 'max_tickets_per_agent' }")
    expect(autoAssign).toContain("where: { tenantId: effectiveTenantId, key: 'auto_assign_enabled' }")
    expect(autoAssign).toContain("where: { tenantId: agentTenantId, key: 'auto_assign_enabled' }")
  })

  test('security hardening guards remain in place', () => {
    const envExample = readServer('.env.example')
    const index = readServer('index.ts')
    const requestHelpers = readServer('utils/requestHelpers.ts')
    const mediaRoute = readServer('routes/media.routes.ts')
    const usersRoute = readServer('routes/users.routes.ts')
    const sessionsRoute = readServer('routes/sessions.routes.ts')
    const authMiddleware = readServer('middleware/authMiddleware.ts')
    const socketRoomManager = readServer('utils/socketRoomManager.ts')
    const sessionManager = readServer('sessionManager.ts')
    const dashboardRoute = readServer('routes/dashboard.routes.ts')
    const messageProcessor = readServer('utils/messageProcessor.ts')

    expect(envExample).not.toContain('SUPABASE_ANON_KEY=')
    expect(envExample).toContain('Never expose this value to the frontend')

    expect(index).toContain("crossOriginResourcePolicy: { policy: 'same-origin' }")
    expect(index).not.toContain("skip: (req) => req.method === 'GET' && req.path === '/auth/me'")
    expect(index).toContain('joinTenantRooms(socket, tenantId, userId, role)')
    expect(index).toContain('text.length > 4096')
    expect(index).toContain('sessionId.length > 100')
    expect(index).toContain('jid.length > 200')
    expect(index).toContain("select: { tenantId: true }")

    expect(requestHelpers).not.toContain("req.headers['x-forwarded-for']")
    expect(requestHelpers).toContain("return req.ip || req.socket.remoteAddress || ''")

    expect(mediaRoute).toContain('isSafeMediaStorageKey')
    expect(mediaRoute).toContain("segment !== '..'")
    expect(mediaRoute).toContain("return res.status(400).json({ error: 'Invalid filename' })")

    expect(usersRoute).toContain('Invalid email format')
    expect(sessionsRoute).toContain('Math.min(200, Math.max(1, parseInt(req.query.limit as string) || 200))')

    expect(authMiddleware).toContain('pg_advisory_xact_lock')
    expect(authMiddleware).toContain('const migrationMarker = `__migrating__:${newLocalUserId}`')
    expect(authMiddleware).not.toContain("data: { createdById: '__migrating__' }")

    expect(socketRoomManager).toContain('tenant_superadmin_${tenantId}')
    expect(socketRoomManager).toContain('emitToTenantAssignedAndAdmins')
    expect(socketRoomManager).not.toContain('export function emitGlobal')
    expect(sessionManager).toContain('emitToTenantSuperAdmins')
    expect(messageProcessor).toContain('emitToTenantAssignedAndAdmins')

    expect(messageProcessor).not.toContain("replace(/&/g, '&amp;')")
    expect(messageProcessor).not.toContain("replace(/</g, '&lt;')")

    expect(dashboardRoute).toContain("/^[=+\\-@\\t\\r]/.test(escaped)")

    expect(sessionsRoute).toContain('Session name must be 100 characters or less')
    expect(usersRoute).toContain('Name must be 200 characters or less')
    expect(usersRoute).toContain('where: { email: cleanEmail, tenantId: req.user!.tenantId }')
  })

  test('quick win performance and deploy guardrails remain in place', () => {
    const packageJson = readServer('package.json')
    const dockerfile = readServer('Dockerfile')
    const schema = readServer('prisma/schema.prisma')
    const db = readServer('db.ts')
    const monitoringRoute = readServer('routes/monitoring.routes.ts')
    const ci = readRepo('.github/workflows/ci.yml')

    expect(packageJson).toContain('"start": "bun --no-env-file index.ts"')
    expect(ci).toContain('bun run prisma:generate')
    expect(dockerfile).toContain('HEALTHCHECK')
    expect(dockerfile).toContain('/api/health')

    expect(schema).toContain('category      String? @default("general")')
    expect(db).toContain('legacyContactCount')
    expect(db).toContain('if (legacyContactCount === 0 && legacyCannedCount === 0) return')

    expect(monitoringRoute).not.toContain('Promise.all(agentIds.map')
    expect(monitoringRoute).toContain("orderBy: [{ assignedTo: 'asc' }, { lastTimestamp: 'desc' }]")
    expect(monitoringRoute).toContain('topTicketsByAgent')
  })
})
