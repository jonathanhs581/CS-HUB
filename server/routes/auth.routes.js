const router = require('express').Router();
const { createClerkClient } = require('@clerk/backend');
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { assignPendingContactsToAgent } = require('../utils/autoAssign');
const asyncHandler = require('../utils/asyncHandler');
const { getClientIp } = require('../utils/requestHelpers');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { emitToSuperAdmins } = require('../utils/socketRoomManager');

const clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
});

const USER_SELECT = { id: true, name: true, email: true, role: true, status: true };

/**
 * Get current user session info — with Silent Identity Healing.
 *
 * If the user's Clerk ID changed (e.g. admin created via password,
 * but the user logged in via "Continue with Google" and Clerk assigned
 * a new ID), we silently migrate the Prisma record's primary key
 * so the frontend never sees an error.
 */
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
    const clerkUserId = req.user.userId;

    // ── Step 1: Direct lookup by Clerk ID (happy path) ──
    let user = await prisma.user.findUnique({
        where: { id: clerkUserId },
        select: USER_SELECT,
    });

    if (user) return res.json(user);

    // ── Step 2: Silent Identity Healing ──
    // The middleware should have already handled this, but as a belt-and-
    // suspenders safety net, we heal here too.
    try {
        const clerkData = await clerkClient.users.getUser(clerkUserId);
        const primary = clerkData.emailAddresses?.find(
            (e) => e.id === clerkData.primaryEmailAddressId
        );
        const email = (primary?.emailAddress || clerkData.emailAddresses?.[0]?.emailAddress || '').toLowerCase().trim();

        if (!email) {
            console.error(`[/me SilentHeal] No email found in Clerk for ${clerkUserId}`);
            return res.status(404).json({ error: 'User not found' });
        }

        // Search Prisma by email — the admin-created record lives under the old ID
        const existingUser = await prisma.user.findUnique({
            where: { email },
        });

        if (existingUser && existingUser.id !== clerkUserId) {
            // ── Silently migrate the primary key ──
            // Prisma doesn't support updating @id directly, so we delete + create
            // inside a transaction to preserve atomicity and all original fields.
            const oldId = existingUser.id;
            console.warn(`[/me SilentHeal] 🔄 Migrating user ${email}: ${oldId} → ${clerkUserId}`);

            user = await prisma.$transaction(async (tx) => {
                await tx.user.delete({ where: { id: oldId } });
                return tx.user.create({
                    data: {
                        id: clerkUserId,
                        name: existingUser.name,
                        email: existingUser.email,
                        role: existingUser.role,
                        status: existingUser.status,
                        createdAt: existingUser.createdAt,
                    },
                    select: USER_SELECT,
                });
            });

            console.warn(`[/me SilentHeal] ✅ Healed ${email} → ${clerkUserId}`);
            return res.json(user);
        }

        // ── Step 3: Completely new user — create with default role ──
        if (!existingUser) {
            const fullName = `${clerkData.firstName || ''} ${clerkData.lastName || ''}`.trim();
            const name = fullName || clerkData.username || email;
            const bootstrapEmail = (process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL || '').toLowerCase().trim();
            const role = bootstrapEmail && email === bootstrapEmail ? 'super_admin' : 'agent';

            user = await prisma.user.create({
                data: {
                    id: clerkUserId,
                    name,
                    email,
                    role,
                    status: 'offline',
                    createdAt: Math.floor(Date.now() / 1000),
                },
                select: USER_SELECT,
            });

            console.log(`[/me SilentHeal] ✅ Created new user ${email} (${role})`);
            return res.json(user);
        }

        // existingUser exists with same ID — shouldn't reach here, but just in case
        return res.json(existingUser);
    } catch (err) {
        console.error(`[/me SilentHeal] ❌ Failed for ${clerkUserId}:`, err.message);
        return res.status(404).json({ error: 'User not found' });
    }
}));

/**
 * Patch user status (online/away/etc)
 */
router.patch('/status', authMiddleware, asyncHandler(async (req, res) => {
    const { status } = req.body;
    const allowed = Object.values(USER_STATUS);
    
    if (!status || !allowed.includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }

    const target = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { status: true }
    });
    const oldStatus = target ? target.status : USER_STATUS.OFFLINE;

    await prisma.user.update({
        where: { id: req.user.userId },
        data: { status }
    });

    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'user_status', detail: `${oldStatus} → ${status}`, ipAddress: getClientIp(req)
    }).catch(() => {});

    // Log state transition for dashboard analytics
    prisma.agentStateLog.create({
        data: { userId: req.user.userId, state: status, changedAt: Math.floor(Date.now() / 1000) }
    }).catch(() => {});

    const user = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, name: true, email: true, role: true, status: true }
    });

    const io = req.app.get('io');
    
    if (io) {
        // Only super admins need to see agent status changes
        emitToSuperAdmins(io, 'user-status-update', { userId: user.id, name: user.name, status: user.status });
    }

    // Auto-assign logic for agents coming online (manual status toggle)
    if (status === USER_STATUS.ONLINE && user.role === ROLES.AGENT) {
        setImmediate(() => assignPendingContactsToAgent(req.user.userId, io));
    }

    res.json(user);
}));

module.exports = router;
