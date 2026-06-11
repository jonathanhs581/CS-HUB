import fs from 'node:fs'
import path from 'node:path'
import { BufferJSON, type AuthenticationCreds } from '@whiskeysockets/baileys'
import { prisma } from '../db'
import { DEFAULT_TENANT } from '../utils/constants'
import 'dotenv/config'

const AUTH_DIR = path.join(__dirname, '..', 'auth_sessions')

function fixFileName(file: string) {
  return file?.replace(/\//g, '__')?.replace(/:/g, '-')
}

function serialize(data: any): string {
  return JSON.stringify(data, BufferJSON.replacer)
}

function deserialize<T>(json: string): T {
  return JSON.parse(json, BufferJSON.reviver) as T
}

async function migrate() {
  console.log('[Migration] Starting auth state migration: filesystem → database\n')

  if (!fs.existsSync(AUTH_DIR)) {
    console.log('[Migration] No auth_sessions directory found. Nothing to migrate.')
    return
  }

  const entries = fs.readdirSync(AUTH_DIR, { withFileTypes: true })
  const sessionDirs = entries.filter(e => e.isDirectory())

  if (sessionDirs.length === 0) {
    console.log('[Migration] No session directories found. Nothing to migrate.')
    return
  }

  console.log(`[Migration] Found ${sessionDirs.length} session(s) to migrate.\n`)

  let migrated = 0
  let skipped = 0

  for (const dir of sessionDirs) {
    const sessionId = dir.name
    const sessionPath = path.join(AUTH_DIR, sessionId)
    const credsPath = path.join(sessionPath, 'creds.json')

    if (!fs.existsSync(credsPath)) {
      console.log(`[Migration] SKIP ${sessionId}: no creds.json`)
      skipped++
      continue
    }

    try {
      const existing = await prisma.authCreds.findUnique({ where: { sessionId } })
      if (existing) {
        console.log(`[Migration] SKIP ${sessionId}: already exists in database`)
        skipped++
        continue
      }

      const credsRaw = fs.readFileSync(credsPath, 'utf-8')
      const creds = deserialize<AuthenticationCreds>(credsRaw)

      const now = Math.floor(Date.now() / 1000)
      await prisma.authCreds.create({
        data: { tenantId: DEFAULT_TENANT.ID, sessionId, data: serialize(creds), updatedAt: now },
      })

      const keyFiles = fs.readdirSync(sessionPath).filter(f => f !== 'creds.json' && f.endsWith('.json'))

      let keyCount = 0
      for (const keyFile of keyFiles) {
        const filePath = path.join(sessionPath, keyFile)
        const rawName = keyFile.replace('.json', '')

        const dashIdx = rawName.indexOf('-')
        if (dashIdx === -1) continue

        const type = rawName.substring(0, dashIdx)
        const keyId = fixFileName(rawName.substring(dashIdx + 1))

        const keyDataRaw = fs.readFileSync(filePath, 'utf-8')
        const keyData = deserialize<any>(keyDataRaw)

        await prisma.authKey.upsert({
          where: { sessionId_type_keyId: { sessionId, type, keyId } },
          create: { tenantId: DEFAULT_TENANT.ID, sessionId, type, keyId, data: serialize(keyData) },
          update: { tenantId: DEFAULT_TENANT.ID, data: serialize(keyData) },
        })
        keyCount++
      }

      console.log(`[Migration] OK   ${sessionId}: creds + ${keyCount} keys migrated`)
      migrated++
    } catch (err) {
      console.error(`[Migration] FAIL ${sessionId}:`, (err as Error).message)
    }
  }

  console.log(`\n[Migration] Complete: ${migrated} migrated, ${skipped} skipped, ${sessionDirs.length} total.`)
  console.log('[Migration] You may safely delete the auth_sessions/ folder after verifying sessions work correctly.')
}

migrate()
  .catch(err => {
    console.error('[Migration] Fatal error:', err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
