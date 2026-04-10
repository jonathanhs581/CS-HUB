const router = require('express').Router();
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, saveDB } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');
const asyncHandler = require('../utils/asyncHandler');
const { getClientIp } = require('../utils/requestHelpers');
const { ROLES, LIMITS } = require('../utils/constants');

/**
 * Get all canned responses, optionally filtered by session
 */
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
    const { sessionId } = req.query;
    let rows;
    
    if (sessionId) {
        rows = dbAll(
            `SELECT * FROM canned_responses WHERE session_id IS NULL OR session_id = ? ORDER BY category ASC, title ASC`,
            [sessionId]
        );
    } else {
        rows = dbAll(`SELECT * FROM canned_responses ORDER BY category ASC, title ASC`);
    }
    res.json(rows);
}));

/**
 * Create new canned response
 */
router.post('/', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const { title, shortcut, content, category = 'umum', session_id = null } = req.body;
    
    // Validation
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
    const existing = dbGet('SELECT id FROM canned_responses WHERE shortcut = ?', [cleanShortcut]);
    if (existing) return res.status(409).json({ error: 'Shortcut already taken' });

    const id = crypto.randomUUID();
    const now = Date.now();
    
    dbRun(
        'INSERT INTO canned_responses (id, session_id, title, shortcut, content, category, created_by_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, session_id || null, title.trim(), cleanShortcut, content.trim(), category, req.user.userId, req.user.name, now]
    );
    saveDB();

    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'knowledge_base_added', targetType: 'canned_response', targetLabel: cleanShortcut,
        ipAddress: getClientIp(req)
    });

    const created = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
    res.json(created);
}));

/**
 * Update canned response (Partial)
 */
router.patch('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const { id } = req.params;
    const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'Canned response not found' });

    const { title, shortcut, content, category } = req.body;
    
    // Validate updates
    if (title !== undefined && (!title.trim() || title.length > LIMITS.CANNED_TITLE_MAX_LENGTH)) {
        return res.status(400).json({ error: `Title is required and must be < ${LIMITS.CANNED_TITLE_MAX_LENGTH} chars` });
    }
    if (shortcut && !shortcut.startsWith('/')) {
        return res.status(400).json({ error: 'Shortcut must start with /' });
    }
    if (shortcut && shortcut.trim() !== target.shortcut) {
        const dup = dbGet('SELECT id FROM canned_responses WHERE shortcut = ? AND id != ?', [shortcut.trim(), id]);
        if (dup) return res.status(409).json({ error: 'Shortcut already taken' });
    }
    if (content !== undefined && (!content.trim() || content.length > LIMITS.CANNED_CONTENT_MAX_LENGTH)) {
        return res.status(400).json({ error: `Content is required and must be < ${LIMITS.CANNED_CONTENT_MAX_LENGTH} chars` });
    }

    const updates = [];
    const params = [];
    
    if (title !== undefined) { updates.push('title = ?'); params.push(title.trim()); }
    if (shortcut !== undefined) { updates.push('shortcut = ?'); params.push(shortcut.trim()); }
    if (content !== undefined) { updates.push('content = ?'); params.push(content.trim()); }
    if (category !== undefined) { updates.push('category = ?'); params.push(category); }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    params.push(id);
    dbRun(`UPDATE canned_responses SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDB();

    const updated = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
    res.json(updated);
}));

/**
 * Delete canned response
 */
router.delete('/:id', authMiddleware, requireRole(ROLES.SUPER_ADMIN, ROLES.SUPERVISOR), asyncHandler(async (req, res) => {
    const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [req.params.id]);
    if (!target) return res.status(404).json({ error: 'Canned response not found' });
    
    dbRun('DELETE FROM canned_responses WHERE id = ?', [req.params.id]);
    saveDB();
    
    logAudit({
        userId: req.user.userId, userName: req.user.name, userRole: req.user.role,
        action: 'knowledge_base_deleted', targetType: 'canned_response', targetLabel: target.shortcut,
        ipAddress: getClientIp(req)
    });
    
    res.json({ success: true });
}));

module.exports = router;
