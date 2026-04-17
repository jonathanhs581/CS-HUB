const router = require('express').Router();
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const asyncHandler = require('../utils/asyncHandler');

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
    const { id: clerkUserId, name, email, role } = req.body;
    if (!clerkUserId || !name || !email || !role) {
        return res.status(400).json({ error: 'clerkUserId, name, email, and role are required' });
    }
    const validRoles = ['super_admin', 'supervisor', 'agent'];
    if (!validRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }
    
    const cleanEmail = email.toLowerCase().trim();
    const now = Math.floor(Date.now() / 1000);

    try {
        const user = await prisma.user.create({
            data: {
                id: clerkUserId,
                name: name.trim(),
                email: cleanEmail,
                role,
                status: 'offline',
                createdAt: now
            },
            select: { id: true, name: true, email: true, role: true, status: true, createdAt: true }
        });

        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_created', targetType: 'user', targetId: clerkUserId, targetLabel: name.trim(), ipAddress: req.headers['x-forwarded-for'] || req.ip });
        
        res.json(user);
    } catch (e) {
        if (e.code === 'P2002') {
            return res.status(409).json({ error: 'Email already taken' });
        }
        throw e;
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

    await prisma.user.delete({ where: { id } });
    
    logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'user_deleted', targetType: 'user', targetId: id, targetLabel: target.name, ipAddress: req.headers['x-forwarded-for'] || req.ip });
    res.json({ success: true });
}));

module.exports = router;
