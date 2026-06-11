import { PrismaClient } from '@prisma/client'
import crypto from 'node:crypto'
import 'dotenv/config'
import { DEFAULT_TENANT } from './utils/constants'

const globalForPrisma = globalThis as any
const prisma = globalForPrisma.__prisma || new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
})
if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prisma = prisma
}

export { prisma }

export async function initDB() {
  await ensureDefaultTenantBackfill()
  await seedSystemSettings()
  await seedDefaultCannedResponses()
  await seedDefaultAdmin()
  await migrateIndonesianTags()

  return prisma
}

async function ensureDefaultTenantBackfill() {
  await prisma.tenant.upsert({
    where: { slug: DEFAULT_TENANT.SLUG },
    create: {
      id: DEFAULT_TENANT.ID,
      name: 'Internal Default Tenant',
      slug: DEFAULT_TENANT.SLUG,
      status: 'active',
      plan: 'internal',
      createdAt: Math.floor(Date.now() / 1000),
      updatedAt: Math.floor(Date.now() / 1000),
    },
    update: {},
  })

  const backfillModels: any[] = [
    prisma.session,
    prisma.contact,
    prisma.message,
    prisma.user,
    prisma.internalNote,
    prisma.auditLog,
    prisma.cannedResponse,
    prisma.systemSetting,
    prisma.ticketHistory,
    prisma.agentStateLog,
    prisma.authCreds,
    prisma.authKey,
  ]

  const backfills: any[] = []
  for (const model of backfillModels) {
    const count = await model.count({ where: { tenantId: null } })
    if (count > 0) {
      backfills.push(model.updateMany({ where: { tenantId: null }, data: { tenantId: DEFAULT_TENANT.ID } }))
    }
  }

  if (backfills.length > 0) {
    await prisma.$transaction(backfills)
  }
}

async function seedDefaultCannedResponses() {
  const existing = await prisma.cannedResponse.findFirst()
  if (existing) return

  const now = Math.floor(Date.now() / 1000)
  const defaults = [
    {
      id: crypto.randomUUID(), title: 'Salam Pembuka', shortcut: '/halo',
      content: 'Halo! Selamat datang, ada yang bisa kami bantu? 😊', category: 'general',
      tenantId: DEFAULT_TENANT.ID, createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Mohon Tunggu', shortcut: '/tunggu',
      content: 'Baik, mohon ditunggu sebentar ya kak, kami sedang cek terlebih dahulu 🙏', category: 'general',
      tenantId: DEFAULT_TENANT.ID, createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Penutup', shortcut: '/selesai',
      content: 'Terima kasih sudah menghubungi kami kak! Jika ada pertanyaan lain jangan ragu untuk chat kembali ya 😊', category: 'general',
      tenantId: DEFAULT_TENANT.ID, createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Cek Data', shortcut: '/cek',
      content: 'Boleh kami minta nomor order / email yang terdaftar kak?', category: 'general',
      tenantId: DEFAULT_TENANT.ID, createdById: 'system', createdByName: 'System', createdAt: now,
    },
  ]

  await prisma.cannedResponse.createMany({ data: defaults })
  console.log('[SETUP] ✅ Default canned responses seeded.')
}

async function seedSystemSettings() {
  const currentSettings = await prisma.systemSetting.findMany({
    where: { tenantId: DEFAULT_TENANT.ID },
  })
  const existingKeys = currentSettings.map(s => s.key)

  const seedTimestamp = Math.floor(Date.now() / 1000)
  const defaultSettings = [
    { key: 'max_tickets_per_agent', value: '20' },
    { key: 'auto_assign_enabled', value: 'true' },
    { key: 'sla_yellow_mins', value: '15' },
    { key: 'sla_red_mins', value: '60' },
  ]

  for (const ds of defaultSettings) {
    if (!existingKeys.includes(ds.key)) {
      await prisma.systemSetting.create({
        data: {
          key: ds.key,
          tenantId: DEFAULT_TENANT.ID,
          value: ds.value,
          updatedBy: 'system',
          updatedAt: seedTimestamp,
        },
      })
    }
  }
}

async function seedDefaultAdmin() {
  const existing = await prisma.user.findFirst()
  if (existing) return

  const bootstrapEmail = process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL
  if (!bootstrapEmail) {
    console.warn('[SETUP] ⚠️  No users exist and no Clerk bootstrap admin envs were provided.')
    console.warn('[SETUP] Set CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL so the first matching Clerk login becomes super_admin.')
    return
  }

  console.log(`\n[SETUP] ℹ️  Waiting for first Clerk login from ${bootstrapEmail.toLowerCase().trim()} to create the bootstrap super admin.\n`)
}

async function migrateIndonesianTags() {
  const tagMap: Record<string, string> = { 'teknis': 'technical', 'komplain': 'complaint', 'umum': 'general' }
  const legacyValues = Object.keys(tagMap)
  const [legacyContactCount, legacyCannedCount] = await Promise.all([
    prisma.contact.count({ where: { tag: { in: legacyValues } } }),
    prisma.cannedResponse.count({ where: { category: { in: legacyValues } } }),
  ])

  if (legacyContactCount === 0 && legacyCannedCount === 0) return

  let migrated = 0

  for (const [oldVal, newVal] of Object.entries(tagMap)) {
    const contactResult = await prisma.contact.updateMany({
      where: { tag: oldVal },
      data: { tag: newVal },
    })
    const cannedResult = await prisma.cannedResponse.updateMany({
      where: { category: oldVal },
      data: { category: newVal },
    })
    migrated += contactResult.count + cannedResult.count
  }

  if (migrated > 0) {
    console.log(`[Migration] ✅ Migrated ${migrated} record(s) from Indonesian tag/category values to English.`)
  }
}
