import { AppWorkspaceGrid } from '@/components/layout/AppShell'

import { ContactListPanel } from './ContactListPanel'
import { ConversationPreviewPanel } from './ConversationPreviewPanel'
import { SessionListPanel } from './SessionListPanel'

export function DashboardWorkspace() {
  return (
    <AppWorkspaceGrid
      contacts={<ContactListPanel />}
      conversation={<ConversationPreviewPanel />}
      sidebar={<SessionListPanel />}
    />
  )
}
