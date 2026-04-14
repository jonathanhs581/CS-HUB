const { prisma } = require('../db');
const { RATE_LIMIT } = require('../utils/constants');

/**
 * Persistent Rate Limiter Middleware for Logins
 */
const loginRateLimiter = async (req, res, next) => {
    const email = (req.body.email || '').toLowerCase().trim();
    if (!email) return next();

    const now = Math.floor(Date.now() / 1000);
    try {
        const row = await prisma.loginAttempt.findUnique({ where: { email } });

        if (row && row.lockedUntil > now) {
            const remainingMinutes = Math.ceil((row.lockedUntil - now) / 60);
            return res.status(429).json({
                error: `Too many failed attempts. Try again in ${remainingMinutes} minute(s).`
            });
        }
        next();
    } catch (err) {
        next(err);
    }
};

/**
 * Record a failed login attempt in the database
 */
const recordFailedAttempt = async (email) => {
    const cleanEmail = email.toLowerCase().trim();
    const now = Math.floor(Date.now() / 1000);
    
    try {
        let row = await prisma.loginAttempt.findUnique({ where: { email: cleanEmail } });

        if (!row) {
            await prisma.loginAttempt.create({
                data: { email: cleanEmail, attempts: 1, lastAttempt: now, lockedUntil: 0 }
            });
        } else {
            const newAttempts = (row.attempts || 0) + 1;
            let lockedUntil = 0;

            if (newAttempts >= RATE_LIMIT.MAX_ATTEMPTS) {
                lockedUntil = now + (RATE_LIMIT.LOCK_TIME_MS / 1000);
            }

            await prisma.loginAttempt.update({
                where: { email: cleanEmail },
                data: {
                    attempts: lockedUntil > 0 ? 0 : newAttempts,
                    lastAttempt: now,
                    lockedUntil: Math.floor(lockedUntil)
                }
            });
        }
    } catch (error) {
        console.error('[RateLimiter] Error recording failed attempt:', error);
    }
};

/**
 * Clear login attempts on successful login
 */
const clearAttempts = async (email) => {
    const cleanEmail = email.toLowerCase().trim();
    try {
        await prisma.loginAttempt.delete({ where: { email: cleanEmail } });
    } catch (_) { 
        // Ignore if error because record doesn't exist. Prisma throws "Record to delete does not exist."
    }
};

module.exports = {
    loginRateLimiter,
    recordFailedAttempt,
    clearAttempts
};
