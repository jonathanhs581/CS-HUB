import { proto } from '@whiskeysockets/baileys'
import { initAuthCreds, BufferJSON, type AuthenticationCreds, type AuthenticationState, type SignalDataTypeMap, type SignalDataSet, type SignalKeyStore } from '@whiskeysockets/baileys'
import { prisma } from '../db'
import { DEFAULT_TENANT } from './constants'

function serialize(data: any): string {
  return JSON.stringify(data, BufferJSON.replacer)
}

function deserialize<T>(json: string): T {
  return JSON.parse(json, BufferJSON.reviver) as T
}

export async function useDBAuthState(sessionId: string): Promise<{
  state: AuthenticationState
  saveCreds: () => Promise<void>
}> {
  let creds: AuthenticationCreds

  const existing = await prisma.authCreds.findUnique({ where: { sessionId } })
  if (existing) {
    creds = deserialize<AuthenticationCreds>(existing.data)
  } else {
    creds = initAuthCreds()
  }

  const keys: SignalKeyStore = {
    get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
      const rows = await prisma.authKey.findMany({
        where: { sessionId, type, keyId: { in: ids } },
        select: { keyId: true, data: true },
      })

      const result: Record<string, any> = {}
      for (const row of rows) {
        if (row.data === null) continue
        let value = deserialize(row.data)
        if (type === 'app-state-sync-key' && value) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value)
        }
        result[row.keyId] = value
      }

      return result as { [id: string]: SignalDataTypeMap[T] }
    },

    set: async (data: SignalDataSet): Promise<void> => {
      const operations: Promise<any>[] = []

      for (const type in data) {
        const entries = data[type as keyof SignalDataSet]
        if (!entries) continue

        for (const id in entries) {
          const value = entries[id]

          if (value === null || value === undefined) {
            operations.push(
              prisma.authKey.deleteMany({
                where: { sessionId, type, keyId: id },
              })
            )
          } else {
            operations.push(
              prisma.authKey.upsert({
                where: { sessionId_type_keyId: { sessionId, type, keyId: id } },
                create: { tenantId: DEFAULT_TENANT.ID, sessionId, type, keyId: id, data: serialize(value) },
                update: { tenantId: DEFAULT_TENANT.ID, data: serialize(value) },
              })
            )
          }
        }
      }

      if (operations.length > 0) {
        await Promise.all(operations)
      }
    },
  }

  const saveCreds = async () => {
    const now = Math.floor(Date.now() / 1000)
    await prisma.authCreds.upsert({
      where: { sessionId },
      create: { tenantId: DEFAULT_TENANT.ID, sessionId, data: serialize(creds), updatedAt: now },
      update: { tenantId: DEFAULT_TENANT.ID, data: serialize(creds), updatedAt: now },
    })
  }

  return {
    state: { creds, keys },
    saveCreds,
  }
}

export async function hasDBAuth(sessionId: string): Promise<boolean> {
  const count = await prisma.authCreds.count({ where: { sessionId } })
  return count > 0
}

export async function deleteDBAuth(sessionId: string): Promise<void> {
  await prisma.$transaction([
    prisma.authKey.deleteMany({ where: { sessionId } }),
    prisma.authCreds.deleteMany({ where: { sessionId } }),
  ])
}
