const { dbGet, dbRun, saveDB } = require('../db');
const { RATE_LIMIT } = require('../utils/constants');

/**
 * Persistent Rate Limiter Middleware for Logins
 */
const loginRateLimiter = (req, res, next) => {
    const email = (req.body.email || '').toLowerCase().trim();
    if (!email) return next();

    const now = Math.floor(Date.now() / 1000);
    const row = dbGet('SELECT * FROM login_attempts WHERE email = ?', [email]);

    if (row && row.locked_until > now) {
        const remainingMinutes = Math.ceil((row.locked_until - now) / 60);
        return res.status(429).json({
            error: `Too many failed attempts. Try again in ${remainingMinutes} minute(s).`
        });
    }

    next();
};

/**
 * Record a failed login attempt in the database
 */
const recordFailedAttempt = (email) => {
    const cleanEmail = email.toLowerCase().trim();
    const now = Math.floor(Date.now() / 1000);
    const row = dbGet('SELECT * FROM login_attempts WHERE email = ?', [cleanEmail]);

    if (!row) {
        dbRun(
            'INSERT INTO login_attempts (email, attempts, last_attempt, locked_until) VALUES (?, ?, ?, ?)',
            [cleanEmail, 1, now, 0]
        );
    } else {
        const newAttempts = row.attempts + 1;
        let lockedUntil = 0;

        if (newAttempts >= RATE_LIMIT.MAX_ATTEMPTS) {
            lockedUntil = now + (RATE_LIMIT.LOCK_TIME_MS / 1000);
        }

        dbRun(
            'UPDATE login_attempts SET attempts = ?, last_attempt = ?, locked_until = ? WHERE email = ?',
            [lockedUntil > 0 ? 0 : newAttempts, now, lockedUntil, cleanEmail]
        );
    }
    saveDB();
};

/**
 * Clear login attempts on successful login
 */
const clearAttempts = (email) => {
    const cleanEmail = email.toLowerCase().trim();
    dbRun('DELETE FROM login_attempts WHERE email = ?', [cleanEmail]);
    saveDB();
};

module.exports = {
    loginRateLimiter,
    recordFailedAttempt,
    clearAttempts
};
