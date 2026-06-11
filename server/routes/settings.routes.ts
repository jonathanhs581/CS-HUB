import { Router } from 'express'
import { prisma } from '../db'
import authMiddleware from '../middleware/authMiddleware'
import { requireApprovedRole, requireRole } from '../middleware/roleMiddleware'
import { ROLES } from '../utils/constants'

const router = Router()

router.get('/', authMiddleware, requireRole('super_admin'), async (req, res) => {
  try {
    const rows = await prisma.systemSetting.findMany({
      where: { tenantId: req.user!.tenantId },
      select: { key: true, value: true },
    })
    const result: Record<string, any> = {}
    for (const row of rows) {
      const numVal = Number(row.value)
      result[row.key] = row.key === 'auto_assign_enabled'
        ? row.value === 'true'
        : isNaN(numVal) ? row.value : numVal
    }
    res.json(result)
  } catch (err) {
    console.error('[Route] Error:', (err as Error).message)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/sla', authMiddleware, requireApprovedRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR, ROLES.AGENT), async (req, res) => {
  try {
    const yellow = await prisma.systemSetting.findFirst({
      where: { tenantId: req.user!.tenantId, key: 'sla_yellow_mins' },
    })
    const red = await prisma.systemSetting.findFirst({
      where: { tenantId: req.user!.tenantId, key: 'sla_red_mins' },
    })
    res.json({
      sla_yellow_mins: parseInt(yellow?.value || '15'),
      sla_red_mins: parseInt(red?.value || '60'),
    })
  } catch (err) {
    console.error('[Route] Error:', (err as Error).message)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.patch('/', authMiddleware, requireRole('super_admin'), async (req, res) => {
  try {
    const { max_tickets_per_agent, auto_assign_enabled, sla_yellow_mins, sla_red_mins } = req.body as any
    const now = Math.floor(Date.now() / 1000)

    const updates: Promise<any>[] = []

    if (max_tickets_per_agent !== undefined) {
      const v = parseInt(max_tickets_per_agent)
      if (isNaN(v) || v < 1 || v > 100) return res.status(400).json({ error: 'max_tickets_per_agent must be 1-100' })
      updates.push(prisma.systemSetting.upsert({
        where: { tenantId_key: { tenantId: req.user!.tenantId, key: 'max_tickets_per_agent' } },
        create: { key: 'max_tickets_per_agent', tenantId: req.user!.tenantId, value: String(v), updatedBy: req.user!.userId, updatedAt: now },
        update: { value: String(v), updatedBy: req.user!.userId, updatedAt: now },
      }))
    }

    if (auto_assign_enabled !== undefined) {
      updates.push(prisma.systemSetting.upsert({
        where: { tenantId_key: { tenantId: req.user!.tenantId, key: 'auto_assign_enabled' } },
        create: { key: 'auto_assign_enabled', tenantId: req.user!.tenantId, value: auto_assign_enabled ? 'true' : 'false', updatedBy: req.user!.userId, updatedAt: now },
        update: { value: auto_assign_enabled ? 'true' : 'false', updatedBy: req.user!.userId, updatedAt: now },
      }))
    }

    if (sla_yellow_mins !== undefined) {
      const v = parseInt(sla_yellow_mins)
      if (isNaN(v) || v < 1 || v > 1440) return res.status(400).json({ error: 'sla_yellow_mins must be 1-1440' })
      updates.push(prisma.systemSetting.upsert({
        where: { tenantId_key: { tenantId: req.user!.tenantId, key: 'sla_yellow_mins' } },
        create: { key: 'sla_yellow_mins', tenantId: req.user!.tenantId, value: String(v), updatedBy: req.user!.userId, updatedAt: now },
        update: { value: String(v), updatedBy: req.user!.userId, updatedAt: now },
      }))
    }

    if (sla_red_mins !== undefined) {
      const v = parseInt(sla_red_mins)
      if (isNaN(v) || v < 1 || v > 1440) return res.status(400).json({ error: 'sla_red_mins must be 1-1440' })
      updates.push(prisma.systemSetting.upsert({
        where: { tenantId_key: { tenantId: req.user!.tenantId, key: 'sla_red_mins' } },
        create: { key: 'sla_red_mins', tenantId: req.user!.tenantId, value: String(v), updatedBy: req.user!.userId, updatedAt: now },
        update: { value: String(v), updatedBy: req.user!.userId, updatedAt: now },
      }))
    }

    if (updates.length > 0) await prisma.$transaction(updates)

    const rows = await prisma.systemSetting.findMany({
      where: { tenantId: req.user!.tenantId },
      select: { key: true, value: true },
    })
    const result: Record<string, any> = {}
    for (const row of rows) {
      const numVal = Number(row.value)
      result[row.key] = row.key === 'auto_assign_enabled'
        ? row.value === 'true'
        : isNaN(numVal) ? row.value : numVal
    }
    res.json(result)
  } catch (err) {
    console.error('[Route] Error:', (err as Error).message)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/agents/workload', authMiddleware, requireRole('super_admin', 'supervisor'), async (req, res) => {
  try {
    const maxSetting = await prisma.systemSetting.findFirst({
      where: { tenantId: req.user!.tenantId, key: 'max_tickets_per_agent' },
    })
    const maxTickets = parseInt(maxSetting?.value || '20')

    const unassigned_count = await prisma.contact.count({
      where: { tenantId: req.user!.tenantId, assignedTo: null },
    })

    const agents = await prisma.user.findMany({
      where: { tenantId: req.user!.tenantId, role: 'agent' },
      select: {
        id: true, name: true, status: true,
        _count: { select: { contacts: { where: { tenantId: req.user!.tenantId } } } },
      },
      orderBy: { name: 'asc' },
    })

    res.json({
      agents: agents.map(a => ({
        id: a.id,
        name: a.name,
        status: a.status,
        ticket_count: a._count.contacts,
        max_tickets: maxTickets,
      })),
      unassigned_count,
    })
  } catch (err) {
    console.error('[Route] Error:', (err as Error).message)
    res.status(500).json({ error: 'Internal server error' })
  }
})

export default router
