import { useMemo } from 'react'
import {
  MessageSquareIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/layout/AppShell'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { runInBackground } from '@/lib/async'

import { useAssignedContactsQuery, useSessionsQuery } from '../queries'
import { useDashboardStore } from '../stores/dashboard.store'
import type { Contact, TicketStatus } from '../types'
import {
  contactTagOptions,
  extractPhoneFromJid,
  formatContactDisplayName,
  formatTimestamp,
  getContactKey,
  hasRealName,
  isGroupJid,
  isValidChatJid,
  type ContactTagFilter,
} from '../utils'

const ticketStatusOptions = ['open', 'closed'] as const

function isTicketStatus(value: string): value is TicketStatus {
  return ticketStatusOptions.includes(value as TicketStatus)
}

export function ContactListPanel() {
  const { setActiveTab } = useWorkspace()
  const { user } = useAppAuth()
  const contactSearch = useDashboardStore((state) => state.contactSearch)
  const contactTagFilter = useDashboardStore((state) => state.contactTagFilter)
  const selectedContactKey = useDashboardStore((state) => state.selectedContactKey)
  const selectedSessionId = useDashboardStore((state) => state.selectedSessionId)
  const ticketStatusFilter = useDashboardStore((state) => state.ticketStatusFilter)
  const setContactSearch = useDashboardStore((state) => state.setContactSearch)
  const setContactTagFilter = useDashboardStore(
    (state) => state.setContactTagFilter,
  )
  const setSelectedContactKey = useDashboardStore(
    (state) => state.setSelectedContactKey,
  )
  const setTicketStatusFilter = useDashboardStore(
    (state) => state.setTicketStatusFilter,
  )

  const sessionsQuery = useSessionsQuery()
  const selectedSession = sessionsQuery.data?.find(
    (session) => session.id === selectedSessionId,
  )
  const contactsQuery = useAssignedContactsQuery({
    sessionId: selectedSessionId ?? undefined,
    status: ticketStatusFilter,
  })
  const contacts = contactsQuery.data?.data ?? []

  const visibleContacts = useMemo(() => {
    const validContacts = contacts.filter((contact) => isValidChatJid(contact.jid))

    if (user?.role === 'agent') {
      return validContacts.filter((contact) => contact.assigned_to === user.id)
    }

    return validContacts
  }, [contacts, user?.id, user?.role])

  const tagCounts = useMemo(() => {
    return visibleContacts.reduce<Record<ContactTagFilter, number>>(
      (counts, contact) => {
        counts.all += 1

        if (
          contact.tag &&
          contactTagOptions.includes(contact.tag as ContactTagFilter)
        ) {
          counts[contact.tag as ContactTagFilter] += 1
        }

        return counts
      },
      {
        all: 0,
        billing: 0,
        complaint: 0,
        refund: 0,
        technical: 0,
        general: 0,
        urgent: 0,
      },
    )
  }, [visibleContacts])

  const filteredContacts = useMemo(() => {
    const normalizedSearch = contactSearch.trim().toLowerCase()

    return visibleContacts
      .filter((contact) => {
        if (contactTagFilter !== 'all' && contact.tag !== contactTagFilter) {
          return false
        }

        if (!normalizedSearch) return true

        return (
          formatContactDisplayName(contact)
            .toLowerCase()
            .includes(normalizedSearch) ||
          contact.jid.toLowerCase().includes(normalizedSearch) ||
          contact.ticket_number?.toLowerCase().includes(normalizedSearch)
        )
      })
      .sort(sortContacts)
  }, [contactSearch, contactTagFilter, visibleContacts])

  return (
    <div className="flex h-full flex-col">
      <div className="grid gap-3 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium">
            {selectedSession?.name ?? 'Select a session'}
          </p>
          <p className="shrink-0 text-xs text-muted-foreground">
            {contactsQuery.data?.meta.total ?? 0} {ticketStatusFilter} ticket
            {(contactsQuery.data?.meta.total ?? 0) === 1 ? '' : 's'}
          </p>
        </div>

        <label className="relative block">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            disabled={!selectedSessionId}
            onChange={(event) => setContactSearch(event.target.value)}
            placeholder="Search contacts"
            value={contactSearch}
          />
        </label>

        <div className="flex gap-1 overflow-x-auto pb-1">
          {contactTagOptions.map((tag) => {
            const count = tagCounts[tag]
            if (tag !== 'all' && count === 0) return null

            return (
              <Button
                key={tag}
                onClick={() => setContactTagFilter(tag)}
                size="xs"
                type="button"
                variant={contactTagFilter === tag ? 'secondary' : 'ghost'}
              >
                {getTagLabel(tag)}
                {count > 0 ? <span className="text-muted-foreground">{count}</span> : null}
              </Button>
            )
          })}
        </div>

        <Tabs
          className="gap-0"
          onValueChange={(value) => {
            if (isTicketStatus(value)) setTicketStatusFilter(value)
          }}
          value={ticketStatusFilter}
        >
          <TabsList className="grid w-full grid-cols-2">
            {ticketStatusOptions.map((status) => (
              <TabsTrigger key={status} value={status}>
                {status === 'open' ? 'Open' : 'Closed'}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <Separator />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!selectedSessionId ? (
          <EmptyContacts
            description="Choose a WhatsApp channel first. Tickets for that channel will appear here."
            title="No channel selected"
          />
        ) : contactsQuery.isPending ? (
          <ContactListLoading />
        ) : contactsQuery.isError ? (
          <div className="grid gap-3 px-4 py-6 sm:px-5">
            <p className="text-sm font-medium">Contacts unavailable</p>
            <p className="text-sm text-muted-foreground">
              The backend did not return assigned contacts for this session.
            </p>
            <Button
              onClick={() => {
                runInBackground(contactsQuery.refetch())
              }}
              size="sm"
              variant="outline"
            >
              <RefreshCwIcon className="size-4" />
              Retry
            </Button>
          </div>
        ) : filteredContacts.length === 0 ? (
          <EmptyContacts
            description={
              visibleContacts.length === 0
                ? 'New customer conversations will appear here after WhatsApp receives a message.'
                : 'Try another search term, tag, or ticket status.'
            }
            title={
              visibleContacts.length === 0 ? 'No tickets yet' : 'No results found'
            }
          />
        ) : (
          filteredContacts.map((contact) => (
            <ContactRow
              contact={contact}
              isSelected={getContactKey(contact) === selectedContactKey}
              key={getContactKey(contact)}
              onSelect={() => {
                setSelectedContactKey(getContactKey(contact))
                setActiveTab('conversation')
              }}
            />
          ))
        )}
      </div>
    </div>
  )
}

function ContactRow({
  contact,
  isSelected,
  onSelect,
}: {
  contact: Contact
  isSelected: boolean
  onSelect: () => void
}) {
  const displayName = formatContactDisplayName(contact)
  const initial = displayName.replace('+', '').charAt(0).toUpperCase() || '?'
  const showPhone = hasRealName(contact) && !isGroupJid(contact.jid)
  const phone = showPhone ? extractPhoneFromJid(contact.jid) : ''

  return (
    <button
      className="grid w-full gap-2 border-b border-border/80 px-4 py-4 text-left transition-colors hover:bg-muted/40 data-[active=true]:bg-muted/60 sm:px-5"
      data-active={isSelected}
      onClick={onSelect}
      type="button"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-sm font-medium text-muted-foreground">
          {isGroupJid(contact.jid) ? <UsersIcon className="size-4" /> : initial}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-sm font-medium">{displayName}</p>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatTimestamp(contact.last_timestamp)}
            </span>
          </div>

          {phone ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{phone}</p>
          ) : null}

          <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">
            {contact.last_message || 'No messages yet'}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pl-[3.25rem]">
        <div className="flex min-w-0 items-center gap-2">
          {contact.ticket_number ? (
            <Badge className="max-w-32 truncate" variant="outline">
              {contact.ticket_number}
            </Badge>
          ) : null}
          {contact.tag ? <Badge variant="secondary">{contact.tag}</Badge> : null}
        </div>

        {(contact.unread_count ?? 0) > 0 ? (
          <Badge>{contact.unread_count}</Badge>
        ) : null}
      </div>
    </button>
  )
}

type EmptyContactsProps = {
  description: string
  title: string
}

function EmptyContacts({ description, title }: EmptyContactsProps) {
  return (
    <div className="grid place-items-center px-4 py-14 text-center sm:px-5">
      <div className="grid max-w-52 gap-3">
        <div className="mx-auto flex size-12 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
          <MessageSquareIcon className="size-5" />
        </div>
        <div className="grid gap-1">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
    </div>
  )
}

function ContactListLoading() {
  return (
    <div>
      {[0, 1, 2].map((item) => (
        <div className="border-b border-border/80 px-4 py-4 sm:px-5" key={item}>
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 rounded-full" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function getTagLabel(tag: ContactTagFilter) {
  if (tag === 'all') return 'All'

  return tag.charAt(0).toUpperCase() + tag.slice(1)
}

function sortContacts(a: Contact, b: Contact) {
  if (a.tag === 'urgent' && b.tag !== 'urgent') return -1
  if (b.tag === 'urgent' && a.tag !== 'urgent') return 1

  return (b.last_timestamp ?? 0) - (a.last_timestamp ?? 0)
}
