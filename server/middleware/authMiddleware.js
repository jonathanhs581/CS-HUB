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
    const role = bootstrapEmail && email === bootstrapEmail ? 'super_admin' : 'agent';

    // Atomic upsert — no separate findUnique needed.
    // Prisma's upsert compiles to a single SQL statement, eliminating the
    // TOCTOU race condition that existed when we did findUnique + upsert.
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
                        source: 'lazy-sync',
                        at: Date.now(),
                    });
                }
            } catch (syncErr) {
                return res.status(403).json({ error: 'Forbidden: user sync failed' });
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
