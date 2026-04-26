export type AuditLog = {
  action: string
  createdAt: number
  detail: string | null
  id: string
  ipAddress: string | null
  targetId: string | null
  targetLabel: string | null
  targetType: string | null
  userId: string
  userName: string
  userRole: string
}

export type AuditLogFilters = {
  action: string
  dateFrom: string
  dateTo: string
  page: number
  userId: string
}

export type AuditLogsResponse = {
  logs: AuditLog[]
  page: number
  total: number
  totalPages: number
}

export type ApiAuditLogsResponse = {
  logs?: AuditLog[]
  page?: number
  total?: number
  totalPages?: number
}
