import { useEffect } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { CheckCircle2Icon, LoaderCircleIcon, SmartphoneIcon } from 'lucide-react'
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

import { useCreateSessionMutation } from '../mutations'
import { useDashboardStore } from '../stores/dashboard.store'

const sessionQrFormSchema = z.object({
  name: z.string().trim().min(1, 'Session name is required'),
})

export function SessionQrDialog() {
  const createSessionMutation = useCreateSessionMutation()
  const closeQrDialog = useDashboardStore((state) => state.closeQrDialog)
  const openQrDialog = useDashboardStore((state) => state.openQrDialog)
  const qrCode = useDashboardStore((state) => state.qrCode)
  const qrDialogOpen = useDashboardStore((state) => state.qrDialogOpen)
  const qrSessionId = useDashboardStore((state) => state.qrSessionId)
  const qrStatus = useDashboardStore((state) => state.qrStatus)
  const isExistingSessionFlow = Boolean(qrSessionId)
  const form = useForm({
    defaultValues: { name: '' },
    validators: {
      onChange: sessionQrFormSchema,
      onSubmit: sessionQrFormSchema,
    },
    onSubmit: ({ value }) => {
      const parsedResult = sessionQrFormSchema.safeParse(value)
      if (!parsedResult.success) return

      createSessionMutation.mutate(
        { name: parsedResult.data.name },
        {
          onSuccess: (session) => {
            openQrDialog(session.id)
            form.reset({ name: '' })
          },
        },
      )
    },
  })
  const formValues = useStore(form.store, (state) => state.values)
  const canCreate =
    sessionQrFormSchema.safeParse(formValues).success &&
    !createSessionMutation.isPending

  useEffect(() => {
    if (qrDialogOpen) return

    form.reset({ name: '' })
  }, [qrDialogOpen])

  async function createSession() {
    await form.handleSubmit()
  }

  return (
    <Dialog onOpenChange={(value) => !value && closeQrDialog()} open={qrDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {qrStatus === 'connected'
              ? 'Session connected'
              : isExistingSessionFlow
                ? 'Scan QR code'
                : 'Add WhatsApp session'}
          </DialogTitle>
          <DialogDescription>
            {qrStatus === 'connected'
              ? 'The WhatsApp session is active.'
              : 'Link a WhatsApp device to this session.'}
          </DialogDescription>
        </DialogHeader>

        {qrStatus === 'connected' ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <CheckCircle2Icon className="size-6" />
            </div>
            <p className="text-sm text-muted-foreground">Connection confirmed.</p>
          </div>
        ) : qrCode ? (
          <div className="grid place-items-center gap-4 py-4 text-center">
            <div className="rounded-lg border border-border bg-white p-3">
              <img alt="WhatsApp QR code" className="size-56" src={qrCode} />
            </div>
            <p className="text-sm text-muted-foreground">
              Waiting for WhatsApp to confirm the device link.
            </p>
          </div>
        ) : isExistingSessionFlow ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <LoaderCircleIcon className="size-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Generating QR code.</p>
          </div>
        ) : (
          <form
            className="grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault()
              event.stopPropagation()
              await createSession()
            }}
          >
            <form.Field
              name="name"
              children={(field) => (
                <Input
                  autoFocus
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder="Session name"
                  value={field.state.value}
                />
              )}
            />
          </form>
        )}

        <DialogFooter>
          <Button onClick={closeQrDialog} type="button" variant="outline">
            Close
          </Button>
          {!isExistingSessionFlow && qrStatus !== 'connected' ? (
            <Button disabled={!canCreate} onClick={createSession} type="button">
              {createSessionMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <SmartphoneIcon className="size-4" />
              )}
              Create
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
