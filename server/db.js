const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');

// Singleton guard: prevent multiple PrismaClient instances during --watch hot-reload
const globalForPrisma = globalThis;
const prisma = globalForPrisma.__prisma || new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});
if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.__prisma = prisma;
}

async function initDB() {
  // Execute seeding
  await seedSystemSettings();
  await seedDefaultCannedResponses();
  await seedDefaultAdmin();
  await migrateIndonesianTags();

  return prisma;
}

async function migrateIndonesianTags() {
  const tagMap = { 'teknis': 'technical', 'komplain': 'complaint', 'umum': 'general' };
  let migrated = 0;

  for (const [oldVal, newVal] of Object.entries(tagMap)) {
    const contactResult = await prisma.contact.updateMany({
      where: { tag: oldVal },
      data: { tag: newVal },
    });
    const cannedResult = await prisma.cannedResponse.updateMany({
      where: { category: oldVal },
      data: { category: newVal },
    });
    migrated += contactResult.count + cannedResult.count;
  }

  if (migrated > 0) {
    console.log(`[Migration] ✅ Migrated ${migrated} record(s) from Indonesian tag/category values to English.`);
  }
}

async function seedDefaultCannedResponses() {
  const existing = await prisma.cannedResponse.findFirst();
  if (existing) return; // already seeded

  const now = Math.floor(Date.now() / 1000);
  const defaults = [
    {
      id: crypto.randomUUID(), title: 'Salam Pembuka', shortcut: '/halo',
      content: 'Halo! Selamat datang, ada yang bisa kami bantu? 😊', category: 'general',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Mohon Tunggu', shortcut: '/tunggu',
      content: 'Baik, mohon ditunggu sebentar ya kak, kami sedang cek terlebih dahulu 🙏', category: 'general',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Penutup', shortcut: '/selesai',
      content: 'Terima kasih sudah menghubungi kami kak! Jika ada pertanyaan lain jangan ragu untuk chat kembali ya 😊', category: 'general',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Cek Data', shortcut: '/cek',
      content: 'Boleh kami minta nomor order / email yang terdaftar kak?', category: 'general',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
  ];

  await prisma.cannedResponse.createMany({ data: defaults });
  console.log('[SETUP] ✅ Default canned responses seeded.');
}

async function seedSystemSettings() {
  const currentSettings = await prisma.systemSetting.findMany();
  const existingKeys = currentSettings.map(s => s.key);
  
  const seedTimestamp = Math.floor(Date.now() / 1000);
  const defaultSettings = [
    { key: 'max_tickets_per_agent', value: '20' },
    { key: 'auto_assign_enabled', value: 'true' },
    { key: 'sla_yellow_mins', value: '15' },
    { key: 'sla_red_mins', value: '60' },
  ];

  for (const ds of defaultSettings) {
    if (!existingKeys.includes(ds.key)) {
      await prisma.systemSetting.create({
        data: {
          key: ds.key,
          value: ds.value,
          updatedBy: 'system',
          updatedAt: seedTimestamp
        }
      });
    }
  }
}

async function seedDefaultAdmin() {
  const existing = await prisma.user.findFirst();
  if (existing) return; // already seeded

  const bootstrapEmail = process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL;
  if (!bootstrapEmail) {
    console.warn('[SETUP] ⚠️  No users exist and no Clerk bootstrap admin envs were provided.');
    console.warn('[SETUP] Set CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL so the first matching Clerk login becomes super_admin.');
    return;
  }

  console.log(`\n[SETUP] ℹ️  Waiting for first Clerk login from ${bootstrapEmail.toLowerCase().trim()} to create the bootstrap super admin.\n`);
}

// Ensure Prisma disconnects cleanly when the process shuts down
process.on('SIGINT', async () => { 
  await prisma.$disconnect(); 
  process.exit(0); 
});
process.on('SIGTERM', async () => { 
  await prisma.$disconnect(); 
  process.exit(0); 
});

module.exports = { initDB, prisma };
