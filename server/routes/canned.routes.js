const router = require('express').Router();
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, saveDB } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { logAudit } = require('../utils/auditLogger');

router.get('/', authMiddleware, (req, res) => {
    try {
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
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const { title, shortcut, content, category = 'umum', session_id = null } = req.body;
        if (!title?.trim() || !shortcut?.trim() || !content?.trim()) {
            return res.status(400).json({ error: 'title, shortcut, and content are required' });
        }
        if (!shortcut.startsWith('/')) {
            return res.status(400).json({ error: 'Shortcut must start with /' });
        }
        if (content.length > 1000) {
            return res.status(400).json({ error: 'Content exceeds 1000 character limit' });
        }
        const existing = dbGet('SELECT id FROM canned_responses WHERE shortcut = ?', [shortcut.trim()]);
        if (existing) return res.status(409).json({ error: 'Shortcut already taken' });

        const id = crypto.randomUUID();
        const now = Date.now();
        dbRun(
            'INSERT INTO canned_responses (id, session_id, title, shortcut, content, category, created_by_id, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, session_id || null, title.trim(), shortcut.trim(), content.trim(), category, req.user.userId, req.user.name, now]
        );
        saveDB();
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'knowledge_base_added', targetType: 'canned_response', targetLabel: shortcut.trim(), ipAddress: req.ip || req.headers['x-forwarded-for'] });
        const created = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        res.json(created);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.patch('/:id', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const { id } = req.params;
        const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        if (!target) return res.status(404).json({ error: 'Canned response not found' });

        const { title, shortcut, content, category } = req.body;
        if (shortcut && !shortcut.startsWith('/')) {
            return res.status(400).json({ error: 'Shortcut must start with /' });
        }
        if (shortcut && shortcut !== target.shortcut) {
            const dup = dbGet('SELECT id FROM canned_responses WHERE shortcut = ? AND id != ?', [shortcut.trim(), id]);
            if (dup) return res.status(409).json({ error: 'Shortcut already taken' });
        }
        if (content && content.length > 1000) {
            return res.status(400).json({ error: 'Content exceeds 1000 character limit' });
        }

        const updates = [];
        const params = [];
        if (title) { updates.push('title = ?'); params.push(title.trim()); }
        if (shortcut) { updates.push('shortcut = ?'); params.push(shortcut.trim()); }
        if (content) { updates.push('content = ?'); params.push(content.trim()); }
        if (category) { updates.push('category = ?'); params.push(category); }

        if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

        params.push(id);
        dbRun(`UPDATE canned_responses SET ${updates.join(', ')} WHERE id = ?`, params);
        saveDB();
        const updated = dbGet('SELECT * FROM canned_responses WHERE id = ?', [id]);
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/:id', authMiddleware, requireRole('super_admin', 'supervisor'), (req, res) => {
    try {
        const target = dbGet('SELECT * FROM canned_responses WHERE id = ?', [req.params.id]);
        if (!target) return res.status(404).json({ error: 'Canned response not found' });
        dbRun('DELETE FROM canned_responses WHERE id = ?', [req.params.id]);
        saveDB();
        logAudit({ userId: req.user.userId, userName: req.user.name, userRole: req.user.role, action: 'knowledge_base_deleted', targetType: 'canned_response', targetLabel: target.shortcut, ipAddress: req.ip || req.headers['x-forwarded-for'] });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
