import { PaperclipIcon, SendIcon, XIcon, ZapIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import { Textarea } from '@/components/ui/textarea'
import { useCannedResponsesQuery } from '@/features/canned-responses/queries'
import type { CannedResponse } from '@/features/canned-responses/types'
import { useRealtime } from '@/features/realtime/providers/RealtimeProvider'
import type { Contact } from '@/features/sessions/types'
import { getContactKey } from '@/features/sessions/utils'

import { useSendMediaMessageMutation } from '../mutations'
import { useMessageComposerStore } from '../stores/message-composer.store'

type MessageComposerProps = {
  contact: Contact
}

type CannedResponsePickerProps = {
  draftKey: string
  onSelectResponse: (response: CannedResponse) => void
  responses: CannedResponse[]
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
}

const acceptedMediaTypes =
  'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip'

const maxUploadSizeMb = 50
const maxUploadSize = maxUploadSizeMb * 1024 * 1024
const messageComposerFormSchema = z.object({
  text: z.string().trim().min(1, 'Message is required'),
})

function findSlashCommandResponse(draft: string, responses: CannedResponse[]) {
  const normalizedDraft = draft.trim().toLowerCase()
  if (!normalizedDraft.startsWith('/')) return null

  const exactMatch = responses.find(
    (response) => response.shortcut.toLowerCase() === normalizedDraft
  )
  if (exactMatch) return exactMatch

  return (
    responses.find((response) => {
      const shortcut = response.shortcut.toLowerCase()
      const title = response.title.toLowerCase()

      return (
        shortcut.includes(normalizedDraft) ||
        title.includes(normalizedDraft.slice(1))
      )
    }) ?? null
  )
}

export function MessageComposer({ contact }: MessageComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const draftKey = getContactKey(contact)
  const cannedOpen = useMessageComposerStore(
    (state) => state.cannedOpenByKey[draftKey] ?? false
  )
  const draft = useMessageComposerStore((state) => state.drafts[draftKey] ?? '')
  const clearDraft = useMessageComposerStore((state) => state.clearDraft)
  const setCannedOpen = useMessageComposerStore((state) => state.setCannedOpen)
  const setCannedQuery = useMessageComposerStore(
    (state) => state.setCannedQuery
  )
  const setDraft = useMessageComposerStore((state) => state.setDraft)
  const cannedResponsesQuery = useCannedResponsesQuery({
    sessionId: contact.session_id,
  })
  const cannedResponses = cannedResponsesQuery.data ?? []
  const sendMediaMessageMutation = useSendMediaMessageMutation()
  const { isConnected, sendMessage } = useRealtime()
  const isClosed = contact.ticket_status === 'closed'
  const isComposerDisabled = isClosed || !isConnected
  const isUploading = sendMediaMessageMutation.isPending
  const form = useForm({
    defaultValues: { text: draft },
    validators: {
      onChange: messageComposerFormSchema,
      onSubmit: messageComposerFormSchema,
    },
    onSubmit: ({ value }) => {
      const parsedResult = messageComposerFormSchema.safeParse(value)
      if (!parsedResult.success || isComposerDisabled) return

      if (!isConnected) {
        toast.error('You are offline. Message not sent.')
        return
      }

      const sent = sendMessage({
        jid: contact.jid,
        sessionId: contact.session_id,
        text: parsedResult.data.text,
      })
      if (!sent) return

      clearDraft(draftKey)
      form.reset({ text: '' })
      toast.message('Message queued')
    },
  })
  const formValues = useStore(form.store, (state) => state.values)
  const parsedMessage = messageComposerFormSchema.safeParse(formValues)
  const trimmedDraft = parsedMessage.success ? parsedMessage.data.text : ''

  useEffect(() => {
    form.reset({ text: draft })
  }, [draftKey])

  function updateDraft(value: string) {
    form.setFieldValue('text', value)
    setDraft(draftKey, value)

    if (value.startsWith('/')) {
      setCannedQuery(draftKey, value)
      setCannedOpen(draftKey, true)
    } else if (cannedOpen) {
      setCannedOpen(draftKey, false)
      setCannedQuery(draftKey, '')
    }
  }

  async function submitMessage() {
    await form.handleSubmit()
  }

  function selectCannedResponse(response: CannedResponse) {
    updateDraft(response.content)
    setCannedQuery(draftKey, '')
    setCannedOpen(draftKey, false)
    textareaRef.current?.focus()
  }

  function expandSlashCommand(value: string) {
    const response = findSlashCommandResponse(value, cannedResponses)
    if (!response) return false

    selectCannedResponse(response)

    return true
  }

  function sendMedia(file: File) {
    if (file.size > maxUploadSize) {
      toast.error(`File exceeds ${maxUploadSizeMb}MB`)
      return
    }

    sendMediaMessageMutation.mutate(
      {
        caption: trimmedDraft,
        file,
        jid: contact.jid,
        sessionId: contact.session_id,
      },
      {
        onSuccess: () => {
          clearDraft(draftKey)
          form.reset({ text: '' })
        },
      }
    )
  }

  return (
    <div className="sticky bottom-0 z-10 mt-auto grid shrink-0 gap-2 border-t border-border bg-background px-4 pt-3 pb-6 sm:px-6">
      <CannedResponsePicker
        draftKey={draftKey}
        onSelectResponse={selectCannedResponse}
        responses={cannedResponses}
        textareaRef={textareaRef}
      />
      <form
        className="flex items-end gap-2"
        onSubmit={async (event) => {
          event.preventDefault()
          event.stopPropagation()
          await submitMessage()
        }}
      >
        <form.Field
          name="text"
          children={(field) => (
            <Textarea
              ref={textareaRef}
              aria-label="Message"
              className="max-h-60 min-h-12 resize-y field-sizing-content"
              disabled={isComposerDisabled}
              onBlur={field.handleBlur}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={async (event) => {
                if (event.nativeEvent.isComposing) return

                const currentValue = event.currentTarget.value

                if (event.key === 'Tab' && expandSlashCommand(currentValue)) {
                  event.preventDefault()

                  return
                }

                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  if (expandSlashCommand(currentValue)) return

                  updateDraft(currentValue)
                  setTimeout(() => {
                    submitMessage().catch(console.error)
                  }, 0)
                }
              }}
              placeholder={
                isClosed
                  ? 'Closed tickets cannot be replied to'
                  : !isConnected
                    ? 'Realtime disconnected'
                    : 'Write a message'
              }
              rows={1}
              value={field.state.value}
            />
          )}
        />
        <input
          accept={acceptedMediaTypes}
          className="hidden"
          disabled={isComposerDisabled || isUploading}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) sendMedia(file)
            event.target.value = ''
          }}
          ref={fileInputRef}
          type="file"
        />
        <Button
          aria-label="Attach file"
          disabled={isComposerDisabled || isUploading}
          onClick={() => fileInputRef.current?.click()}
          size="icon-lg"
          type="button"
          variant="outline"
        >
          {isUploading ? (
            <span className="size-4 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
          ) : (
            <PaperclipIcon className="size-4" />
          )}
        </Button>
        <Button
          aria-label="Send message"
          disabled={!trimmedDraft || isComposerDisabled}
          size="icon-lg"
          type="submit"
        >
          <SendIcon className="size-4" />
        </Button>
      </form>
    </div>
  )
}

function CannedResponsePicker({
  draftKey,
  onSelectResponse,
  responses,
  textareaRef,
}: CannedResponsePickerProps) {
  const cannedOpen = useMessageComposerStore(
    (state) => state.cannedOpenByKey[draftKey] ?? false
  )
  const cannedQuery = useMessageComposerStore(
    (state) => state.cannedQueryByKey[draftKey] ?? ''
  )
  const setCannedOpen = useMessageComposerStore((state) => state.setCannedOpen)
  const setCannedQuery = useMessageComposerStore(
    (state) => state.setCannedQuery
  )

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Button
          className="w-fit"
          onClick={() => {
            setCannedOpen(draftKey, !cannedOpen)
            if (cannedOpen) textareaRef.current?.focus()
          }}
          size="sm"
          type="button"
          variant={cannedOpen ? 'secondary' : 'outline'}
        >
          <ZapIcon className="size-4" />
          Templates
        </Button>
        {cannedOpen && (
          <Button
            aria-label="Close templates"
            className="size-8 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setCannedOpen(draftKey, false)
              textareaRef.current?.focus()
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <XIcon className="size-4" />
          </Button>
        )}
      </div>
      {cannedOpen ? (
        <div className="rounded-lg border border-border bg-popover p-1 shadow-sm">
          <Command
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setCannedOpen(draftKey, false)
                textareaRef.current?.focus()
              }
            }}
          >
            <CommandInput
              autoFocus
              onValueChange={(value) => setCannedQuery(draftKey, value)}
              placeholder="Search templates"
              value={cannedQuery}
            />
            <CommandList>
              <CommandEmpty>No templates found.</CommandEmpty>
              <CommandGroup>
                {responses.map((response) => (
                  <CommandItem
                    key={response.id}
                    onSelect={() => onSelectResponse(response)}
                    value={`${response.shortcut} ${response.title} ${response.content}`}
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate font-medium">
                        {response.title}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {response.content}
                      </span>
                    </span>
                    <CommandShortcut>{response.shortcut}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </div>
      ) : null}
    </div>
  )
}
