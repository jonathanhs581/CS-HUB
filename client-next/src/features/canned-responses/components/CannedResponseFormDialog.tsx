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

export function CannedResponseFormDialog({
  onOpenChange,
  open,
  response,
}: CannedResponseFormDialogProps) {
  const [form, setForm] = useState<CannedResponseInput>(emptyCannedResponseInput)
  const createMutation = useCreateCannedResponseMutation()
  const updateMutation = useUpdateCannedResponseMutation()
  const sessionsQuery = useSessionsQuery()
  const isEditing = Boolean(response)
  const isPending = createMutation.isPending || updateMutation.isPending
  const canSubmit =
    form.title.trim() && form.shortcut.trim() && form.content.trim() && !isPending
  const responseCategory = response?.category
  const responseContent = response?.content
  const responseSessionId = response?.sessionId
  const responseShortcut = response?.shortcut
  const responseTitle = response?.title

  useEffect(() => {
    if (!open) return

    if (!isEditing) {
      setForm(emptyCannedResponseInput)
      return
    }

    setForm({
      category: responseCategory ?? 'umum',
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

  function submitForm() {
    if (!canSubmit) return

    const input = {
      ...form,
      content: form.content.trim(),
      shortcut: form.shortcut.trim(),
      title: form.title.trim(),
    }

    if (response) {
      updateMutation.mutate(
        { id: response.id, input },
        { onSuccess: () => onOpenChange(false) },
      )
      return
    }

    createMutation.mutate(input, { onSuccess: () => onOpenChange(false) })
  }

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
          onSubmit={(event) => {
            event.preventDefault()
            submitForm()
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="canned-title">Title</Label>
            <Input
              id="canned-title"
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              value={form.title}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="canned-shortcut">Shortcut</Label>
            <Input
              id="canned-shortcut"
              onChange={(event) =>
                setForm({ ...form, shortcut: event.target.value })
              }
              value={form.shortcut}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="canned-content">Content</Label>
            <Textarea
              id="canned-content"
              onChange={(event) =>
                setForm({ ...form, content: event.target.value })
              }
              rows={5}
              value={form.content}
            />
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="canned-category">Category</Label>
              <select
                className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                id="canned-category"
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value })
                }
                value={form.category}
              >
                {cannedCategoryOptions.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="canned-session">Session</Label>
              <select
                className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                id="canned-session"
                onChange={(event) =>
                  setForm({
                    ...form,
                    session_id: event.target.value || null,
                  })
                }
                value={form.session_id ?? ''}
              >
                <option value="">All sessions</option>
                {(sessionsQuery.data ?? []).map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name}
                  </option>
                ))}
              </select>
            </div>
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
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
