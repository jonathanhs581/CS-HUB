import { beforeEach, expect, mock, test } from 'bun:test'

const agents = [
  { id: 'a', tenantId: 'team', _count: { contacts: 3 } },
  { id: 'b', tenantId: 'team', _count: { contacts: 1 } },
  { id: 'c', tenantId: 'team', _count: { contacts: 0 } },
]
const notify = mock(() => {})
const pending = mock(() => {})
let limit, owner
const claim = mock(async ({ where, data }) => {
  if (where.assignedTo !== owner) return { count: 0 }
  owner = data.assignedTo
  return { count: 1 }
})
mock.module('../db', () => ({ prisma: {
  systemSetting: { findFirst: async ({ where }) => ({
    value: where.key === 'auto_assign_enabled' ? 'true' : String(limit),
  }) },
  user: { findMany: async ({ where }) => agents.filter(a => where.id.in.includes(a.id)) },
  contact: {
    findUnique: async () => ({ assignedTo: owner }),
    updateMany: claim,
  },
} }))
mock.module('../utils/socketRoomManager', () => ({
  getOnlineAgentIds: async () => ['a', 'b'],
  emitToTenantUserAndAdmins: notify,
  emitToTenantSuperAdmins: pending,
}))
mock.module('../utils/fieldMapper', () => ({ mapContact: contact => contact }))
const { autoAssignContact } = await import('../utils/autoAssign')
const route = () => autoAssignContact('session', 'demo', {}, 'team')

beforeEach(() => {
  limit = 5
  owner = null
  for (const fn of [notify, pending, claim]) fn.mockClear()
})

test('chooses the least busy online agent, ignoring the offline agent with zero tickets', async () => {
  await route()
  expect(owner).toBe('b')
  expect(claim.mock.calls[0][0].where).toMatchObject({ tenantId: 'team', assignedTo: null })
  expect(notify).toHaveBeenCalledTimes(1)
})

test('queues the ticket when all online agents are at capacity', async () => {
  limit = 1
  await route()
  expect(owner).toBeNull()
  expect(claim).not.toHaveBeenCalled()
  expect(pending).toHaveBeenCalledTimes(1)
  expect(notify).not.toHaveBeenCalled()
})

test('two simultaneous claims on the same ticket only announce the winning update', async () => {
  await Promise.all([route(), route()])
  expect(claim).toHaveBeenCalledTimes(2)
  expect(owner).toBe('b')
  expect(notify).toHaveBeenCalledTimes(1)
})
