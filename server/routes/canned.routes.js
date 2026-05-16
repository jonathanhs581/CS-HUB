const router = require('express').Router();
const crypto = require('crypto');
const { prisma } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const asyncHandler = require('../utils/asyncHandler');
const { getClientIp } = require('../utils/requestHelpers');
const { ROLES, LIMITS } = require('../utils/constants');

router.get('/', authMiddleware, asyncHandler(async (req, res) => {
    const { sessionId } = req.query;
    let whereClause = {};

    if (sessionId) {
        whereClause = { OR: [{ sessionId: null }, { sessionId }] };
    }

    const rows = await prisma.cannedResponse.findMany({
        where: whereClause,
        orderBy: [{ category: 'asc' }, { title: 'asc' }]
    });

    res.json(rows);
}));

router.post('/', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const { title, shortcut, content, category = 'general', session_id = null } = req.body;
    
    if (!title?.trim() || !shortcut?.trim() || !content?.trim()) {
        return res.status(400).json({ error: 'title, shortcut, and content are required' });
    }
    if (!shortcut.startsWith('/')) {
        return res.status(400).json({ error: 'Shortcut must start with /' });
    }
    if (content.length > LIMITS.CANNED_CONTENT_MAX_LENGTH) {
        return res.status(400).json({ error: `Content exceeds ${LIMITS.CANNED_CONTENT_MAX_LENGTH} character limit` });
    }
    if (title.length > LIMITS.CANNED_TITLE_MAX_LENGTH) {
        return res.status(400).json({ error: `Title exceeds ${LIMITS.CANNED_TITLE_MAX_LENGTH} character limit` });
    }

    const cleanShortcut = shortcut.trim();
    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000); 

    try {
        const created = await prisma.cannedResponse.create({
            data: {
                id,
                sessionId: session_id || null,
                title: title.trim(),
                shortcut: cleanShortcut,
                content: content.trim(),
                category,
                createdById: req.user.userId,
                createdByName: req.user.name,
                createdAt: now
            }
        });

        logAudit({
            userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
            action: 'knowledge_base_added', targetType: 'canned_response', targetLabel: cleanShortcut,
            ipAddress: getClientIp(req)
        });

        res.json(created);
    } catch (e) {
        if (e.code === 'P2002') return res.status(409).json({ error: 'Shortcut already taken' });
        throw e;
    }
}));

router.patch('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const { id } = req.params;
    const target = await prisma.cannedResponse.findUnique({ where: { id } });
    if (!target) return res.status(404).json({ error: 'Canned response not found' });

    const { title, shortcut, content, category } = req.body;
    
    if (title !== undefined && (!title.trim() || title.length > LIMITS.CANNED_TITLE_MAX_LENGTH)) {
        return res.status(400).json({ error: `Title is required and must be < ${LIMITS.CANNED_TITLE_MAX_LENGTH} chars` });
    }
    if (shortcut && !shortcut.startsWith('/')) return res.status(400).json({ error: 'Shortcut must start with /' });
    if (content !== undefined && (!content.trim() || content.length > LIMITS.CANNED_CONTENT_MAX_LENGTH)) {
        return res.status(400).json({ error: `Content is required and must be < ${LIMITS.CANNED_CONTENT_MAX_LENGTH} chars` });
    }

    const updateData = {};
    if (title !== undefined) updateData.title = title.trim();
    if (shortcut !== undefined) updateData.shortcut = shortcut.trim();
    if (content !== undefined) updateData.content = content.trim();
    if (category !== undefined) updateData.category = category;

    if (Object.keys(updateData).length === 0) return res.status(400).json({ error: 'No fields to update' });

    try {
        const updated = await prisma.cannedResponse.update({
            where: { id },
            data: updateData
        });
        res.json(updated);
    } catch (e) {
        if (e.code === 'P2002') return res.status(409).json({ error: 'Shortcut already taken' });
        throw e;
    }
}));

router.delete('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const target = await prisma.cannedResponse.findUnique({ where: { id: req.params.id } });
    if (!target) return res.status(404).json({ error: 'Canned response not found' });
    
    await prisma.cannedResponse.delete({ where: { id: req.params.id } });
    
    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'knowledge_base_deleted', targetType: 'canned_response', targetLabel: target.shortcut,
        ipAddress: getClientIp(req)
    });
    
    res.json({ success: true });
}));

module.exports = router;
