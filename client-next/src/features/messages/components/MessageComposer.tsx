import { SendIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useRealtime } from '@/features/realtime/providers/RealtimeProvider'
import type { Contact } from '@/features/sessions/types'
import { getContactKey } from '@/features/sessions/utils'

import { useMessageComposerStore } from '../stores/message-composer.store'

type MessageComposerProps = {
  contact: Contact
}

export function MessageComposer({ contact }: MessageComposerProps) {
  const draftKey = getContactKey(contact)
  const draft = useMessageComposerStore((state) => state.drafts[draftKey] ?? '')
  const clearDraft = useMessageComposerStore((state) => state.clearDraft)
  const setDraft = useMessageComposerStore((state) => state.setDraft)
  const { sendMessage } = useRealtime()
  const trimmedDraft = draft.trim()
  const isClosed = contact.ticket_status === 'closed'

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

  return (
    <div className="grid gap-2 bg-background px-4 py-3 sm:px-6">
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
          onChange={(event) => setDraft(draftKey, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              submitMessage()
            }
          }}
          placeholder={isClosed ? 'Closed tickets cannot be replied to' : 'Write a message'}
          rows={1}
          value={draft}
        />
        <Button disabled={!trimmedDraft || isClosed} size="icon-lg" type="submit">
          <SendIcon className="size-4" />
        </Button>
      </form>
    </div>
  )
}
