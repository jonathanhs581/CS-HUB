const { verifyToken } = require('../auth');
const { dbGet } = require('../db');

function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const token = authHeader.slice(7);
    try {
        const payload = verifyToken(token);
        // Enrich req.user with name from DB (JWT only stores userId + role)
        const userRow = dbGet('SELECT name FROM users WHERE id = ?', [payload.userId]);
        req.user = {
            userId: payload.userId,
            role: payload.role,
            name: userRow?.name || 'Unknown',
        };
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
}

module.exports = authMiddleware;
