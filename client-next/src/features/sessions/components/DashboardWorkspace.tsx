import { AppShell, AppShellSection } from '@/components/layout/AppShell'

import { ContactListPanel } from './ContactListPanel'
import { ConversationPreviewPanel } from './ConversationPreviewPanel'
import { SessionListPanel } from './SessionListPanel'

export function DashboardWorkspace() {
  return (
    <AppShell
      contacts={
        <AppShellSection eyebrow="Queue" title="Assigned contacts">
          <ContactListPanel />
        </AppShellSection>
      }
      conversation={
        <AppShellSection eyebrow="Conversation" title="Chat workspace">
          <ConversationPreviewPanel />
        </AppShellSection>
      }
      sidebar={
        <AppShellSection eyebrow="Sessions" title="WhatsApp channels">
          <SessionListPanel />
        </AppShellSection>
      }
    />
  )
}
