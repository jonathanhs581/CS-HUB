import {
  ChevronRightIcon,
  MessageSquareMoreIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  SparklesIcon,
} from 'lucide-react'

import { AppShell, AppShellSection } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'

const placeholderSessions = [
  { id: 'wa-1', name: 'Support Main', status: 'connected' },
  { id: 'wa-2', name: 'Sales Queue', status: 'scanning' },
  { id: 'wa-3', name: 'Retention', status: 'disconnected' },
]

const placeholderContacts = [
  {
    id: 'contact-1',
    name: 'Rizal Pratama',
    preview: 'Need an update on the current ticket status.',
    ticket: 'WA-2418',
    unread: 3,
  },
  {
    id: 'contact-2',
    name: 'Intan Group',
    preview: 'Invoice request for the last billing cycle.',
    ticket: 'WA-2416',
    unread: 0,
  },
  {
    id: 'contact-3',
    name: 'Laras Digital',
    preview: 'Follow-up from yesterday after assignment handoff.',
    ticket: 'WA-2411',
    unread: 1,
  },
]

export function DashboardRoute() {
  const { user } = useAppAuth()

  return (
    <AppShell
      contacts={
        <AppShellSection eyebrow="Queue" title="Assigned contacts">
          <div className="grid gap-0">
            <div className="px-4 py-4 sm:px-5">
              <label className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground">
                <SearchIcon className="size-4" />
                <span>Search contacts</span>
              </label>
            </div>
            <Separator />
            {placeholderContacts.map((contact) => (
              <button
                key={contact.id}
                className="grid gap-2 border-b border-border/80 px-4 py-4 text-left transition-colors hover:bg-muted/40 sm:px-5"
                type="button"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{contact.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {contact.ticket}
                    </p>
                  </div>
                  {contact.unread > 0 ? (
                    <Badge>{contact.unread}</Badge>
                  ) : (
                    <Badge variant="outline">0</Badge>
                  )}
                </div>
                <p className="line-clamp-2 text-sm text-muted-foreground">
                  {contact.preview}
                </p>
              </button>
            ))}
          </div>
        </AppShellSection>
      }
      conversation={
        <AppShellSection eyebrow="Conversation" title="Chat workspace">
          <div className="flex h-full flex-col justify-between">
            <div className="grid gap-6 px-6 py-6 sm:px-8">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
                  <MessageSquareMoreIcon className="size-5" />
                </div>
                <div className="grid gap-1">
                  <h1 className="text-lg font-semibold">Workspace shell ready</h1>
                  <p className="text-sm text-muted-foreground">
                    Auth, routing, providers, and the three-panel layout are in
                    place. Sessions, contacts, messages, and live events will
                    replace these placeholders in the next slices.
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <div className="flex items-center justify-between border border-border bg-card/60 px-4 py-3">
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">Current role</p>
                    <p className="text-xs text-muted-foreground">
                      Loaded from <code>/auth/me</code>
                    </p>
                  </div>
                  <Badge variant="outline">{user?.role ?? 'unknown'}</Badge>
                </div>

                <div className="flex items-center justify-between border border-border bg-card/60 px-4 py-3">
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">API layer</p>
                    <p className="text-xs text-muted-foreground">
                      Axios with Clerk token injection
                    </p>
                  </div>
                  <Badge variant="outline">Ready</Badge>
                </div>

                <div className="flex items-center justify-between border border-border bg-card/60 px-4 py-3">
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">State ownership</p>
                    <p className="text-xs text-muted-foreground">
                      Query for server data, Zustand for interaction state
                    </p>
                  </div>
                  <Badge variant="outline">Ready</Badge>
                </div>
              </div>
            </div>

            <div className="border-t border-border bg-card/50 px-6 py-4 sm:px-8">
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <SparklesIcon className="size-4" />
                <span>Main dashboard implementation starts from sessions and contacts.</span>
              </div>
            </div>
          </div>
        </AppShellSection>
      }
      sidebar={
        <AppShellSection eyebrow="Sessions" title="WhatsApp channels">
          <div className="grid gap-0">
            <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <div className="grid gap-1">
                <p className="text-sm font-medium">Connected workspaces</p>
                <p className="text-xs text-muted-foreground">
                  Placeholder data until session queries land
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button disabled size="icon-sm" variant="outline">
                  <QrCodeIcon className="size-4" />
                </Button>
                <Button disabled size="icon-sm">
                  <PlusIcon className="size-4" />
                </Button>
              </div>
            </div>
            <Separator />
            {placeholderSessions.map((session) => (
              <button
                key={session.id}
                className="flex items-center justify-between gap-3 border-b border-border/80 px-4 py-4 text-left transition-colors hover:bg-muted/40 sm:px-5"
                type="button"
              >
                <div className="grid gap-1">
                  <p className="text-sm font-medium">{session.name}</p>
                  <p className="text-xs text-muted-foreground">{session.id}</p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      session.status === 'connected' ? 'default' : 'outline'
                    }
                  >
                    {session.status}
                  </Badge>
                  <ChevronRightIcon className="size-4 text-muted-foreground" />
                </div>
              </button>
            ))}
          </div>
        </AppShellSection>
      }
    />
  )
}
