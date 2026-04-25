import { PaperclipIcon, SendIcon, ZapIcon } from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'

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
  responses: CannedResponse[]
}

const acceptedMediaTypes =
  'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip'

const maxUploadSize = 16 * 1024 * 1024

export function MessageComposer({ contact }: MessageComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const draftKey = getContactKey(contact)
  const cannedOpen = useMessageComposerStore(
    (state) => state.cannedOpenByKey[draftKey] ?? false,
  )
  const draft = useMessageComposerStore((state) => state.drafts[draftKey] ?? '')
  const clearDraft = useMessageComposerStore((state) => state.clearDraft)
  const setCannedOpen = useMessageComposerStore((state) => state.setCannedOpen)
  const setCannedQuery = useMessageComposerStore((state) => state.setCannedQuery)
  const setDraft = useMessageComposerStore((state) => state.setDraft)
  const cannedResponsesQuery = useCannedResponsesQuery({
    sessionId: contact.session_id,
  })
  const sendMediaMessageMutation = useSendMediaMessageMutation()
  const { sendMessage } = useRealtime()
  const trimmedDraft = draft.trim()
  const isClosed = contact.ticket_status === 'closed'
  const isUploading = sendMediaMessageMutation.isPending

  function submitMessage() {
    if (!trimmedDraft || isClosed) return

    sendMessage({
      jid: contact.jid,
      sessionId: contact.session_id,
      text: trimmedDraft,
    })
    clearDraft(draftKey)
    toast.message('Message queued')
  }

  function updateDraft(value: string) {
    setDraft(draftKey, value)

    if (value.startsWith('/')) {
      setCannedQuery(draftKey, value)
      setCannedOpen(draftKey, true)
    } else if (cannedOpen) {
      setCannedOpen(draftKey, false)
      setCannedQuery(draftKey, '')
    }
  }

  function sendMedia(file: File) {
    if (file.size > maxUploadSize) {
      toast.error('File exceeds 16MB')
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
        onSuccess: () => clearDraft(draftKey),
      },
    )
  }

  return (
    <div className="grid gap-2 bg-background px-4 py-3 sm:px-6">
      <CannedResponsePicker
        draftKey={draftKey}
        responses={cannedResponsesQuery.data ?? []}
      />
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          submitMessage()
        }}
      >
        <Textarea
          className="max-h-32 min-h-10 resize-none"
          disabled={isClosed}
          onChange={(event) => updateDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              submitMessage()
            }
          }}
          placeholder={
            isClosed ? 'Closed tickets cannot be replied to' : 'Write a message'
          }
          rows={1}
          value={draft}
        />
        <input
          accept={acceptedMediaTypes}
          className="hidden"
          disabled={isClosed || isUploading}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) sendMedia(file)
            event.target.value = ''
          }}
          ref={fileInputRef}
          type="file"
        />
        <Button
          disabled={isClosed || isUploading}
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
        <Button disabled={!trimmedDraft || isClosed} size="icon-lg" type="submit">
          <SendIcon className="size-4" />
        </Button>
      </form>
    </div>
  )
}

function CannedResponsePicker({
  draftKey,
  responses,
}: CannedResponsePickerProps) {
  const cannedOpen = useMessageComposerStore(
    (state) => state.cannedOpenByKey[draftKey] ?? false,
  )
  const cannedQuery = useMessageComposerStore(
    (state) => state.cannedQueryByKey[draftKey] ?? '',
  )
  const setCannedOpen = useMessageComposerStore((state) => state.setCannedOpen)
  const setCannedQuery = useMessageComposerStore((state) => state.setCannedQuery)
  const setDraft = useMessageComposerStore((state) => state.setDraft)

  function selectResponse(response: CannedResponse) {
    setDraft(draftKey, response.content)
    setCannedQuery(draftKey, '')
    setCannedOpen(draftKey, false)
  }

  return (
    <div className="grid gap-2">
      <Button
        className="w-fit"
        onClick={() => setCannedOpen(draftKey, !cannedOpen)}
        size="sm"
        type="button"
        variant={cannedOpen ? 'secondary' : 'outline'}
      >
        <ZapIcon className="size-4" />
        Templates
      </Button>
      {cannedOpen ? (
        <div className="rounded-lg border border-border bg-popover p-1 shadow-sm">
          <Command>
            <CommandInput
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
                    onSelect={() => selectResponse(response)}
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
