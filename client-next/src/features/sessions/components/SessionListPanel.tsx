import {
  LoaderCircleIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshCwIcon,
  WifiIcon,
} from 'lucide-react'
import { useEffect } from 'react'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'

import { useSessionsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import type { Session } from '../types'

function getStatusVariant(status: Session['status']) {
  return status === 'connected' ? 'default' : 'outline'
}

function getStatusLabel(status: Session['status']) {
  if (status === 'connected') return 'Connected'
  if (status === 'scanning') return 'Scanning'
  if (status === 'connecting') return 'Connecting'
  if (status === 'disconnected') return 'Offline'

  return status || 'Unknown'
}

export function SessionListPanel() {
  const selectedSessionId = useDashboardStore((state) => state.selectedSessionId)
  const setSelectedSessionId = useDashboardStore(
    (state) => state.setSelectedSessionId,
  )
  const sessionsQuery = useSessionsQuery()
  const sessions = sessionsQuery.data ?? []
  const firstSessionId = sessions[0]?.id ?? null

  useEffect(() => {
    if (selectedSessionId || !firstSessionId) return
    setSelectedSessionId(firstSessionId)
  }, [firstSessionId, selectedSessionId, setSelectedSessionId])

  return (
    <div className="grid gap-0">
      <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="grid gap-1">
          <p className="text-sm font-medium">WhatsApp channels</p>
          <p className="text-xs text-muted-foreground">
            {sessions.length} configured session{sessions.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button disabled size="icon-sm" variant="outline">
            <QrCodeIcon className="size-4" />
          </Button>
          <Button disabled size="icon-sm">
            <PlusIcon className="size-4" />
          </Button>
        </div>
      </div>

      <Separator />

      {sessionsQuery.isPending ? (
        <SessionListLoading />
      ) : sessionsQuery.isError ? (
        <div className="grid gap-3 px-4 py-6 sm:px-5">
          <div className="flex size-10 items-center justify-center rounded-md border border-destructive/30 bg-destructive/10 text-destructive">
            <WifiIcon className="size-4" />
          </div>
          <div className="grid gap-1">
            <p className="text-sm font-medium">Sessions unavailable</p>
            <p className="text-sm text-muted-foreground">
              The backend did not return the WhatsApp sessions.
            </p>
          </div>
          <Button
            onClick={() => {
              void sessionsQuery.refetch()
            }}
            size="sm"
            variant="outline"
          >
            <RefreshCwIcon className="size-4" />
            Retry
          </Button>
        </div>
      ) : sessions.length === 0 ? (
        <div className="grid gap-2 px-4 py-10 text-sm text-muted-foreground sm:px-5">
          <p className="font-medium text-foreground">No sessions yet</p>
          <p>Create a WhatsApp channel from the session actions.</p>
        </div>
      ) : (
        sessions.map((session) => {
          const isSelected = session.id === selectedSessionId

          return (
            <button
              key={session.id}
              className="flex min-h-16 items-center justify-between gap-3 border-b border-border/80 px-4 py-4 text-left transition-colors hover:bg-muted/40 data-[active=true]:bg-muted/60 sm:px-5"
              data-active={isSelected}
              onClick={() => setSelectedSessionId(session.id)}
              type="button"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{session.name}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {session.id}
                </p>
              </div>

              <Badge variant={getStatusVariant(session.status)}>
                {getStatusLabel(session.status)}
              </Badge>
            </button>
          )
        })
      )}
    </div>
  )
}

function SessionListLoading() {
  return (
    <div className="grid gap-0">
      {[0, 1, 2].map((item) => (
        <div
          className="flex min-h-16 items-center justify-between gap-3 border-b border-border/80 px-4 py-4 sm:px-5"
          key={item}
        >
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
          <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
        </div>
      ))}
    </div>
  )
}
