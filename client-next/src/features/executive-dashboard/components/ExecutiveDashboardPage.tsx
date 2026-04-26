import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DownloadIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  TimerIcon,
  UserCheckIcon,
  UsersIcon,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import { runInBackground } from '@/lib/async'
import { downloadTextFile } from '@/lib/download'
import { cn } from '@/lib/utils'

import { useExecutiveDashboardRealtime } from '../hooks/useExecutiveDashboardRealtime'
import { useExecutiveDashboardSummaryQuery } from '../queries'
import type {
  ExecutiveChannel,
  LeaderboardSortKey,
  SortDirection,
} from '../types'
import {
  createLeaderboardCsv,
  getResolutionData,
  getStatusTone,
  getTodayInputValue,
  getTrendLabel,
  getTrendTone,
  sortLeaderboard,
} from '../utils'

type MetricCardProps = {
  description: string
  title: string
  tone?: 'default' | 'destructive'
  value: string | number
}

type SortButtonProps = {
  active: boolean
  direction: SortDirection
  label: string
  onClick: () => void
}

const resolutionColors = ['var(--color-primary)', '#10b981', '#6366f1']

function MetricCard({
  description,
  title,
  tone = 'default',
  value,
}: MetricCardProps) {
  return (
    <Card className={cn(tone === 'destructive' && 'border-destructive/40')}>
      <CardContent className="grid gap-2 p-4">
        <p className="text-xs font-medium uppercase text-muted-foreground">
          {title}
        </p>
        <div className="text-3xl font-semibold tabular-nums">{value}</div>
        <p
          className={cn(
            tone === 'destructive'
              ? 'text-xs text-destructive'
              : 'text-xs text-muted-foreground',
          )}
        >
          {description}
        </p>
      </CardContent>
    </Card>
  )
}

function SortButton({ active, direction, label, onClick }: SortButtonProps) {
  return (
    <button
      className="inline-flex items-center gap-1 text-xs font-medium uppercase text-muted-foreground hover:text-foreground"
      onClick={onClick}
      type="button"
    >
      {label}
      {active ? (
        direction === 'asc' ? (
          <ArrowUpIcon className="size-3" />
        ) : (
          <ArrowDownIcon className="size-3" />
        )
      ) : null}
    </button>
  )
}

export function ExecutiveDashboardPage() {
  const [date, setDate] = useState(getTodayInputValue())
  const [channel, setChannel] = useState<ExecutiveChannel>('all')
  const [sortKey, setSortKey] = useState<LeaderboardSortKey>('ticketsHandled')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const summaryQuery = useExecutiveDashboardSummaryQuery({ channel, date })
  const summary = summaryQuery.data

  useExecutiveDashboardRealtime({ channel, date })

  const sortedLeaderboard = useMemo(
    () =>
      sortLeaderboard({
        direction: sortDirection,
        rows: summary?.agentLeaderboard ?? [],
        sortKey,
      }),
    [sortDirection, sortKey, summary?.agentLeaderboard],
  )

  const resolutionData = useMemo(
    () =>
      summary
        ? getResolutionData(summary.ticketResolution)
        : [],
    [summary],
  )

  const handleSort = (nextSortKey: LeaderboardSortKey) => {
    if (sortKey === nextSortKey) {
      setSortDirection((currentDirection) =>
        currentDirection === 'asc' ? 'desc' : 'asc',
      )
      return
    }

    setSortKey(nextSortKey)
    setSortDirection('desc')
  }

  function refreshSummary() {
    runInBackground(summaryQuery.refetch())
  }

  function downloadLeaderboardCsv() {
    if (!summary) return

    const csv = createLeaderboardCsv(summary)
    const filename = `dashboard-export-${format(new Date(), 'yyyy-MM-dd')}.csv`

    downloadTextFile({
      content: csv,
      filename,
      type: 'text/csv;charset=utf-8',
    })
    toast.success('Dashboard CSV exported')
  }

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Executive dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Queue health, SLA pressure, traffic, and agent performance
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="w-auto"
              onChange={(event) => setDate(event.target.value)}
              type="date"
              value={date}
            />
            <Select
              onValueChange={(value) =>
                setChannel((value ?? 'all') as ExecutiveChannel)
              }
              value={channel}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All channels</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
              </SelectContent>
            </Select>
            <Button
              disabled={summaryQuery.isFetching}
              onClick={refreshSummary}
              type="button"
              variant="outline"
            >
              {summaryQuery.isFetching ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-4" />
              )}
              Refresh
            </Button>
            <Button
              disabled={!summary}
              onClick={downloadLeaderboardCsv}
              type="button"
              variant="secondary"
            >
              <DownloadIcon className="size-4" />
              Export CSV
            </Button>
          </div>
        </header>

        {summaryQuery.isPending ? (
          <Card>
            <CardContent className="flex min-h-96 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading dashboard
            </CardContent>
          </Card>
        ) : summaryQuery.isError ? (
          <Card>
            <CardContent className="grid min-h-96 place-items-center p-6 text-center">
              <div className="grid gap-3">
                <p className="text-sm font-medium">Dashboard unavailable</p>
                <Button
                  onClick={refreshSummary}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Retry
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : summary ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                description="tickets awaiting assignment"
                title="Live queue"
                tone={summary.liveQueue > 10 ? 'destructive' : 'default'}
                value={summary.liveQueue}
              />
              <MetricCard
                description={`${summary.slaNear} near limit · ${summary.slaRedMins}m breach threshold`}
                title="SLA watch"
                tone={summary.slaBreached > 0 ? 'destructive' : 'default'}
                value={summary.slaBreached}
              />
              <MetricCard
                description={getTrendLabel(summary.avgFRT.trendPercent)}
                title="Avg first response"
                value={summary.avgFRT.formatted}
              />
              <Card>
                <CardContent className="grid gap-3 p-4">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Active agents
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="text-3xl font-semibold tabular-nums">
                      {summary.activeAgents.online}
                      <span className="text-lg font-normal text-muted-foreground">
                        /{summary.activeAgents.total}
                      </span>
                    </div>
                    <div className="flex -space-x-2">
                      {summary.activeAgents.agents
                        .filter((agent) => agent.status === 'online')
                        .slice(0, 5)
                        .map((agent) => (
                          <Avatar
                            className="size-8 border-2 border-background"
                            key={agent.id}
                          >
                            <AvatarFallback>{agent.avatarInitial}</AvatarFallback>
                          </Avatar>
                        ))}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">agents online</p>
                </CardContent>
              </Card>
            </section>

            <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Traffic by hour</CardTitle>
                  <CardDescription>Incoming messages</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer height="100%" width="100%">
                    <BarChart data={summary.hourlyTraffic}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        axisLine={false}
                        dataKey="hour"
                        fontSize={12}
                        stroke="var(--color-muted-foreground)"
                        tickFormatter={(hour) =>
                          `${String(hour).padStart(2, '0')}:00`
                        }
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        axisLine={false}
                        fontSize={12}
                        stroke="var(--color-muted-foreground)"
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-popover)',
                          borderColor: 'var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          color: 'var(--color-popover-foreground)',
                        }}
                        itemStyle={{ color: 'var(--color-popover-foreground)' }}
                        labelFormatter={(hour) =>
                          `${String(hour).padStart(2, '0')}:00`
                        }
                      />
                      <Bar
                        dataKey="count"
                        fill="var(--color-primary)"
                        name="Messages"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Ticket resolution</CardTitle>
                  <CardDescription>Open, closed, and pending</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {resolutionData.length === 0 ? (
                    <div className="grid h-full place-items-center text-sm text-muted-foreground">
                      No data
                    </div>
                  ) : (
                    <ResponsiveContainer height="100%" width="100%">
                      <PieChart>
                        <Pie
                          data={resolutionData}
                          dataKey="value"
                          innerRadius={58}
                          nameKey="name"
                          outerRadius={86}
                          paddingAngle={3}
                        >
                          {resolutionData.map((entry, index) => (
                            <Cell
                              fill={
                                resolutionColors[index % resolutionColors.length]
                              }
                              key={entry.name}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--color-popover)',
                            borderColor: 'var(--color-border)',
                            borderRadius: 'var(--radius-md)',
                            color: 'var(--color-popover-foreground)',
                          }}
                          itemStyle={{ color: 'var(--color-popover-foreground)' }}
                        />
                        <Legend wrapperStyle={{ color: 'var(--color-foreground)' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </section>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UsersIcon className="size-4" />
                  Agent leaderboard
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          <SortButton
                            active={sortKey === 'name'}
                            direction={sortDirection}
                            label="Agent"
                            onClick={() => handleSort('name')}
                          />
                        </TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>
                          <SortButton
                            active={sortKey === 'ticketsHandled'}
                            direction={sortDirection}
                            label="Tickets"
                            onClick={() => handleSort('ticketsHandled')}
                          />
                        </TableHead>
                        <TableHead>
                          <SortButton
                            active={sortKey === 'avgFRT'}
                            direction={sortDirection}
                            label="Avg FRT"
                            onClick={() => handleSort('avgFRT')}
                          />
                        </TableHead>
                        <TableHead>
                          <SortButton
                            active={sortKey === 'totalClosed'}
                            direction={sortDirection}
                            label="Closed"
                            onClick={() => handleSort('totalClosed')}
                          />
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedLeaderboard.length === 0 ? (
                        <TableRow>
                          <TableCell
                            className="h-40 text-center text-muted-foreground"
                            colSpan={5}
                          >
                            No agents found
                          </TableCell>
                        </TableRow>
                      ) : (
                        sortedLeaderboard.map((agent) => (
                          <TableRow key={agent.id}>
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <Avatar className="size-8">
                                  <AvatarFallback>
                                    {(agent.name || 'U')[0].toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="font-medium">{agent.name}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                                <span
                                  className={cn(
                                    'size-2 rounded-full',
                                    getStatusTone(agent.status),
                                  )}
                                />
                                {agent.status}
                              </span>
                            </TableCell>
                            <TableCell className="font-semibold tabular-nums">
                              {agent.ticketsHandled}
                            </TableCell>
                            <TableCell className="text-muted-foreground tabular-nums">
                              {agent.avgFRT.formatted}
                            </TableCell>
                            <TableCell className="font-semibold tabular-nums">
                              {agent.totalClosed}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <section className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <TimerIcon
                    className={cn(
                      'size-5',
                      getTrendTone(summary.avgFRT.trendPercent),
                    )}
                  />
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">SLA thresholds</p>
                    <p className="text-sm text-muted-foreground">
                      Warning at {summary.slaYellowMins} minutes, breached at{' '}
                      {summary.slaRedMins} minutes.
                    </p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <UserCheckIcon className="size-5 text-primary" />
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">Channel filter</p>
                    <p className="text-sm text-muted-foreground">
                      Current view: {channel === 'all' ? 'all channels' : channel}.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </section>
          </>
        ) : null}
      </div>
    </main>
  )
}
