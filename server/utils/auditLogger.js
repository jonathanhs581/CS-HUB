const crypto = require('crypto');
const { prisma } = require('../db');

async function logAudit({
    userId, userName, userRole, action,
    targetType = null, targetId = null, targetLabel = null,
    detail = null, ipAddress = null
}) {
    try {
        if (!userId || !action) {
            console.warn('[Audit] ⚠️  Skipped: Missing required fields (userId or action)');
            return;
        }

        const id = crypto.randomUUID();
        const created_at = Math.floor(Date.now() / 1000); // Standardize to Seconds
        const safeDetail = detail ? String(detail).slice(0, 1000) : null;

        await prisma.auditLog.create({
            data: {
                id,
                userId,
                userName,
                userRole,
                action,
                targetType,
                targetId,
                targetLabel,
                detail: safeDetail,
                ipAddress,
                createdAt: created_at
            }
        });
    } catch (err) {
        // Silently fail if audit log fails so it doesn't break main flow
        console.error('[Audit Log Error]', err instanceof Error ? err.message : String(err));
    }
}

module.exports = { logAudit };
