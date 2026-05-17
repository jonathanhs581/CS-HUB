import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  LoaderCircleIcon,
  MessageSquareIcon,
  RadioIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  UserMinusIcon,
  UsersIcon,
  WifiIcon,
} from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress'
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
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { runInBackground } from '@/lib/async'
import { cn } from '@/lib/utils'

import {
  useAssignQueueTicketMutation,
  useResetMonitoringUnreadMutation,
} from '../mutations'
import {
  useMonitoringActivityQuery,
  useMonitoringAgentsQuery,
  useMonitoringOverviewQuery,
  useMonitoringQueueQuery,
} from '../queries'
import type {
  MonitoringActivity,
  MonitoringAgent,
  MonitoringDays,
  MonitoringQueueItem,
} from '../types'
import {
  formatActivityTime,
  formatMonitoringDuration,
  formatMonitoringTime,
  formatWaitingMinutes,
  getActivityTone,
  getDisplayContactName,
  getStatusTone,
  getTicketCapacityTone,
  monitoringDayOptions,
} from '../utils'

type MetricCardProps = {
  alert?: boolean
  icon: typeof UsersIcon
  label: string
  subtext: string
  value: number
}

type AgentsTableProps = {
  agents: MonitoringAgent[]
  canReassign: boolean
  nowMs: number
  onlineAgents: MonitoringAgent[]
  onAssign: (input: { agentId: string; jid: string; sessionId: string }) => void
  pendingAssign: boolean
}

type QueueTableProps = {
  items: MonitoringQueueItem[]
  onlineAgents: MonitoringAgent[]
  onAssign: (input: { agentId: string; jid: string; sessionId: string }) => void
  pendingAssign: boolean
}

type ActivityFeedProps = {
  activity: MonitoringActivity[]
}

function MetricCard({
  alert = false,
  icon: Icon,
  label,
  subtext,
  value,
}: MetricCardProps) {
  return (
    <Card className={cn(alert && 'border-destructive/40 bg-destructive/5')}>
      <CardContent className="grid gap-2 p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="flex size-8 items-center justify-center rounded-md bg-muted text-primary">
            <Icon className="size-4" />
          </span>
          {label}
        </div>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        <p className="text-xs text-muted-foreground">{subtext}</p>
      </CardContent>
    </Card>
  )
}

function AgentsTable({
  agents,
  canReassign,
  nowMs,
  onlineAgents,
  onAssign,
  pendingAssign,
}: AgentsTableProps) {
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null)

  if (agents.length === 0) {
    return (
      <div className="grid min-h-40 place-items-center text-sm text-muted-foreground">
        No agents registered.
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Agent</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Timer</TableHead>
          <TableHead>Tickets</TableHead>
          <TableHead>Unread</TableHead>
          <TableHead>Last active</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {agents.map((agent) => {
          const expanded = expandedAgentId === agent.id
          const maxTickets = agent.max_tickets || 20
          const ticketPercent = Math.min(
            (agent.ticket_count / maxTickets) * 100,
            100,
          )

          return (
            <Fragment key={agent.id}>
              <TableRow>
                <TableCell className="font-medium">{agent.name}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <span
                      className={cn('size-2 rounded-full', getStatusTone(agent.status))}
                    />
                    {agent.status}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">
                  {formatMonitoringDuration(agent.status_changed_at, nowMs)}
                </TableCell>
                <TableCell>
                  <div className="grid min-w-24 gap-1">
                    <span className="font-semibold tabular-nums">
                      {agent.ticket_count}
                    </span>
                    <Progress value={ticketPercent}>
                      <ProgressTrack>
                        <ProgressIndicator
                          className={cn(
                            getTicketCapacityTone(agent.ticket_count, maxTickets),
                          )}
                        />
                      </ProgressTrack>
                    </Progress>
                  </div>
                </TableCell>
                <TableCell>
                  {agent.unread_count > 0 ? (
                    <Badge>{agent.unread_count}</Badge>
                  ) : (
                    <span className="text-muted-foreground">0</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatMonitoringTime(agent.last_active_at)}
                </TableCell>
                <TableCell className="text-right">
                  {canReassign && agent.tickets.length > 0 ? (
                    <Button
                      onClick={() =>
                        setExpandedAgentId(expanded ? null : agent.id)
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {expanded ? 'Hide' : 'View tickets'}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
              {expanded ? (
                <TableRow>
                  <TableCell className="bg-muted/30" colSpan={7}>
                    <div className="grid gap-2">
                      {agent.tickets.map((ticket) => (
                        <div
                          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-3"
                          key={`${agent.id}-${ticket.session_name}-${ticket.jid}`}
                        >
                          <div className="grid gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">
                                {getDisplayContactName({
                                  jid: ticket.jid,
                                  name: ticket.name,
                                })}
                              </span>
                              {ticket.tag ? (
                                <Badge variant="secondary">{ticket.tag}</Badge>
                              ) : null}
                              {ticket.unread_count > 0 ? (
                                <Badge>{ticket.unread_count} unread</Badge>
                              ) : null}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {ticket.session_name}
                            </p>
                          </div>
                          {ticket.session_id ? (
                            <AssignMenu
                              disabled={pendingAssign}
                              itemLabel="Take over"
                              onAssign={(agentId) =>
                                onAssign({
                                  agentId,
                                  jid: ticket.jid,
                                  sessionId: ticket.session_id as string,
                                })
                              }
                              onlineAgents={onlineAgents}
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          )
        })}
      </TableBody>
    </Table>
  )
}

function QueueTable({
  items,
  onlineAgents,
  onAssign,
  pendingAssign,
}: QueueTableProps) {
  if (items.length === 0) {
    return (
      <div className="grid min-h-40 place-items-center gap-2 text-center text-sm text-primary">
        <CheckCircle2Icon className="size-5" />
        All chats are assigned.
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Contact</TableHead>
          <TableHead>Session</TableHead>
          <TableHead>Waiting</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={`${item.session_id}-${item.jid}`}>
            <TableCell className="font-medium">
              {getDisplayContactName({ jid: item.jid, name: item.name })}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {item.session_name ?? item.session_id}
            </TableCell>
            <TableCell>
              <span
                className={cn(
                  item.waiting_minutes > 30
                    ? 'font-medium text-destructive'
                    : 'text-muted-foreground',
                )}
              >
                {formatWaitingMinutes(item)}
              </span>
            </TableCell>
            <TableCell className="text-right">
              <AssignMenu
                disabled={pendingAssign}
                itemLabel="Assign"
                onAssign={(agentId) =>
                  onAssign({
                    agentId,
                    jid: item.jid,
                    sessionId: item.session_id,
                  })
                }
                onlineAgents={onlineAgents}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function ActivityFeed({ activity }: ActivityFeedProps) {
  if (activity.length === 0) {
    return (
      <div className="grid min-h-40 place-items-center text-sm text-muted-foreground">
        No activity yet.
      </div>
    )
  }

  return (
    <div className="grid gap-4 p-4">
      {activity.map((item) => (
        <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3" key={item.id}>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatActivityTime(item)}
          </span>
          <p className="text-sm">
            <span className={cn('font-medium', getActivityTone(item.type))}>
              {item.agent_name}
            </span>{' '}
            <span className="text-muted-foreground">{item.detail}</span>
          </p>
        </div>
      ))}
    </div>
  )
}

type AssignMenuProps = {
  disabled: boolean
  itemLabel: string
  onAssign: (agentId: string) => void
  onlineAgents: MonitoringAgent[]
}

function AssignMenu({
  disabled,
  itemLabel,
  onAssign,
  onlineAgents,
}: AssignMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled || onlineAgents.length === 0}
        render={
          <Button size="sm" type="button">
            {itemLabel}
            <ChevronDownIcon className="size-4" />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Online agents</DropdownMenuLabel>
        {onlineAgents.map((agent) => (
          <DropdownMenuItem key={agent.id} onClick={() => onAssign(agent.id)}>
            {agent.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function sortOnlineAgentsFirst(
  firstAgent: MonitoringAgent,
  secondAgent: MonitoringAgent,
) {
  if (firstAgent.status === secondAgent.status) return 0
  if (firstAgent.status === 'online') return -1
  if (secondAgent.status === 'online') return 1

  return firstAgent.name.localeCompare(secondAgent.name)
}

export function MonitoringPage() {
  const { user } = useAppAuth()
  const [days, setDays] = useState<MonitoringDays>(30)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [queuePage, setQueuePage] = useState(1)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const overviewQuery = useMonitoringOverviewQuery(days)
  const agentsQuery = useMonitoringAgentsQuery()
  const queueQuery = useMonitoringQueueQuery({ days, page: queuePage })
  const activityQuery = useMonitoringActivityQuery()
  const assignMutation = useAssignQueueTicketMutation()
  const resetUnreadMutation = useResetMonitoringUnreadMutation()
  const overview = overviewQuery.data
  const agents = useMemo(() => {
    const sortedAgents = [...(agentsQuery.data ?? [])]

    return sortedAgents.sort(sortOnlineAgentsFirst)
  }, [agentsQuery.data])
  const onlineAgents = agents.filter((agent) => agent.status === 'online')
  const queue = queueQuery.data?.data ?? []
  const activity = activityQuery.data ?? []
  const isInitialLoading =
    overviewQuery.isPending && agentsQuery.isPending && queueQuery.isPending

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30000)

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Monitoring</h1>
            <p className="text-sm text-muted-foreground">
              Supervisor view for agent status, queues, and live activity
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select
              onValueChange={(value) => {
                const nextDays = Number(value ?? 30) as MonitoringDays
                setDays(nextDays)
                setQueuePage(1)
              }}
              value={String(days)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {monitoringDayOptions.map((option) => (
                  <SelectItem key={option.value} value={String(option.value)}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={
                overviewQuery.isFetching ||
                agentsQuery.isFetching ||
                queueQuery.isFetching ||
                activityQuery.isFetching
              }
              onClick={() => {
                runInBackground(overviewQuery.refetch())
                runInBackground(agentsQuery.refetch())
                runInBackground(queueQuery.refetch())
                runInBackground(activityQuery.refetch())
              }}
              type="button"
              variant="outline"
            >
              <RefreshCwIcon className="size-4" />
              Refresh
            </Button>
            {user?.role === 'super_admin' ? (
              <Button
                onClick={() => setResetDialogOpen(true)}
                type="button"
                variant="outline"
              >
                <RotateCcwIcon className="size-4" />
                Reset unread
              </Button>
            ) : null}
          </div>
        </header>

        {isInitialLoading ? (
          <Card>
            <CardContent className="flex min-h-80 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading monitoring data
            </CardContent>
          </Card>
        ) : overviewQuery.isError ? (
          <Card>
            <CardContent className="grid min-h-80 place-items-center p-6 text-center">
              <div className="grid gap-3">
                <p className="text-sm font-medium">Monitoring unavailable</p>
                <Button
                  onClick={() => {
                    runInBackground(overviewQuery.refetch())
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Retry
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : overview ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <MetricCard
                icon={UsersIcon}
                label="Agents"
                subtext={`${overview.online_agents} online · ${overview.busy_agents} away`}
                value={overview.total_agents}
              />
              <MetricCard
                icon={MessageSquareIcon}
                label="Chats"
                subtext="Today"
                value={overview.total_chats_today}
              />
              <MetricCard
                icon={RadioIcon}
                label="Unread"
                subtext="Total unread"
                value={overview.total_unread}
              />
              <MetricCard
                alert={overview.unassigned_chats > 0}
                icon={UserMinusIcon}
                label="Unassigned"
                subtext={`${queue.length} waiting in view`}
                value={overview.unassigned_chats}
              />
              <MetricCard
                alert={overview.urgent_chats > 0}
                icon={AlertTriangleIcon}
                label="Urgent"
                subtext="High priority"
                value={overview.urgent_chats}
              />
              <MetricCard
                icon={WifiIcon}
                label="Sessions"
                subtext={`${
                  overview.sessions.filter(
                    (session) => session.status === 'connected',
                  ).length
                } connected`}
                value={overview.sessions.length}
              />
            </section>

            <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Agent realtime status
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {agentsQuery.isPending ? (
                      <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                        <LoaderCircleIcon className="size-4 animate-spin" />
                        Loading agents
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <AgentsTable
                          agents={agents}
                          canReassign={user?.role === 'super_admin'}
                          nowMs={nowMs}
                          onAssign={(input) => assignMutation.mutate(input)}
                          onlineAgents={onlineAgents}
                          pendingAssign={assignMutation.isPending}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Unassigned queue
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {queueQuery.isPending ? (
                      <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                        <LoaderCircleIcon className="size-4 animate-spin" />
                        Loading queue
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <QueueTable
                          items={queue}
                          onAssign={(input) => assignMutation.mutate(input)}
                          onlineAgents={onlineAgents}
                          pendingAssign={assignMutation.isPending}
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-border px-4 py-3">
                      <span className="text-sm text-muted-foreground">
                        {queueQuery.data?.meta.total ?? 0} queued
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          disabled={queuePage <= 1 || queueQuery.isFetching}
                          onClick={() =>
                            setQueuePage((currentPage) => currentPage - 1)
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Previous
                        </Button>
                        <span className="text-sm text-muted-foreground">
                          Page {queueQuery.data?.meta.page ?? queuePage} of{' '}
                          {queueQuery.data?.meta.totalPages ?? 1}
                        </span>
                        <Button
                          disabled={
                            queueQuery.isFetching ||
                            queuePage >= (queueQuery.data?.meta.totalPages ?? 1)
                          }
                          onClick={() =>
                            setQueuePage((currentPage) => currentPage + 1)
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Live activity</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {activityQuery.isPending ? (
                    <div className="flex min-h-96 items-center justify-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircleIcon className="size-4 animate-spin" />
                      Loading activity
                    </div>
                  ) : (
                    <ActivityFeed activity={activity} />
                  )}
                </CardContent>
              </Card>
            </section>
          </>
        ) : null}
      </div>

      <AlertDialog onOpenChange={setResetDialogOpen} open={resetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all unread counts?</AlertDialogTitle>
            <AlertDialogDescription>
              This resets unread counts across all contacts. The action cannot
              be undone from the client.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetUnreadMutation.isPending}
              onClick={() => {
                resetUnreadMutation.mutate(undefined, {
                  onSuccess: () => setResetDialogOpen(false),
                })
              }}
              variant="destructive"
            >
              {resetUnreadMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Reset unread
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
