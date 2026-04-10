const crypto = require('crypto');
const { dbRun } = require('../db');

function logAudit({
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

        dbRun(
            `INSERT INTO audit_logs (id, user_id, user_name, user_role, action, target_type, target_id, target_label, detail, ip_address, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
            [id, userId, userName, userRole, action, targetType, targetId, targetLabel, safeDetail, ipAddress, created_at]
        );
        // Do not force saveDB() immediately to prevent I/O blocking; let the normal saveDB cycles do it, or if critical call it outside. 
        // Audit logs are safe to flush on next regular write.
    } catch (err) {
        // Silently fail if audit log fails so it doesn't break main flow
        console.error('[Audit Log Error]', err instanceof Error ? err.message : String(err));
    }
}

module.exports = { logAudit };
