import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const repoRoot = dirname(serverRoot)
const defaultTenantId = '00000000-0000-0000-0000-000000000001'

function readServer(relativePath) {
  return readFileSync(join(serverRoot, relativePath), 'utf8')
}

function readRepo(relativePath) {
  return readFileSync(join(repoRoot, relativePath), 'utf8')
}

describe('tenant productization guardrails', () => {
  test('default tenant migrations exist and backfill every tenant-owned table', () => {
    const migrationOne = join(serverRoot, 'prisma/migrations/20260529090000_add_tenant_skeleton/migration.sql')
    const migrationTwo = join(serverRoot, 'prisma/migrations/20260529093000_backfill_default_tenant/migration.sql')

    expect(existsSync(migrationOne)).toBe(true)
    expect(existsSync(migrationTwo)).toBe(true)

    const addTenant = readFileSync(migrationOne, 'utf8')
    const backfill = readFileSync(migrationTwo, 'utf8')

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
      expect(db).toContain(`prisma.${model}.updateMany({ where: { tenantId: null }`)
    }
  })

  test('Migration 4 data-bleed risk remains explicitly documented', () => {
    const auditMatrix = readRepo('docs/productization-audit-matrix.md')
    const enginePlan = readRepo('docs/productization-engine-plan.md')

    expect(auditMatrix).toContain('Still intentionally not solved in Migration 3')
    expect(auditMatrix).toContain('Read paths are not fully filtered by tenant')
    expect(auditMatrix).toContain('Socket event rooms are not yet tenant-isolated')
    expect(auditMatrix).toContain('Migration 4 must not be considered complete without automated integration tests')

    expect(enginePlan).toContain('Step 6 is partially implemented for core sessions/contact/message/media reads')
    expect(enginePlan).toContain('Do not onboard external tenants until read-path and socket-event isolation tests pass')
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
})
