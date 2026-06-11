import { useEffect, useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  LoaderCircleIcon,
  SmartphoneIcon,
} from 'lucide-react'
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

import {
  useCreateSessionMutation,
  useRequestNewSessionQrMutation,
} from '../mutations'
import { useDashboardStore } from '../stores/dashboard.store'

const sessionQrFormSchema = z.object({
  name: z.string().trim().min(1, 'Session name is required'),
})

export function SessionQrDialog() {
  const createSessionMutation = useCreateSessionMutation()
  const requestNewSessionQrMutation = useRequestNewSessionQrMutation()
  const closeQrDialog = useDashboardStore((state) => state.closeQrDialog)
  const openQrDialog = useDashboardStore((state) => state.openQrDialog)
  const qrCode = useDashboardStore((state) => state.qrCode)
  const qrDialogOpen = useDashboardStore((state) => state.qrDialogOpen)
  const qrError = useDashboardStore((state) => state.qrError)
  const qrExpiresAt = useDashboardStore((state) => state.qrExpiresAt)
  const qrSessionId = useDashboardStore((state) => state.qrSessionId)
  const qrStatus = useDashboardStore((state) => state.qrStatus)
  const setQrCode = useDashboardStore((state) => state.setQrCode)
  const setQrError = useDashboardStore((state) => state.setQrError)
  const setQrExpired = useDashboardStore((state) => state.setQrExpired)
  const isExistingSessionFlow = Boolean(qrSessionId)
  const [countdown, setCountdown] = useState<number | null>(null)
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
        }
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

  useEffect(() => {
    if (!qrDialogOpen || !qrExpiresAt || qrStatus !== 'scanning') {
      setCountdown(null)

      return
    }

    const updateCountdown = () => {
      const remaining = Math.max(
        0,
        Math.ceil((qrExpiresAt - Date.now()) / 1000)
      )
      setCountdown(remaining)

      if (remaining <= 0) {
        setQrExpired()
      }
    }

    updateCountdown()
    const intervalId = window.setInterval(updateCountdown, 1000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [qrDialogOpen, qrExpiresAt, qrStatus, setQrExpired])

  useEffect(() => {
    if (requestNewSessionQrMutation.isError) {
      setQrError(
        requestNewSessionQrMutation.error?.message ||
          'Failed to generate QR code'
      )
    }
  }, [
    requestNewSessionQrMutation.isError,
    requestNewSessionQrMutation.error,
    setQrError,
  ])

  async function createSession() {
    await form.handleSubmit()
  }

  function requestNewQr() {
    if (!qrSessionId) return

    setQrCode(null)
    requestNewSessionQrMutation.mutate(
      { sessionId: qrSessionId },
      {
        onError: () => {
          setQrError('Failed to request a new QR code.')
        },
      }
    )
  }

  return (
    <Dialog
      onOpenChange={(value) => !value && closeQrDialog()}
      open={qrDialogOpen}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {qrStatus === 'error'
              ? 'QR failed'
              : qrStatus === 'expired'
                ? 'QR expired'
                : qrStatus === 'connected'
                  ? 'Session connected'
                  : isExistingSessionFlow
                    ? 'Scan QR code'
                    : 'Add WhatsApp session'}
          </DialogTitle>
          <DialogDescription>
            {qrStatus === 'error'
              ? (qrError ?? 'The QR code could not be generated.')
              : qrStatus === 'expired'
                ? 'Request a new QR code before scanning.'
                : qrStatus === 'connected'
                  ? 'The WhatsApp session is active.'
                : isExistingSessionFlow
                  ? 'Open WhatsApp on the phone, go to Linked Devices, then scan this QR.'
                  : 'Name this channel so the team knows which WhatsApp number it represents.'}
          </DialogDescription>
        </DialogHeader>

        {qrStatus === 'connected' ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <CheckCircle2Icon className="size-6" />
            </div>
            <p className="text-sm text-muted-foreground">
              Connection confirmed.
            </p>
          </div>
        ) : qrStatus === 'error' ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-lg border border-destructive/30 bg-destructive/10 text-destructive">
              <AlertCircleIcon className="size-6" />
            </div>
            <p className="text-sm text-muted-foreground">
              {qrError || 'Failed to generate QR code.'}
            </p>
            <Button
              disabled={requestNewSessionQrMutation.isPending}
              onClick={requestNewQr}
              size="sm"
              type="button"
              variant="outline"
            >
              {requestNewSessionQrMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Try again
            </Button>
          </div>
        ) : qrStatus === 'expired' ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600">
              <AlertCircleIcon className="size-6" />
            </div>
            <p className="text-sm text-muted-foreground">
              QR code expired. Generate a new one to continue.
            </p>
            <Button
              disabled={requestNewSessionQrMutation.isPending}
              onClick={requestNewQr}
              size="sm"
              type="button"
            >
              {requestNewSessionQrMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              New QR code
            </Button>
          </div>
        ) : qrCode && qrStatus === 'scanning' ? (
          <div className="grid place-items-center gap-4 py-4 text-center">
            <div className="rounded-lg border border-border bg-white p-3">
              <img
                alt="Scan this QR code with WhatsApp to link the device"
                className="size-56"
                src={qrCode}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Open WhatsApp on the phone, tap Linked Devices, then scan this code.
              {countdown !== null ? ` ${countdown}s remaining.` : ''}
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
                  aria-label="WhatsApp channel name"
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder="Example: Sales WA or Support WA"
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
          {isExistingSessionFlow &&
          qrStatus !== 'connected' &&
          qrStatus !== 'expired' &&
          qrStatus !== 'error' ? (
            <Button
              disabled={requestNewSessionQrMutation.isPending}
              onClick={requestNewQr}
              type="button"
            >
              {requestNewSessionQrMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <SmartphoneIcon className="size-4" />
              )}
              New QR
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
