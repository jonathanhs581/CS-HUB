/**
 * Standard Application Constants
 */

const ROLES = {
    UNSET: 'unset',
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

module.exports = {
    ROLES,
    USER_STATUS,
    LIMITS
};
