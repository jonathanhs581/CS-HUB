/**
 * Helpers for request processing and common logic
 */

const getClientIp = (req) => {
    return req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.ip;
};

const toSafeInt = (val, fallback = 0) => {
    const parsed = parseInt(val, 10);
    return isNaN(parsed) ? fallback : parsed;
};

const maskEmail = (email) => {
    if (!email || !email.includes('@')) return 'unknown';
    const [local, domain] = email.split('@');
    if (local.length <= 2) return `${local}***@${domain}`;
    return `${local.substring(0, 2)}***@${domain}`;
};

/**
 * Common success response wrapper (preserves existing shape but keeps it clean)
 */
const sendSuccess = (res, data, status = 200) => {
    return res.status(status).json(data);
};

/**
 * Common error response wrapper
 */
const sendError = (res, message, status = 500) => {
    return res.status(status).json({ error: message });
};

module.exports = {
    getClientIp,
    toSafeInt,
    maskEmail,
    sendSuccess,
    sendError
};
