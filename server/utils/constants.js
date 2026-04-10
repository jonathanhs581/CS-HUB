/**
 * Standard Application Constants
 */

const ROLES = {
    SUPER_ADMIN: 'super_admin',
    SUPERVISOR: 'supervisor',
    AGENT: 'agent'
};

const USER_STATUS = {
    ONLINE: 'online',
    OFFLINE: 'offline',
    AWAY: 'away',
    LUNCH: 'lunch',
    DINNER: 'dinner'
};

const LIMITS = {
    AUDIT_LOGS_MAX_PAGE_SIZE: 100,
    AUDIT_LOGS_DEFAULT_PAGE_SIZE: 50,
    CANNED_CONTENT_MAX_LENGTH: 1000,
    CANNED_TITLE_MAX_LENGTH: 100
};

const RATE_LIMIT = {
    MAX_ATTEMPTS: 5,
    LOCK_TIME_MS: 15 * 60 * 1000 // 15 minutes
};

module.exports = {
    ROLES,
    USER_STATUS,
    LIMITS,
    RATE_LIMIT
};
