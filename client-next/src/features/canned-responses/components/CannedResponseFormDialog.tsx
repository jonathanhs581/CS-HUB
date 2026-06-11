import { useEffect, useState } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { useSessionsQuery } from '@/features/sessions/queries'

import {
  useCreateCannedResponseMutation,
  useUpdateCannedResponseMutation,
} from '../mutations'
import type { CannedResponse, CannedResponseInput } from '../types'
import {
  cannedCategoryOptions,
  emptyCannedResponseInput,
} from '../utils'

type CannedResponseFormDialogProps = {
  onOpenChange: (open: boolean) => void
  open: boolean
  response?: CannedResponse | null
}

const cannedResponseFormSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  content: z.string().trim().min(1, 'Content is required'),
  session_id: z.string().nullable(),
  shortcut: z.string().trim().min(1, 'Shortcut is required'),
  title: z.string().trim().min(1, 'Title is required'),
})

function getCannedResponseFormValues(
  response?: CannedResponse | null,
): CannedResponseInput {
  if (!response) return emptyCannedResponseInput

  return {
    category: response.category ?? 'general',
    content: response.content,
    session_id: response.sessionId,
    shortcut: response.shortcut,
    title: response.title,
  }
}

function canSubmitCannedResponseForm(
  value: CannedResponseInput,
  isPending: boolean,
) {
  return cannedResponseFormSchema.safeParse(value).success && !isPending
}

export function CannedResponseFormDialog({
  onOpenChange,
  open,
  response,
}: CannedResponseFormDialogProps) {
  const createMutation = useCreateCannedResponseMutation()
  const updateMutation = useUpdateCannedResponseMutation()
  const sessionsQuery = useSessionsQuery()
  const isEditing = Boolean(response)
  const isPending = createMutation.isPending || updateMutation.isPending
  const responseCategory = response?.category
  const responseContent = response?.content
  const responseId = response?.id
  const responseSessionId = response?.sessionId
  const responseShortcut = response?.shortcut
  const responseTitle = response?.title
  const [shortcutError, setShortcutError] = useState('')
  const form = useForm({
    defaultValues: getCannedResponseFormValues(response),
    validators: {
      onChange: cannedResponseFormSchema,
      onSubmit: cannedResponseFormSchema,
    },
    onSubmit: ({ value }) => {
      const parsedResult = cannedResponseFormSchema.safeParse(value)
      if (!parsedResult.success || isPending) return

      const input = parsedResult.data

      const onError = (error: any) => {
        const msg = error.response?.data?.error
        if (msg?.toLowerCase().includes('shortcut')) {
          setShortcutError(msg)
        }
      }

      if (responseId) {
        updateMutation.mutate(
          { id: responseId, input },
          { onSuccess: () => onOpenChange(false), onError },
        )
        return
      }

      createMutation.mutate(input, { onSuccess: () => onOpenChange(false), onError })
    },
  })

  useEffect(() => {
    if (!open) setShortcutError('')
  }, [open])

  useEffect(() => {
    if (!open) return

    if (!isEditing) {
      form.reset(emptyCannedResponseInput)
      return
    }

    form.reset({
      category: responseCategory ?? 'general',
      content: responseContent ?? '',
      session_id: responseSessionId ?? '',
      shortcut: responseShortcut ?? '',
      title: responseTitle ?? '',
    })
  }, [
    isEditing,
    open,
    responseCategory,
    responseContent,
    responseSessionId,
    responseShortcut,
    responseTitle,
  ])

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit template' : 'New template'}</DialogTitle>
          <DialogDescription>
            Templates can be global or scoped to one WhatsApp session.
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
            name="title"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="canned-title">Title</Label>
                <Input
                  id="canned-title"
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  value={field.state.value}
                />
              </div>
            )}
          />

          <form.Field
            name="shortcut"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="canned-shortcut">Shortcut</Label>
                <Input
                  className={shortcutError ? 'border-destructive focus-visible:ring-destructive' : ''}
                  id="canned-shortcut"
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    setShortcutError('')
                    field.handleChange(event.target.value)
                  }}
                  value={field.state.value}
                />
                {shortcutError && (
                  <p className="text-xs font-medium text-destructive">
                    {shortcutError}
                  </p>
                )}
              </div>
            )}
          />

          <form.Field
            name="content"
            children={(field) => (
              <div className="grid gap-2">
                <Label htmlFor="canned-content">Content</Label>
                <Textarea
                  id="canned-content"
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  rows={5}
                  value={field.state.value}
                />
              </div>
            )}
          />

          <div className="grid gap-2 sm:grid-cols-2">
            <form.Field
              name="category"
              children={(field) => (
                <div className="grid gap-2">
                  <Label htmlFor="canned-category">Category</Label>
                  <select
                    className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    id="canned-category"
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    value={field.state.value}
                  >
                    {cannedCategoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            />

            <form.Field
              name="session_id"
              children={(field) => (
                <div className="grid gap-2">
                  <Label htmlFor="canned-session">Session</Label>
                  <select
                    className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    id="canned-session"
                    onBlur={field.handleBlur}
                    onChange={(event) =>
                      field.handleChange(event.target.value || null)
                    }
                    value={field.state.value ?? ''}
                  >
                    <option value="">All sessions</option>
                    {(sessionsQuery.data ?? []).map((session) => (
                      <option key={session.id} value={session.id}>
                        {session.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            />
          </div>

          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <form.Subscribe
              selector={(state) =>
                canSubmitCannedResponseForm(state.values, isPending)
              }
              children={(canSubmit) => (
                <Button disabled={!canSubmit} type="submit">
                  {isPending ? (
                    <LoaderCircleIcon className="size-4 animate-spin" />
                  ) : null}
                  Save
                </Button>
              )}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
