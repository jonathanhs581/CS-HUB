import { MessageThreadPanel } from '@/features/messages/components/MessageThreadPanel'

import { useAssignedContactsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import { getContactKey } from '../utils'

export function ConversationPreviewPanel() {
  const selectedContactKey = useDashboardStore((state) => state.selectedContactKey)
  const selectedSessionId = useDashboardStore((state) => state.selectedSessionId)
  const ticketStatusFilter = useDashboardStore((state) => state.ticketStatusFilter)
  const contactsQuery = useAssignedContactsQuery({
    sessionId: selectedSessionId ?? undefined,
    status: ticketStatusFilter,
  })
  const selectedContact = contactsQuery.data?.data.find(
    (contact) => getContactKey(contact) === selectedContactKey,
  )

  return <MessageThreadPanel contact={selectedContact} />
}
