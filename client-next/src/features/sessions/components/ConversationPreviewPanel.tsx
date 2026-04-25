import { MessageSquareMoreIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'

import { useAssignedContactsQuery, useSessionsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import { formatContactDisplayName, getContactKey } from '../utils'

export function ConversationPreviewPanel() {
  const { user } = useAppAuth()
  const selectedContactKey = useDashboardStore((state) => state.selectedContactKey)
  const selectedSessionId = useDashboardStore((state) => state.selectedSessionId)
  const ticketStatusFilter = useDashboardStore((state) => state.ticketStatusFilter)
  const sessionsQuery = useSessionsQuery()
  const contactsQuery = useAssignedContactsQuery({
    sessionId: selectedSessionId ?? undefined,
    status: ticketStatusFilter,
  })
  const selectedSession = sessionsQuery.data?.find(
    (session) => session.id === selectedSessionId,
  )
  const selectedContact = contactsQuery.data?.data.find(
    (contact) => getContactKey(contact) === selectedContactKey,
  )

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="grid gap-6 px-6 py-6 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
            <MessageSquareMoreIcon className="size-5" />
          </div>
          <div className="grid gap-1">
            <h1 className="text-lg font-semibold">
              {selectedContact
                ? formatContactDisplayName(selectedContact)
                : 'Select a conversation'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {selectedContact
                ? selectedContact.jid
                : 'Messages are the next migration slice after session and contact state.'}
            </p>
          </div>
        </div>

        <div className="grid gap-3">
          <InfoRow
            label="Current role"
            value={user?.role ?? 'unknown'}
            description="Loaded from /auth/me"
          />
          <InfoRow
            label="Selected session"
            value={selectedSession?.name ?? 'none'}
            description={selectedSession?.id ?? 'Choose a WhatsApp channel'}
          />
          <InfoRow
            label="Selected ticket"
            value={selectedContact?.ticket_number ?? 'none'}
            description={selectedContact?.last_message ?? 'No active contact selected'}
          />
        </div>
      </div>

      <div className="border-t border-border bg-card/50 px-6 py-4 sm:px-8">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Badge variant="outline">Next</Badge>
          <span>Message queries, composer state, and socket updates.</span>
        </div>
      </div>
    </div>
  )
}

function InfoRow({
  description,
  label,
  value,
}: {
  description: string
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-4 border border-border bg-card/60 px-4 py-3">
      <div className="grid min-w-0 gap-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="truncate text-xs text-muted-foreground">{description}</p>
      </div>
      <Badge className="max-w-48 truncate" variant="outline">
        {value}
      </Badge>
    </div>
  )
}
