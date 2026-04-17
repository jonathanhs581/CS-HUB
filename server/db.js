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

  return prisma;
}

async function seedDefaultCannedResponses() {
  const existing = await prisma.cannedResponse.findFirst();
  if (existing) return; // already seeded

  const now = Math.floor(Date.now() / 1000);
  const defaults = [
    {
      id: crypto.randomUUID(), title: 'Salam Pembuka', shortcut: '/halo',
      content: 'Halo! Selamat datang, ada yang bisa kami bantu? 😊', category: 'umum',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Mohon Tunggu', shortcut: '/tunggu',
      content: 'Baik, mohon ditunggu sebentar ya kak, kami sedang cek terlebih dahulu 🙏', category: 'umum',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Penutup', shortcut: '/selesai',
      content: 'Terima kasih sudah menghubungi kami kak! Jika ada pertanyaan lain jangan ragu untuk chat kembali ya 😊', category: 'umum',
      createdById: 'system', createdByName: 'System', createdAt: now,
    },
    {
      id: crypto.randomUUID(), title: 'Cek Data', shortcut: '/cek',
      content: 'Boleh kami minta nomor order / email yang terdaftar kak?', category: 'umum',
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

  const bootstrapId = process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_ID;
  const bootstrapEmail = process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL;
  if (!bootstrapId || !bootstrapEmail) {
    console.warn('[SETUP] ⚠️  No users exist and no Clerk bootstrap admin envs were provided.');
    console.warn('[SETUP] Set CLERK_BOOTSTRAP_SUPER_ADMIN_ID and CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL once.');
    return;
  }

  const now = Math.floor(Date.now() / 1000);

  await prisma.user.create({
    data: {
      id: bootstrapId,
      name: 'Super Admin',
      email: bootstrapEmail.toLowerCase().trim(),
      role: 'super_admin',
      status: 'offline',
      createdAt: now
    }
  });

  console.log(`\n[SETUP] ✅ Bootstrap Clerk super admin synced: ${bootstrapEmail}\n`);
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
