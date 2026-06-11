import { useEffect } from 'react'
import { useForm } from '@tanstack/react-form'
import { LoaderCircleIcon } from 'lucide-react'
import { z } from 'zod'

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
import { formatUserRole, inviteUserRoleOptions, userRoleOptions } from '../utils'

type UserFormDialogProps = {
  onOpenChange: (open: boolean) => void
  open: boolean
  user?: User | null
}

const userFormSchema = z.object({
  email: z.email('Enter a valid email address'),
  name: z.string().trim().min(1, 'Name is required'),
  role: z.enum(['agent', 'supervisor', 'super_admin']),
})

function getUserFormValues(user?: User | null): UpsertUserInput {
  return {
    email: user?.email ?? '',
    name: user?.name ?? '',
    role: user?.role ?? 'agent',
  }
}

function canSubmitUserForm(value: UpsertUserInput, isPending: boolean) {
  return userFormSchema.safeParse(value).success && !isPending
}

export function UserFormDialog({
  onOpenChange,
  open,
  user,
}: UserFormDialogProps) {
  const inviteUserMutation = useInviteUserMutation()
  const updateUserMutation = useUpdateUserMutation()
  const isEditing = Boolean(user)
  const isPending = inviteUserMutation.isPending || updateUserMutation.isPending
  const userEmail = user?.email
  const userId = user?.id
  const userName = user?.name
  const userRole = user?.role
  const roleOptions = isEditing ? userRoleOptions : inviteUserRoleOptions
  const form = useForm({
    defaultValues: getUserFormValues(user),
    validators: {
      onChange: userFormSchema,
      onSubmit: userFormSchema,
    },
    onSubmit: ({ value }) => {
      const parsedResult = userFormSchema.safeParse(value)
      if (!parsedResult.success || isPending) return

      const input = parsedResult.data

      if (userId) {
        updateUserMutation.mutate(
          { id: userId, input },
          { onSuccess: () => onOpenChange(false) },
        )
        return
      }

      inviteUserMutation.mutate(input, { onSuccess: () => onOpenChange(false) })
    },
  })

  useEffect(() => {
    if (!open) return

    form.reset({
      email: userEmail ?? '',
      name: userName ?? '',
      role: userRole ?? 'agent',
    })
  }, [open, userEmail, userName, userRole])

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
          onSubmit={async (event) => {
            event.preventDefault()
            event.stopPropagation()
            await form.handleSubmit()
          }}
        >
          <form.Field
            name="name"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="user-name">Name</Label>
                <Input
                  id="user-name"
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  value={field.state.value}
                />
              </div>
            )}
          />

          <form.Field
            name="email"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="user-email">Email</Label>
                <Input
                  id="user-email"
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  type="email"
                  value={field.state.value}
                />
              </div>
            )}
          />

          <form.Field
            name="role"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="user-role">Role</Label>
                <select
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  id="user-role"
                  onBlur={field.handleBlur}
                  onChange={(event) =>
                    field.handleChange(event.target.value as UserRole)
                  }
                  value={field.state.value}
                >
                  {roleOptions.map((role) => (
                    <option key={role} value={role}>
                      {formatUserRole(role)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          />

          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <form.Subscribe
              selector={(state) => canSubmitUserForm(state.values, isPending)}
              children={(canSubmit) => (
                <Button disabled={!canSubmit} type="submit">
                  {isPending ? (
                    <LoaderCircleIcon className="size-4 animate-spin" />
                  ) : null}
                  {isEditing ? 'Save' : 'Invite'}
                </Button>
              )}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
