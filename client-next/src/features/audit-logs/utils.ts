import { format } from 'date-fns'

import type { ApiAuditLogsResponse, AuditLog, AuditLogsResponse } from './types'

export const ALL_ACTIONS_VALUE = 'all-actions'
export const ALL_USERS_VALUE = 'all-users'
export const AUDIT_LOG_PAGE_SIZE = 50

const actionToneByName: Record<string, string> = {
  ai_disabled: 'border-violet-500/30 bg-violet-500/10 text-violet-700',
  ai_enabled: 'border-violet-500/30 bg-violet-500/10 text-violet-700',
  chat_assigned: 'border-muted bg-muted text-muted-foreground',
  contact_tagged: 'border-muted bg-muted text-muted-foreground',
  contact_untagged: 'border-muted bg-muted text-muted-foreground',
  knowledge_base_added: 'border-violet-500/30 bg-violet-500/10 text-violet-700',
  knowledge_base_deleted:
    'border-violet-500/30 bg-violet-500/10 text-violet-700',
  login: 'border-sky-500/30 bg-sky-500/10 text-sky-700',
  login_failed: 'border-sky-500/30 bg-sky-500/10 text-sky-700',
  logout: 'border-sky-500/30 bg-sky-500/10 text-sky-700',
  message_sent: 'border-muted bg-muted text-muted-foreground',
  note_added: 'border-muted bg-muted text-muted-foreground',
  note_deleted: 'border-muted bg-muted text-muted-foreground',
  password_changed: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
  session_added: 'border-primary/30 bg-primary/10 text-primary',
  session_deleted: 'border-primary/30 bg-primary/10 text-primary',
  session_reconnected: 'border-primary/30 bg-primary/10 text-primary',
  status_changed: 'border-sky-500/30 bg-sky-500/10 text-sky-700',
  user_created: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
  user_deleted: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
  user_updated: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
}

const roleToneByName: Record<string, string> = {
  agent: 'bg-primary/10 text-primary',
  super_admin: 'bg-destructive/10 text-destructive',
  supervisor: 'bg-sky-500/10 text-sky-700',
}

export function mapAuditLogsResponse(
  response: ApiAuditLogsResponse,
): AuditLogsResponse {
  return {
    logs: Array.isArray(response.logs) ? response.logs : [],
    page: response.page ?? 1,
    total: response.total ?? 0,
    totalPages: response.totalPages ?? 1,
  }
}

export function toAuditTimestamp(dateValue: string, endOfDay: boolean) {
  const date = new Date(dateValue)

  if (Number.isNaN(date.getTime())) return undefined
  if (endOfDay) date.setHours(23, 59, 59, 999)

  return Math.floor(date.getTime() / 1000)
}

export function getActionTone(action: string) {
  return (
    actionToneByName[action] ??
    'border-border bg-muted text-muted-foreground'
  )
}

export function getRoleTone(role: string) {
  return roleToneByName[role] ?? 'bg-muted text-muted-foreground'
}

export function formatAuditDate(timestamp: number) {
  return format(new Date(timestamp * 1000), 'dd MMM yyyy, HH:mm:ss')
}

export function formatAuditRole(role: string) {
  return role.replace(/_/g, ' ')
}

export function getAuditTarget(log: AuditLog) {
  if (log.targetLabel) return log.targetLabel
  if (log.targetId && log.targetId !== 'null') return log.targetId

  return '-'
}

export function formatIpAddress(ipAddress: string | null) {
  if (!ipAddress) return '-'
  const normalizedIpAddress = ipAddress.trim()
  const ipv4MappedPrefix = '::ffff:'

  if (normalizedIpAddress === '::1') return 'localhost'
  if (normalizedIpAddress === `${ipv4MappedPrefix}127.0.0.1`) {
    return 'localhost'
  }
  if (normalizedIpAddress.startsWith(ipv4MappedPrefix)) {
    return normalizedIpAddress.slice(ipv4MappedPrefix.length)
  }

  return normalizedIpAddress
}

export function escapeCsvValue(value: string | number | null | undefined) {
  const normalizedValue = value == null ? '' : String(value)

  return `"${normalizedValue.replace(/"/g, '""')}"`
}

export function createAuditCsv(logs: AuditLog[]) {
  const headers = [
    'Time',
    'User ID',
    'User Name',
    'Role',
    'Action',
    'Target Type',
    'Target',
    'Detail',
    'IP Address',
  ]

  const rows = logs.map((log) =>
    [
      formatAuditDate(log.createdAt),
      log.userId,
      log.userName,
      log.userRole,
      log.action,
      log.targetType,
      getAuditTarget(log),
      log.detail,
      formatIpAddress(log.ipAddress),
    ]
      .map(escapeCsvValue)
      .join(','),
  )

  return [headers.join(','), ...rows].join('\n')
}
