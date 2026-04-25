const router = require('express').Router();
const { createClerkClient } = require('@clerk/backend');
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const asyncHandler = require('../utils/asyncHandler');

const clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
});

router.get('/', authMiddleware, requireRole('super_admin'), asyncHandler(async (req, res) => {
    const users = await prisma.user.findMany({
        select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
        orderBy: { createdAt: 'asc' }
    });
    res.json(users);
}));

router.get('/agents', authMiddleware, requireRole('super_admin', 'supervisor', 'agent'), asyncHandler(async (req, res) => {
    const agents = await prisma.user.findMany({
        where: { role: 'agent' },
        select: { id: true, name: true, status: true },
        orderBy: { name: 'asc' }
    });
    res.json(agents);
}));

router.post('/', authMiddleware, requireRole('super_admin'), asyncHandler(async (req, res) => {
    const { name, email, role } = req.body;
    if (!name || !email || !role) {
        return res.status(400).json({ error: 'name, email, and role are required' });
    }
    const validRoles = ['super_admin', 'supervisor', 'agent'];
    if (!validRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const trimmedName = name.trim();

    // Check if user already exists in local DB
    const existingUser = await prisma.user.findFirst({ where: { email: cleanEmail } });
    if (existingUser) {
        return res.status(409).json({ error: 'Email sudah terdaftar' });
    }

    // --- Send Clerk Invitation ---
    // The role and name are stored in publicMetadata so that when the user
    // accepts the invite and signs up (via Google SSO or Magic Link),
    // our Clerk webhook (user.created) can read the metadata and assign
    // the correct role in our local database.
    try {
        const invitation = await clerkClient.invitations.createInvitation({
            emailAddress: cleanEmail,
            publicMetadata: { role, invitedName: trimmedName },
            redirectUrl: (process.env.CLERK_INVITE_REDIRECT_URL || process.env.CORS_ORIGIN?.split(',')[0] || 'http://localhost:5173') + '/sign-up',
            ignoreExisting: false,
        });

        logAudit({
            userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
            action: 'user_invited', targetType: 'user', targetId: cleanEmail,
            targetLabel: trimmedName, detail: `role=${role}`,
            ipAddress: req.headers['x-forwarded-for'] || req.ip
        });

        res.json({
            success: true,
            name: trimmedName,
            email: cleanEmail,
            role,
            status: 'invited',
            invitationId: invitation.id,
        });
    } catch (clerkErr) {
        const msg = clerkErr?.errors?.[0]?.longMessage
            || clerkErr?.errors?.[0]?.message
            || clerkErr.message
            || 'Failed to send invitation';
        console.error('[InviteUser] Clerk error:', msg);
        return res.status(422).json({ error: msg });
    }
}));

router.patch('/:id', authMiddleware, requireRole('super_admin'), asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, email, role } = req.body;

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (role && id === req.user.userId) {
        return res.status(400).json({ error: 'Cannot change your own role' });
    }

    const validRoles = ['super_admin', 'supervisor', 'agent'];
    if (role && !validRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }

    const data = {};
    if (name) data.name = name.trim();
    if (email) data.email = email.toLowerCase().trim();
    if (role) data.role = role;

    if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No fields to update' });

    try {
        const user = await prisma.user.update({
            where: { id },
            data,
            select: { id: true, name: true, email: true, role: true, status: true, createdAt: true }
        });

        const changedKeys = [];
        if (name) changedKeys.push('name');
        if (email) changedKeys.push('email');
        if (role) changedKeys.push('role');

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_updated', targetType: 'user', targetId: id, targetLabel: target.name, detail: changedKeys.join(', '), ipAddress: req.headers['x-forwarded-for'] || req.ip });

        res.json(user);
    } catch (e) {
        if (e.code === 'P2002') {
            return res.status(409).json({ error: 'Email already taken' });
        }
        throw e;
    }
}));

router.delete('/:id', authMiddleware, requireRole('super_admin'), asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (id === req.user.userId) {
        return res.status(400).json({ error: 'Cannot delete your own account' });
    }
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (target.role === 'super_admin') {
        const superAdminCount = await prisma.user.count({ where: { role: 'super_admin' } });
        if (superAdminCount <= 1) {
            return res.status(400).json({ error: 'Cannot delete the last super admin' });
        }
    }

    try {
        await clerkClient.users.deleteUser(id);
    } catch (err) {
        // Clerk returns a 404 if the user doesn't exist, which is fine, we still want to delete from Prisma.
        if (err.status !== 404) {
            console.error(`[DeleteUser] Failed to delete user from Clerk:`, err.message);
        }
    }

    await prisma.user.delete({ where: { id } });
    
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_deleted', targetType: 'user', targetId: id, targetLabel: target.name, ipAddress: req.headers['x-forwarded-for'] || req.ip });
    res.json({ success: true });
}));

module.exports = router;
