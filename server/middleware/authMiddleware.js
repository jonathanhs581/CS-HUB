const { verifyToken } = require('../auth');
const { prisma } = require('../db');

async function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const token = authHeader.slice(7);
    try {
        const payload = verifyToken(token);
        // Verify user still exists in DB and role hasn't changed since token was issued
        const userRow = await prisma.user.findUnique({
             where: { id: payload.userId },
             select: { name: true, role: true, status: true }
        });
        if (!userRow) {
            return res.status(401).json({ error: 'User no longer exists' });
        }
        if (userRow.role !== payload.role) {
            return res.status(401).json({ error: 'Role changed — please re-login' });
        }
        req.user = {
            userId: payload.userId,
            role: userRow.role,     // Use DB role, not JWT role
            name: userRow.name || 'Unknown',
        };
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
}

module.exports = authMiddleware;
