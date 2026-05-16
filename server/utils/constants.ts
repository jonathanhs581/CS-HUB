export const ROLES = {
  UNSET: 'unset',
  SUPER_ADMIN: 'super_admin',
  SUPERVISOR: 'supervisor',
  AGENT: 'agent',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export const USER_STATUS = {
  ONLINE: 'online',
  OFFLINE: 'offline',
  AWAY: 'away',
  LUNCH: 'lunch',
  DINNER: 'dinner',
} as const

export type UserStatus = (typeof USER_STATUS)[keyof typeof USER_STATUS]

export const LIMITS = {
  AUDIT_LOGS_MAX_PAGE_SIZE: 100,
  AUDIT_LOGS_DEFAULT_PAGE_SIZE: 50,
  CANNED_CONTENT_MAX_LENGTH: 1000,
  CANNED_TITLE_MAX_LENGTH: 100,
} as const
