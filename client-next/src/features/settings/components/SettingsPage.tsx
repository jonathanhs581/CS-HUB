import { useEffect, useMemo } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { useForm, useStore } from '@tanstack/react-form'
import { z } from 'zod'
import {
  LoaderCircleIcon,
  RefreshCwIcon,
  SaveIcon,
  SettingsIcon,
  TimerIcon,
  UsersIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { AppUserStatus } from '@/features/auth/types'
import { runInBackground } from '@/lib/async'
import { cn } from '@/lib/utils'

import { useUpdateSystemSettingsMutation } from '../mutations'
import { useAgentWorkloadQuery, useSystemSettingsQuery } from '../queries'
import type { AgentWorkload } from '../types'
import { getWorkloadPercent, getWorkloadTone } from '../utils'

type SettingsFormState = {
  maxTicketsPerAgent: string
  slaRedMins: string
  slaYellowMins: string
}

type StatusMeta = {
  label: string
  tone: string
}

type AgentWorkloadRowProps = {
  agent: AgentWorkload
}

const maxTicketsFormSchema = z.object({
  maxTicketsPerAgent: z.string().refine((value) => {
    const parsedValue = Number.parseInt(value, 10)

    return parsedValue >= 1 && parsedValue <= 100
  }, 'Enter a value from 1 to 100.'),
})

const slaFormSchema = z
  .object({
    slaRedMins: z.string().refine((value) => {
      const parsedValue = Number.parseInt(value, 10)

      return parsedValue >= 1 && parsedValue <= 1440
    }, 'Breached threshold must be 1-1440 minutes.'),
    slaYellowMins: z.string().refine((value) => {
      const parsedValue = Number.parseInt(value, 10)

      return parsedValue >= 1 && parsedValue <= 1440
    }, 'Warning threshold must be 1-1440 minutes.'),
  })
  .refine(
    (value) =>
      Number.parseInt(value.slaYellowMins, 10) <
      Number.parseInt(value.slaRedMins, 10),
    'Warning must be lower than breached.',
  )

const settingsFormSchema = maxTicketsFormSchema.and(slaFormSchema)

function getSettingsFormValues({
  maxTicketsPerAgent,
  slaRedMins,
  slaYellowMins,
}: {
  maxTicketsPerAgent?: number
  slaRedMins?: number
  slaYellowMins?: number
}): SettingsFormState {
  return {
    maxTicketsPerAgent: String(maxTicketsPerAgent ?? 20),
    slaRedMins: String(slaRedMins ?? 60),
    slaYellowMins: String(slaYellowMins ?? 15),
  }
}

const statusMeta: Record<AppUserStatus, StatusMeta> = {
  away: { label: 'Away', tone: 'bg-amber-500' },
  dinner: { label: 'Dinner', tone: 'bg-violet-500' },
  lunch: { label: 'Lunch', tone: 'bg-orange-500' },
  offline: { label: 'Offline', tone: 'bg-muted-foreground' },
  online: { label: 'Online', tone: 'bg-primary' },
}

function AgentWorkloadRow({ agent }: AgentWorkloadRowProps) {
  const workloadPercent = getWorkloadPercent(agent.ticketCount, agent.maxTickets)
  const workloadTone = getWorkloadTone(agent.ticketCount, agent.maxTickets)
  const status = statusMeta[agent.status] ?? statusMeta.offline

  return (
    <TableRow>
      <TableCell className="font-medium">{agent.name}</TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <span className={cn('size-2 rounded-full', status.tone)} />
          {status.label}
        </span>
      </TableCell>
      <TableCell className="font-semibold tabular-nums">
        {agent.ticketCount}
      </TableCell>
      <TableCell className="text-muted-foreground tabular-nums">
        {agent.maxTickets}
      </TableCell>
      <TableCell className="min-w-48">
        <div className="grid gap-1.5">
          <Progress value={workloadPercent}>
            <ProgressTrack>
              <ProgressIndicator className={cn(workloadTone)} />
            </ProgressTrack>
          </Progress>
          <span className="text-xs text-muted-foreground tabular-nums">
            {workloadPercent}% capacity
          </span>
        </div>
      </TableCell>
    </TableRow>
  )
}

export function SettingsPage() {
  const settingsQuery = useSystemSettingsQuery()
  const workloadQuery = useAgentWorkloadQuery()
  const updateSettingsMutation = useUpdateSystemSettingsMutation()
  const settings = settingsQuery.data
  const workload = workloadQuery.data
  const settingsForm = useForm({
    defaultValues: getSettingsFormValues({
      maxTicketsPerAgent: settings?.maxTicketsPerAgent,
      slaRedMins: settings?.slaRedMins,
      slaYellowMins: settings?.slaYellowMins,
    }),
    validators: {
      onChange: settingsFormSchema,
    },
  })
  const formState = useStore(settingsForm.store, (state) => state.values)

  const maxTicketsPerAgent = settings?.maxTicketsPerAgent
  const slaYellowMins = settings?.slaYellowMins
  const slaRedMins = settings?.slaRedMins

  useEffect(() => {
    settingsForm.reset({
      maxTicketsPerAgent: String(maxTicketsPerAgent ?? 20),
      slaRedMins: String(slaRedMins ?? 60),
      slaYellowMins: String(slaYellowMins ?? 15),
    })
  }, [maxTicketsPerAgent, slaRedMins, slaYellowMins])

  const lastUpdatedLabel = useMemo(() => {
    if (!workloadQuery.dataUpdatedAt) return 'not loaded yet'

    return `${formatDistanceToNow(workloadQuery.dataUpdatedAt, {
      addSuffix: true,
    })}`
  }, [workloadQuery.dataUpdatedAt])

  const agents = workload?.agents ?? []
  const autoAssignEnabled = settings?.autoAssignEnabled ?? true

  const parsedMaxTickets = Number.parseInt(formState.maxTicketsPerAgent, 10)
  const parsedSlaYellow = Number.parseInt(formState.slaYellowMins, 10)
  const parsedSlaRed = Number.parseInt(formState.slaRedMins, 10)
  const maxTicketsValid = maxTicketsFormSchema.safeParse(formState).success
  const slaValid = slaFormSchema.safeParse(formState).success

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Settings</h1>
            <p className="text-sm text-muted-foreground">
              Auto-assign rules, SLA thresholds, and current agent workload
            </p>
          </div>
          <Badge variant="outline">Super admin</Badge>
        </header>

        {settingsQuery.isError ? (
          <Card>
            <CardContent className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm font-medium">Settings unavailable</p>
              <Button
                onClick={() => {
                  runInBackground(settingsQuery.refetch())
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : settingsQuery.isPending ? (
          <Card>
            <CardContent className="flex min-h-48 items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading settings
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
            <section className="grid gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <SettingsIcon className="size-4" />
                    Auto-assign
                  </CardTitle>
                  <CardDescription>
                    Incoming chats are assigned to available agents until they
                    reach the configured ticket limit.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-muted/30 p-4">
                    <div className="grid gap-1">
                      <Label htmlFor="auto-assign">Auto-assign active</Label>
                      <p className="text-sm text-muted-foreground">
                        Route new chats to online agents automatically.
                      </p>
                    </div>
                    <Switch
                      checked={autoAssignEnabled}
                      disabled={updateSettingsMutation.isPending}
                      id="auto-assign"
                      onCheckedChange={(checked) => {
                        updateSettingsMutation.mutate({
                          autoAssignEnabled: checked,
                        })
                      }}
                    />
                  </div>

                  <div className="grid gap-3 sm:max-w-sm">
                    <Label htmlFor="max-tickets">Maximum tickets per agent</Label>
                    <div className="flex gap-2">
                      <settingsForm.Field
                        name="maxTicketsPerAgent"
                        children={(field) => (
                          <Input
                            id="max-tickets"
                            max={100}
                            min={1}
                            onBlur={field.handleBlur}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            type="number"
                            value={field.state.value}
                          />
                        )}
                      />
                      <Button
                        disabled={
                          updateSettingsMutation.isPending || !maxTicketsValid
                        }
                        onClick={() => {
                          updateSettingsMutation.mutate({
                            maxTicketsPerAgent: parsedMaxTickets,
                          })
                        }}
                        type="button"
                      >
                        {updateSettingsMutation.isPending ? (
                          <LoaderCircleIcon className="size-4 animate-spin" />
                        ) : (
                          <SaveIcon className="size-4" />
                        )}
                        Save
                      </Button>
                    </div>
                    {!maxTicketsValid ? (
                      <p className="text-sm text-destructive">
                        Enter a value from 1 to 100.
                      </p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <TimerIcon className="size-4" />
                    SLA timer
                  </CardTitle>
                  <CardDescription>
                    These thresholds control when the chat timer moves from on
                    time to warning and breached.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="sla-yellow">Warning threshold</Label>
                      <div className="flex items-center gap-2">
                        <settingsForm.Field
                          name="slaYellowMins"
                          children={(field) => (
                            <Input
                              id="sla-yellow"
                              max={1440}
                              min={1}
                              onBlur={field.handleBlur}
                              onChange={(event) =>
                                field.handleChange(event.target.value)
                              }
                              type="number"
                              value={field.state.value}
                            />
                          )}
                        />
                        <span className="text-sm text-muted-foreground">
                          minutes
                        </span>
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="sla-red">Breached threshold</Label>
                      <div className="flex items-center gap-2">
                        <settingsForm.Field
                          name="slaRedMins"
                          children={(field) => (
                            <Input
                              id="sla-red"
                              max={1440}
                              min={1}
                              onBlur={field.handleBlur}
                              onChange={(event) =>
                                field.handleChange(event.target.value)
                              }
                              type="number"
                              value={field.state.value}
                            />
                          )}
                        />
                        <span className="text-sm text-muted-foreground">
                          minutes
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border border-border bg-muted/30 p-4">
                    <div className="flex flex-wrap gap-4 text-sm">
                      <span className="inline-flex items-center gap-2 text-primary">
                        <span className="size-2 rounded-full bg-primary" />
                        0-{formState.slaYellowMins} min
                      </span>
                      <span className="inline-flex items-center gap-2 text-amber-600">
                        <span className="size-2 rounded-full bg-amber-500" />
                        {formState.slaYellowMins}-{formState.slaRedMins} min
                      </span>
                      <span className="inline-flex items-center gap-2 text-destructive">
                        <span className="size-2 rounded-full bg-destructive" />
                        {formState.slaRedMins}+ min
                      </span>
                    </div>
                  </div>

                  {!slaValid ? (
                    <p className="text-sm text-destructive">
                      SLA values must be 1-1440 minutes, and warning must be
                      lower than breached.
                    </p>
                  ) : null}

                  <div>
                    <Button
                      disabled={updateSettingsMutation.isPending || !slaValid}
                      onClick={() => {
                        updateSettingsMutation.mutate({
                          slaRedMins: parsedSlaRed,
                          slaYellowMins: parsedSlaYellow,
                        })
                      }}
                      type="button"
                    >
                      {updateSettingsMutation.isPending ? (
                        <LoaderCircleIcon className="size-4 animate-spin" />
                      ) : (
                        <SaveIcon className="size-4" />
                      )}
                      Save SLA
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </section>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UsersIcon className="size-4" />
                  Queue
                </CardTitle>
                <CardDescription>
                  {workload?.unassignedCount
                    ? `${workload.unassignedCount} unassigned chat${
                        workload.unassignedCount === 1 ? '' : 's'
                      }`
                    : 'No unassigned chats'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3">
                  <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                    <span>Updated {lastUpdatedLabel}</span>
                    <Button
                      disabled={workloadQuery.isFetching}
                      onClick={() => {
                        runInBackground(workloadQuery.refetch())
                      }}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      {workloadQuery.isFetching ? (
                        <LoaderCircleIcon className="size-4 animate-spin" />
                      ) : (
                        <RefreshCwIcon className="size-4" />
                      )}
                    </Button>
                  </div>

                  {workloadQuery.isPending ? (
                    <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircleIcon className="size-4 animate-spin" />
                      Loading workload
                    </div>
                  ) : workloadQuery.isError ? (
                    <div className="grid min-h-48 place-items-center text-center">
                      <Button
                        onClick={() => {
                          runInBackground(workloadQuery.refetch())
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Retry
                      </Button>
                    </div>
                  ) : agents.length === 0 ? (
                    <div className="grid min-h-48 place-items-center text-sm text-muted-foreground">
                      No agents registered.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Tickets</TableHead>
                            <TableHead>Max</TableHead>
                            <TableHead>Capacity</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {agents.map((agent) => (
                            <AgentWorkloadRow agent={agent} key={agent.id} />
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </main>
  )
}
