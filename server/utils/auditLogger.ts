import crypto from 'node:crypto'
import { prisma } from '../db'

interface AuditLogParams {
  tenantId?: string | null
  userId: string
  userName?: string
  userRole?: string
  action: string
  targetType?: string | null
  targetId?: string | null
  targetLabel?: string | null
  detail?: string | null
  ipAddress?: string | null
}

export async function logAudit({
  tenantId = null, userId, userName, userRole, action,
  targetType = null, targetId = null, targetLabel = null,
  detail = null, ipAddress = null,
}: AuditLogParams) {
  try {
    if (!userId || !action) {
      console.warn('[Audit] ⚠️  Skipped: Missing required fields (userId or action)')
      return
    }

    const id = crypto.randomUUID()
    const created_at = Math.floor(Date.now() / 1000)
    const safeDetail = detail ? String(detail).slice(0, 1000) : null

    await prisma.auditLog.create({
      data: {
        id,
        tenantId,
        userId,
        userName: userName ?? '',
        userRole: userRole ?? '',
        action,
        targetType,
        targetId,
        targetLabel,
        detail: safeDetail,
        ipAddress,
        createdAt: created_at,
      },
    })
  } catch (err) {
    console.error('[Audit Log Error]', err instanceof Error ? err.message : String(err))
  }
}
