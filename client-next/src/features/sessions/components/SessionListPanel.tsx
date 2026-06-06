import {
  LoaderCircleIcon,
  MoreVerticalIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshCwIcon,
  Trash2Icon,
  WifiIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { runInBackground } from '@/lib/async'

import {
  useDeleteSessionMutation,
  useReconnectSessionMutation,
  useRenameSessionMutation,
  useRequestNewSessionQrMutation,
} from '../mutations'
import { useSessionsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import type { Session } from '../types'
import { SessionQrDialog } from './SessionQrDialog'

type RenameDialogState = {
  name: string
  sessionId: string
} | null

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
  const { setActiveTab } = useWorkspace()
  const [renameDialog, setRenameDialog] = useState<RenameDialogState>(null)
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null)
  const { user } = useAppAuth()
  const canManageSessions = user?.role === 'super_admin'
  const deleteSessionMutation = useDeleteSessionMutation()
  const reconnectSessionMutation = useReconnectSessionMutation()
  const renameSessionMutation = useRenameSessionMutation()
  const requestNewSessionQrMutation = useRequestNewSessionQrMutation()
  const openQrDialog = useDashboardStore((state) => state.openQrDialog)
  const selectedSessionId = useDashboardStore(
    (state) => state.selectedSessionId
  )
  const setSelectedSessionId = useDashboardStore(
    (state) => state.setSelectedSessionId
  )
  const sessionsQuery = useSessionsQuery()
  const sessions = sessionsQuery.data ?? []
  const firstSessionId = sessions[0]?.id ?? null

  function handleRenameInputChange(name: string) {
    setRenameDialog((current) => {
      if (!current) return current

      return { ...current, name }
    })
  }

  useEffect(() => {
    if (selectedSessionId || !firstSessionId) return
    setSelectedSessionId(firstSessionId)
  }, [firstSessionId, selectedSessionId, setSelectedSessionId])

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="grid gap-1">
          <p className="text-sm font-medium">WhatsApp channels</p>
          <p className="text-xs text-muted-foreground">
            {sessions.length} configured session
            {sessions.length === 1 ? '' : 's'}
          </p>
        </div>
        {canManageSessions ? (
          <div className="flex items-center gap-2">
            <Button onClick={() => openQrDialog(null)} size="icon-sm">
              <PlusIcon className="size-4" />
            </Button>
          </div>
        ) : null}
      </div>

      <Separator />

      <div className="min-h-0 flex-1 overflow-y-auto">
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
                runInBackground(sessionsQuery.refetch())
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
            <p>
              Add the first channel, then scan QR from WhatsApp Linked Devices.
            </p>
            {canManageSessions ? (
              <Button
                className="mt-3 w-fit"
                onClick={() => openQrDialog(null)}
                size="sm"
                type="button"
              >
                <PlusIcon className="size-4" />
                Add channel
              </Button>
            ) : null}
          </div>
        ) : (
          sessions.map((session) => {
            const isSelected = session.id === selectedSessionId

            return (
              <div
                key={session.id}
                className="flex min-h-16 items-center justify-between gap-3 border-b border-border/80 px-4 py-4 transition-colors hover:bg-muted/40 data-[active=true]:bg-muted/60 sm:px-5"
                data-active={isSelected}
              >
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    setSelectedSessionId(session.id)
                    setActiveTab('contacts')
                  }}
                  type="button"
                >
                  <p className="truncate text-sm font-medium">{session.name}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {session.id}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={getStatusVariant(session.status)}>
                    {getStatusLabel(session.status)}
                  </Badge>
                  {canManageSessions ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button size="icon-xs" variant="ghost" />}
                      >
                        <MoreVerticalIcon className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          disabled={reconnectSessionMutation.isPending}
                          onClick={() =>
                            reconnectSessionMutation.mutate({
                              sessionId: session.id,
                            })
                          }
                        >
                          <RefreshCwIcon className="mr-2 size-4" />
                          Reconnect
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={requestNewSessionQrMutation.isPending}
                          onClick={() => {
                            openQrDialog(session.id)
                            requestNewSessionQrMutation.mutate({
                              sessionId: session.id,
                            })
                          }}
                        >
                          <QrCodeIcon className="mr-2 size-4" />
                          New QR Code
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            setRenameDialog({
                              name: session.name,
                              sessionId: session.id,
                            })
                          }
                        >
                          <PencilIcon className="mr-2 size-4" />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => setDeleteTarget(session)}
                          variant="destructive"
                        >
                          <Trash2Icon className="mr-2 size-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              </div>
            )
          })
        )}
      </div>
      <SessionQrDialog />
      <Dialog
        onOpenChange={(open) => !open && setRenameDialog(null)}
        open={Boolean(renameDialog)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input
            onChange={(event) => handleRenameInputChange(event.target.value)}
            value={renameDialog?.name ?? ''}
          />
          <DialogFooter>
            <Button
              onClick={() => setRenameDialog(null)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={
                !renameDialog?.name.trim() || renameSessionMutation.isPending
              }
              onClick={() => {
                if (!renameDialog) return
                renameSessionMutation.mutate(
                  {
                    name: renameDialog.name.trim(),
                    sessionId: renameDialog.sessionId,
                  },
                  {
                    onSuccess: () => setRenameDialog(null),
                  }
                )
              }}
              type="button"
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.name || 'session'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently logs out the WhatsApp device, deletes all stored
              auth state, and removes the session from the dashboard. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSessionMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteSessionMutation.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (!deleteTarget) return
                deleteSessionMutation.mutate(
                  { sessionId: deleteTarget.id },
                  { onSuccess: () => setDeleteTarget(null) }
                )
              }}
              variant="destructive"
            >
              {deleteSessionMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Delete session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
