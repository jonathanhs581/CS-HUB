import { useMemo, useState } from 'react'
import { format, formatDistanceToNow } from 'date-fns'
import {
  DownloadIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useUsersQuery } from '@/features/users/queries'
import { runInBackground } from '@/lib/async'
import { downloadTextFile } from '@/lib/download'
import { cn } from '@/lib/utils'

import { useAuditActionsQuery, useAuditLogsQuery } from '../queries'
import {
  ALL_ACTIONS_VALUE,
  ALL_USERS_VALUE,
  AUDIT_LOG_PAGE_SIZE,
  createAuditCsv,
  formatAuditDate,
  formatAuditRole,
  formatIpAddress,
  getActionTone,
  getAuditTarget,
  getRoleTone,
} from '../utils'

export function AuditLogsPage() {
  const [page, setPage] = useState(1)
  const [actionFilter, setActionFilter] = useState(ALL_ACTIONS_VALUE)
  const [userFilter, setUserFilter] = useState(ALL_USERS_VALUE)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const logsQuery = useAuditLogsQuery({
    action: actionFilter,
    dateFrom,
    dateTo,
    page,
    userId: userFilter,
  })
  const actionsQuery = useAuditActionsQuery()
  const usersQuery = useUsersQuery()
  const auditData = logsQuery.data
  const logs = auditData?.logs ?? []
  const users = usersQuery.data ?? []
  const actions = actionsQuery.data ?? []

  const lastUpdatedLabel = useMemo(() => {
    if (!logsQuery.dataUpdatedAt) return 'not loaded yet'

    return formatDistanceToNow(logsQuery.dataUpdatedAt, { addSuffix: true })
  }, [logsQuery.dataUpdatedAt])

  const rangeStart =
    auditData && auditData.total > 0
      ? (auditData.page - 1) * AUDIT_LOG_PAGE_SIZE + 1
      : 0
  const rangeEnd = auditData
    ? Math.min(auditData.page * AUDIT_LOG_PAGE_SIZE, auditData.total)
    : 0

  function refreshLogs() {
    runInBackground(logsQuery.refetch())
  }

  function downloadAuditCsv() {
    const csv = createAuditCsv(logs)
    const filename = `audit-log-${format(new Date(), 'yyyy-MM-dd')}.csv`

    downloadTextFile({
      content: csv,
      filename,
      type: 'text/csv;charset=utf-8',
    })
  }

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <ShieldCheckIcon className="size-5" />
              Audit logs
            </h1>
            <p className="text-sm text-muted-foreground">
              {auditData?.total ?? 0} event{auditData?.total === 1 ? '' : 's'} ·
              updated {lastUpdatedLabel}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={logsQuery.isFetching}
              onClick={refreshLogs}
              type="button"
              variant="outline"
            >
              {logsQuery.isFetching ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-4" />
              )}
              Refresh
            </Button>
            <Button
              disabled={logs.length === 0}
              onClick={downloadAuditCsv}
              type="button"
              variant="secondary"
            >
              <DownloadIcon className="size-4" />
              <span className="hidden sm:inline">Export current page</span>
              <span className="sm:hidden">Export</span>
            </Button>
          </div>
        </header>

        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                From
              </span>
              <Input
                onChange={(event) => {
                  setDateFrom(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={dateFrom}
              />
            </div>
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                To
              </span>
              <Input
                onChange={(event) => {
                  setDateTo(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={dateTo}
              />
            </div>
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Action
              </span>
              <Select
                onValueChange={(value) => {
                  setActionFilter(value ?? ALL_ACTIONS_VALUE)
                  setPage(1)
                }}
                value={actionFilter}
              >
                <SelectTrigger className="min-w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_ACTIONS_VALUE}>All actions</SelectItem>
                  {actions.map((action) => (
                    <SelectItem key={action} value={action}>
                      {action}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                User
              </span>
              <Select
                onValueChange={(value) => {
                  setUserFilter(value ?? ALL_USERS_VALUE)
                  setPage(1)
                }}
                value={userFilter}
              >
                <SelectTrigger className="min-w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_USERS_VALUE}>All users</SelectItem>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.name} ({formatAuditRole(user.role)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={() => {
                setActionFilter(ALL_ACTIONS_VALUE)
                setDateFrom('')
                setDateTo('')
                setPage(1)
                setUserFilter(ALL_USERS_VALUE)
              }}
              type="button"
              variant="ghost"
            >
              <RotateCcwIcon className="size-4" />
              Reset
            </Button>
          </CardContent>
        </Card>

        <section className="rounded-lg border border-border bg-card">
          {logsQuery.isPending ? (
            <div className="flex min-h-96 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading audit logs
            </div>
          ) : logsQuery.isError ? (
            <div className="grid min-h-96 place-items-center p-6 text-center">
              <div className="grid gap-3">
                <p className="text-sm font-medium">Audit logs unavailable</p>
                <Button
                  onClick={refreshLogs}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Retry
                </Button>
              </div>
            </div>
          ) : logs.length === 0 ? (
            <div className="grid min-h-96 place-items-center p-6 text-sm text-muted-foreground">
              No logs match these filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-44">Time</TableHead>
                    <TableHead className="min-w-44">User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="min-w-44">Action</TableHead>
                    <TableHead className="min-w-44">Target</TableHead>
                    <TableHead className="min-w-64">Detail</TableHead>
                    <TableHead className="text-right">IP address</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatAuditDate(log.createdAt)}
                      </TableCell>
                      <TableCell className="font-medium">{log.userName}</TableCell>
                      <TableCell>
                        <Badge
                          className={cn(getRoleTone(log.userRole))}
                          variant="secondary"
                        >
                          {formatAuditRole(log.userRole)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={cn(getActionTone(log.action))}
                          variant="outline"
                        >
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{getAuditTarget(log)}</TableCell>
                      <TableCell
                        className="max-w-sm truncate text-sm text-muted-foreground"
                        title={log.detail ?? undefined}
                      >
                        {log.detail ?? '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">
                        {formatIpAddress(log.ipAddress)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
            <p className="text-sm text-muted-foreground">
              Showing {rangeStart}-{rangeEnd} of {auditData?.total ?? 0}
            </p>
            <div className="flex items-center gap-2">
              <Button
                disabled={page <= 1 || logsQuery.isFetching}
                onClick={() => setPage((currentPage) => currentPage - 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {auditData?.page ?? page} of {auditData?.totalPages ?? 1}
              </span>
              <Button
                disabled={
                  logsQuery.isFetching || page >= (auditData?.totalPages ?? 1)
                }
                onClick={() => setPage((currentPage) => currentPage + 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
