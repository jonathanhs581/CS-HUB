import { MessageThreadPanel } from '@/features/messages/components/MessageThreadPanel'

import { useAssignedContactsQuery, useSessionsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import { getContactKey } from '../utils'

export function ConversationPreviewPanel() {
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
    <MessageThreadPanel
      contact={selectedContact}
      sessionName={selectedSession?.name}
    />
  )
}
