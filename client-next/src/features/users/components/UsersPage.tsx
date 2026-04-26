import { useState } from 'react'
import { LoaderCircleIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'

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

import { useDeleteUserMutation } from '../mutations'
import { useUsersQuery } from '../queries'
import type { User } from '../types'
import { formatCreatedAt, formatUserRole } from '../utils'
import { UserFormDialog } from './UserFormDialog'

export function UsersPage() {
  const { user: currentUser } = useAppAuth()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)
  const usersQuery = useUsersQuery()
  const deleteUserMutation = useDeleteUserMutation()
  const users = usersQuery.data ?? []

  return (
    <main className="flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Users</h1>
            <p className="text-sm text-muted-foreground">
              {users.length} account{users.length === 1 ? '' : 's'}
            </p>
          </div>
          <Button
            onClick={() => {
              setEditingUser(null)
              setDialogOpen(true)
            }}
            type="button"
          >
            <PlusIcon className="size-4" />
            Invite
          </Button>
        </header>

        <section className="rounded-lg border border-border bg-card">
          {usersQuery.isPending ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              Loading users
            </div>
          ) : usersQuery.isError ? (
            <div className="grid min-h-64 place-items-center p-6 text-center">
              <div className="grid gap-3">
                <p className="text-sm font-medium">Users unavailable</p>
                <Button
                  onClick={() => {
                    runInBackground(usersQuery.refetch())
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Retry
                </Button>
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="w-24 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => {
                  const isCurrentUser = user.id === currentUser?.id

                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="flex size-8 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium">
                            {user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="grid gap-0.5">
                            <span className="font-medium">{user.name}</span>
                            {isCurrentUser ? (
                              <span className="text-xs text-muted-foreground">
                                Current user
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {user.email}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{formatUserRole(user.role)}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.status === 'online' ? 'default' : 'secondary'}>
                          {user.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatCreatedAt(user.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            onClick={() => {
                              setEditingUser(user)
                              setDialogOpen(true)
                            }}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          >
                            <PencilIcon className="size-4" />
                          </Button>
                          <Button
                            disabled={isCurrentUser}
                            onClick={() => setDeleteTarget(user)}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          >
                            <Trash2Icon className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </section>
      </div>

      <UserFormDialog
        onOpenChange={setDialogOpen}
        open={dialogOpen}
        user={editingUser}
      />

      <AlertDialog
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the app account and attempts to remove the Clerk user.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteUserMutation.isPending}
              onClick={() => {
                if (!deleteTarget) return
                deleteUserMutation.mutate(
                  { id: deleteTarget.id },
                  { onSuccess: () => setDeleteTarget(null) },
                )
              }}
              variant="destructive"
            >
              {deleteUserMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
