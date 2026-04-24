const { verifyToken, createClerkClient } = require('@clerk/backend');
const { prisma } = require('../db');
const { emitToSuperAdmins } = require('../utils/socketRoomManager');

const clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
});

// Allowed origins for token audience (azp) validation.
// Prevents tokens from different Clerk apps sharing the same instance
// from being accepted by this backend.
const authorizedParties = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map(s => s.trim());

function pickPrimaryEmail(clerkUser) {
    const primary = clerkUser.emailAddresses?.find(
        (item) => item.id === clerkUser.primaryEmailAddressId
    );
    return (primary?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress || '').toLowerCase().trim();
}

/**
 * Self-healing identity sync.
 *
 * Scenario: Admin creates user with clerkUserId_A (password-based).
 * User later logs in via "Continue with Google" and Clerk assigns clerkUserId_B.
 * The DB has user under clerkUserId_A, so findUnique(clerkUserId_B) returns null.
 *
 * Fix: Fetch the user's email from Clerk, then look up Prisma by email.
 * If a row exists under a DIFFERENT Clerk ID, migrate the row's primary key
 * to the new clerkUserId_B so subsequent requests resolve instantly.
 */
async function syncUserFromClerk(clerkUserId) {
    const clerkUser = await clerkClient.users.getUser(clerkUserId);
    const email = pickPrimaryEmail(clerkUser);
    if (!email) {
        throw new Error('Missing primary email in Clerk user');
    }

    const fullName = `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim();
    const name = fullName || clerkUser.username || email;
    const now = Math.floor(Date.now() / 1000);
    const bootstrapEmail = (process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL || '').toLowerCase().trim();

    // ── Self-Healing: check if a row exists under a DIFFERENT Clerk ID ──
    const existingByEmail = await prisma.user.findUnique({
        where: { email },
        select: { id: true, name: true, email: true, role: true, status: true },
    });

    if (existingByEmail && existingByEmail.id !== clerkUserId) {
        // The same person, different Clerk ID (e.g. Google OAuth vs password).
        // Migrate the primary key: delete old row → create new row with same data.
        // We use a transaction to ensure atomicity.
        const oldId = existingByEmail.id;
        console.warn(`[SelfHeal] 🔄 Identity mismatch detected: email=${email}, oldId=${oldId}, newId=${clerkUserId}. Migrating…`);

        const migrated = await prisma.$transaction(async (tx) => {
            // Preserve all fields from the existing record
            const oldRecord = await tx.user.findUnique({ where: { id: oldId } });

            await tx.user.delete({ where: { id: oldId } });

            return tx.user.create({
                data: {
                    id: clerkUserId,
                    name: name || oldRecord.name,
                    email,
                    role: oldRecord.role,       // Preserve the admin-assigned role
                    status: oldRecord.status,   // Preserve current status
                    createdAt: oldRecord.createdAt,
                },
                select: { id: true, name: true, email: true, role: true, status: true },
            });
        });

        console.warn(`[SelfHeal] ✅ Migrated user ${email} from ${oldId} → ${clerkUserId}`);
        return { user: migrated, healed: true };
    }

    // ── Normal path: upsert as before ──
    const role = bootstrapEmail && email === bootstrapEmail ? 'super_admin' : 'agent';

    const synced = await prisma.user.upsert({
        where: { id: clerkUserId },
        update: { email, name },
        create: {
            id: clerkUserId,
            email,
            name,
            role,
            status: 'offline',
            createdAt: now,
        },
        select: { id: true, name: true, email: true, role: true, status: true },
    });

    return { user: synced };
}

async function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const token = authHeader.slice(7);
    try {
        const payload = await verifyToken(token, {
            secretKey: process.env.CLERK_SECRET_KEY,
            // Validate the token's audience (azp claim) to ensure it was
            // issued for THIS application, not a different Clerk app.
            authorizedParties,
        });
        const clerkUserId = payload.sub;
        if (!clerkUserId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        let userRow = await prisma.user.findUnique({
            where: { id: clerkUserId },
            select: { id: true, name: true, email: true, role: true, status: true }
        });
        if (!userRow) {
            try {
                const syncResult = await syncUserFromClerk(clerkUserId);
                userRow = syncResult.user;
                const io = req.app.get('io');
                if (io) {
                    emitToSuperAdmins(io, 'user-login-sync', {
                        user: {
                            id: userRow.id,
                            name: userRow.name,
                            email: userRow.email,
                            role: userRow.role,
                            status: userRow.status,
                        },
                        source: syncResult.healed ? 'self-heal' : 'lazy-sync',
                        at: Date.now(),
                    });
                }
            } catch (syncErr) {
                console.error('[AuthMiddleware] syncUserFromClerk failed:', syncErr.message);
                return res.status(404).json({ error: 'User not found and sync failed' });
            }
        }

        req.user = {
            ...userRow,
            userId: userRow.id,
            name: userRow.name || 'Unknown',
        };
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
}

module.exports = authMiddleware;
