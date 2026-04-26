const crypto = require('crypto');
const { verifyToken, createClerkClient } = require('@clerk/backend');
const { prisma } = require('../db');

const clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
});

// Allowed origins for token audience (azp) validation.
// Prevents tokens from different Clerk apps sharing the same instance
// from being accepted by this backend.
const authorizedParties = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map(s => s.trim());

const USER_SELECT = {
    id: true,
    clerkUserId: true,
    name: true,
    email: true,
    role: true,
    status: true,
};

const USER_SELECT_WITH_CREATED_AT = {
    ...USER_SELECT,
    createdAt: true,
};
const VALID_APP_ROLES = new Set(['unset', 'super_admin', 'supervisor', 'agent']);

function normalizeEmail(value) {
    return (value || '').toLowerCase().trim();
}

function pickPrimaryEmail(clerkUser) {
    const primary = clerkUser.emailAddresses?.find(
        (item) => item.id === clerkUser.primaryEmailAddressId
    );
    return normalizeEmail(primary?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress);
}

async function fetchSuggestedRoleFromClerk(clerkUserId) {
    if (!clerkUserId) return null;

    try {
        const clerkUser = await clerkClient.users.getUser(clerkUserId);
        const metadataRole = typeof clerkUser.publicMetadata?.role === 'string'
            ? clerkUser.publicMetadata.role
            : null;
        return VALID_APP_ROLES.has(metadataRole) ? metadataRole : null;
    } catch (err) {
        console.warn(`[Auth] Failed to read Clerk metadata for ${clerkUserId}:`, err.message);
        return null;
    }
}

async function resolveIdentity(payload) {
    const clerkUserId = payload.sub;
    let email = normalizeEmail(payload.email || payload.email_address);
    let name = (payload.name || '').trim();
    let suggestedRole = null;

    if ((!email || !name) && clerkUserId) {
        try {
            const clerkUser = await clerkClient.users.getUser(clerkUserId);
            email = email || pickPrimaryEmail(clerkUser);
            const invitedName = typeof clerkUser.publicMetadata?.invitedName === 'string'
                ? clerkUser.publicMetadata.invitedName.trim()
                : '';
            const metadataRole = typeof clerkUser.publicMetadata?.role === 'string'
                ? clerkUser.publicMetadata.role
                : null;
            suggestedRole = VALID_APP_ROLES.has(metadataRole) ? metadataRole : null;
            name = name
                || invitedName
                || [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim()
                || clerkUser.username
                || email
                || 'Unknown';
        } catch (err) {
            console.warn(`[Auth] Failed to hydrate Clerk profile for ${clerkUserId}:`, err.message);
        }
    }

    return {
        clerkUserId,
        email,
        name: name || email || 'Unknown',
        suggestedRole,
    };
}

async function migrateLegacyUserId(tx, legacyUser, clerkUserId) {
    const newLocalUserId = crypto.randomUUID();

    // ── Step 1: Capture contact IDs assigned to this legacy user ──
    // Contacts have a FK to User, so we cannot use a sentinel string.
    // We null them temporarily and track which ones to re-assign.
    const affectedContacts = await tx.contact.findMany({
        where: { assignedTo: legacyUser.id },
        select: { id: true },
    });
    const affectedContactIds = affectedContacts.map(c => c.id);

    if (affectedContactIds.length > 0) {
        await tx.contact.updateMany({
            where: { id: { in: affectedContactIds } },
            data: { assignedTo: null },
        });
    }

    // ── Step 2: Detach non-FK references using sentinel markers ──
    await tx.internalNote.updateMany({
        where: { createdById: legacyUser.id },
        data: { createdById: '__migrating__' },
    });

    await tx.auditLog.updateMany({
        where: { userId: legacyUser.id },
        data: { userId: '__migrating__' },
    });

    await tx.cannedResponse.updateMany({
        where: { createdById: legacyUser.id },
        data: { createdById: '__migrating__' },
    });

    await tx.systemSetting.updateMany({
        where: { updatedBy: legacyUser.id },
        data: { updatedBy: '__migrating__' },
    });

    await tx.ticketHistory.updateMany({
        where: { assignedTo: legacyUser.id },
        data: { assignedTo: '__migrating__' },
    });

    await tx.ticketHistory.updateMany({
        where: { closedBy: legacyUser.id },
        data: { closedBy: '__migrating__' },
    });

    await tx.agentStateLog.updateMany({
        where: { userId: legacyUser.id },
        data: { userId: '__migrating__' },
    });

    // ── Step 3: Delete the legacy user (frees email + clerkUserId unique constraints) ──
    await tx.user.delete({
        where: { id: legacyUser.id },
    });

    // ── Step 4: Create the new user with a proper UUID ──
    await tx.user.create({
        data: {
            id: newLocalUserId,
            clerkUserId,
            name: legacyUser.name,
            email: legacyUser.email,
            role: legacyUser.role,
            status: legacyUser.status,
            createdAt: legacyUser.createdAt,
        },
    });

    // ── Step 5: Re-point all references to the new user ID ──
    if (affectedContactIds.length > 0) {
        await tx.contact.updateMany({
            where: { id: { in: affectedContactIds } },
            data: { assignedTo: newLocalUserId },
        });
    }

    await tx.internalNote.updateMany({
        where: { createdById: '__migrating__' },
        data: { createdById: newLocalUserId },
    });

    await tx.auditLog.updateMany({
        where: { userId: '__migrating__' },
        data: { userId: newLocalUserId },
    });

    await tx.cannedResponse.updateMany({
        where: { createdById: '__migrating__' },
        data: { createdById: newLocalUserId },
    });

    await tx.systemSetting.updateMany({
        where: { updatedBy: '__migrating__' },
        data: { updatedBy: newLocalUserId },
    });

    await tx.ticketHistory.updateMany({
        where: { assignedTo: '__migrating__' },
        data: { assignedTo: newLocalUserId },
    });

    await tx.ticketHistory.updateMany({
        where: { closedBy: '__migrating__' },
        data: { closedBy: newLocalUserId },
    });

    await tx.agentStateLog.updateMany({
        where: { userId: '__migrating__' },
        data: { userId: newLocalUserId },
    });

    return tx.user.findUnique({
        where: { id: newLocalUserId },
        select: USER_SELECT,
    });
}

/**
 * Finds or creates the local app user for a Clerk identity.
 * Local app IDs stay stable even if Clerk IDs or auth strategies change.
 */
async function findOrCreateUser(payload) {
    const clerkUserId = payload.sub;
    if (!clerkUserId) {
        throw new Error('Missing Clerk subject');
    }

    let user = await prisma.user.findUnique({
        where: { clerkUserId },
        select: USER_SELECT,
    });

    // Hot path: existing users should resolve from the local DB only.
    // Calling Clerk on every authenticated API request makes chat/session loads
    // depend on an external network round trip.
    if (user) return user;

    const { email, name, suggestedRole } = await resolveIdentity(payload);
    let roleHint = suggestedRole;

    if (!user) {
        roleHint = roleHint || await fetchSuggestedRoleFromClerk(clerkUserId);
        const existingByEmail = email
            ? await prisma.user.findUnique({
                where: { email },
                select: USER_SELECT_WITH_CREATED_AT,
            })
            : null;

        if (existingByEmail) {
            if (existingByEmail.id === clerkUserId) {
                user = await prisma.$transaction((tx) => migrateLegacyUserId(tx, existingByEmail, clerkUserId));
                console.log(`[Auth] ✅ Migrated legacy user id for ${email}: ${existingByEmail.id} -> ${user.id}`);
            } else {
                user = await prisma.user.update({
                    where: { id: existingByEmail.id },
                    data: {
                        clerkUserId,
                        email,
                        name: existingByEmail.name || name,
                        role: existingByEmail.role === 'unset' && roleHint ? roleHint : existingByEmail.role,
                        status: existingByEmail.status === 'invited' ? 'offline' : existingByEmail.status,
                    },
                    select: USER_SELECT,
                });
            }
        }
    }

    if (!user) {
        const legacyById = await prisma.user.findUnique({
            where: { id: clerkUserId },
            select: USER_SELECT_WITH_CREATED_AT,
        });

        if (legacyById && !legacyById.clerkUserId) {
            user = await prisma.$transaction((tx) => migrateLegacyUserId(tx, legacyById, clerkUserId));
            console.log(`[Auth] ✅ Backfilled local user id for legacy Clerk-linked user ${clerkUserId}`);
        }
    }

    if (!user) {
        if (!email) {
            throw new Error(`Unable to resolve email for Clerk user ${clerkUserId}`);
        }

        const bootstrapEmail = normalizeEmail(process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL);
        roleHint = roleHint || await fetchSuggestedRoleFromClerk(clerkUserId);
        const role = (bootstrapEmail && email === bootstrapEmail) ? 'super_admin' : (roleHint || 'unset');

        user = await prisma.user.create({
            data: {
                id: crypto.randomUUID(),
                clerkUserId,
                email,
                name,
                role,
                status: 'offline',
                createdAt: Math.floor(Date.now() / 1000),
            },
            select: USER_SELECT,
        });

        console.log(`[Auth] ✅ First-touch: created local user ${user.id} for Clerk user ${clerkUserId} (${user.email}) role=${user.role}`);
    }

    const bootstrapEmail = normalizeEmail(process.env.CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL);
    if (bootstrapEmail && user.email === bootstrapEmail && user.role !== 'super_admin') {
        user = await prisma.user.update({
            where: { id: user.id },
            data: { role: 'super_admin' },
            select: USER_SELECT,
        });
    }

    return user;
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
            authorizedParties,
        });
        

        if (!payload.sub) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const user = await findOrCreateUser(payload);
        req.user = {
            ...user,
            userId: user.id,
            clerkUserId: user.clerkUserId,
            name: user.name || 'Unknown',
        };
        next();
    } catch (err) {
        console.error(`[AuthMiddleware] ❌ Auth failed for ${req.method} ${req.originalUrl}:`, err.message || err);
        if (err.reason) console.error(`[AuthMiddleware]    Reason:`, err.reason);
        if (err.code) console.error(`[AuthMiddleware]    Code:`, err.code);
        return res.status(401).json({ error: 'Unauthorized' });
    }
}

module.exports = authMiddleware;
module.exports.USER_SELECT = USER_SELECT;
module.exports.findOrCreateUser = findOrCreateUser;
