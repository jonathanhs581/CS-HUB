import { useEffect, useState } from 'react'
import { LoaderCircleIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useInviteUserMutation, useUpdateUserMutation } from '../mutations'
import type { UpsertUserInput, User, UserRole } from '../types'
import { formatUserRole, userRoleOptions } from '../utils'

type UserFormDialogProps = {
  onOpenChange: (open: boolean) => void
  open: boolean
  user?: User | null
}

export function UserFormDialog({
  onOpenChange,
  open,
  user,
}: UserFormDialogProps) {
  const [form, setForm] = useState<UpsertUserInput>({
    email: '',
    name: '',
    role: 'agent',
  })
  const inviteUserMutation = useInviteUserMutation()
  const updateUserMutation = useUpdateUserMutation()
  const isEditing = Boolean(user)
  const isPending = inviteUserMutation.isPending || updateUserMutation.isPending
  const canSubmit = form.name.trim() && form.email.trim() && form.role && !isPending

  useEffect(() => {
    if (!open) return

    setForm({
      email: user?.email ?? '',
      name: user?.name ?? '',
      role: user?.role ?? 'agent',
    })
  }, [open, user?.email, user?.name, user?.role])

  function submitForm() {
    if (!canSubmit) return

    const input = {
      email: form.email.trim(),
      name: form.name.trim(),
      role: form.role,
    }

    if (user) {
      updateUserMutation.mutate(
        { id: user.id, input },
        { onSuccess: () => onOpenChange(false) },
      )
      return
    }

    inviteUserMutation.mutate(input, { onSuccess: () => onOpenChange(false) })
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit user' : 'Invite user'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Update local account details and role.'
              : 'Send a Clerk invitation and assign an app role.'}
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            submitForm()
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="user-name">Name</Label>
            <Input
              id="user-name"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              value={form.name}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="user-email">Email</Label>
            <Input
              id="user-email"
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
              type="email"
              value={form.email}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="user-role">Role</Label>
            <select
              className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              id="user-role"
              onChange={(event) =>
                setForm({ ...form, role: event.target.value as UserRole })
              }
              value={form.role}
            >
              {userRoleOptions.map((role) => (
                <option key={role} value={role}>
                  {formatUserRole(role)}
                </option>
              ))}
            </select>
          </div>
        </form>

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button disabled={!canSubmit} onClick={submitForm} type="button">
            {isPending ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
            {isEditing ? 'Save' : 'Invite'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
