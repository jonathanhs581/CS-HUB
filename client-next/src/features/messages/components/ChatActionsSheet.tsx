import { useState } from 'react'
import {
  CheckCircle2Icon,
  LoaderCircleIcon,
  MoreVerticalIcon,
  NotebookTabsIcon,
  SendIcon,
  Trash2Icon,
  UserRoundMinusIcon,
} from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import {
  useCreateNoteMutation,
  useDeleteNoteMutation,
} from '@/features/notes/mutations'
import { useNotesQuery } from '@/features/notes/queries'
import type { Note } from '@/features/notes/types'
import { formatNoteTimestamp } from '@/features/notes/utils'
import {
  useAssignContactMutation,
  useCloseTicketMutation,
  useSetContactTagMutation,
  useTransferContactMutation,
} from '@/features/sessions/mutations'
import type { Contact, ContactTag } from '@/features/sessions/types'
import { contactTagOptions } from '@/features/sessions/utils'
import { useAgentsQuery } from '@/features/users/queries'
import { cn } from '@/lib/utils'
import type { Agent } from '@/features/users/types'

type ChatActionsSheetProps = {
  contact: Contact
}

type NoteListProps = {
  contact: Contact
  notes: Note[]
}

type NoteItemProps = {
  contact: Contact
  note: Note
}

type TagControlsProps = {
  contact: Contact
}

type AssignmentControlsProps = {
  contact: Contact
}

type AgentOptionProps = {
  agent: Agent
}

const tagOptions = contactTagOptions.filter((tag) => tag !== 'all')

export function ChatQuickActionsMenu({ contact }: ChatActionsSheetProps) {
  const { user } = useAppAuth()
  const agentsQuery = useAgentsQuery()
  const assignMutation = useAssignContactMutation()
  const transferMutation = useTransferContactMutation()
  const closeTicketMutation = useCloseTicketMutation()
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false)

  const agents = agentsQuery.data ?? []
  const isAgent = user?.role === 'agent'
  const canAssign = user?.role === 'super_admin' || user?.role === 'supervisor'
  const canTransfer = isAgent || canAssign
  const isClosed = contact.ticket_status === 'closed'

  const availableAgents = isAgent
    ? agents.filter(
        (agent) => agent.status === 'online' && agent.id !== user?.id
      )
    : agents

  function submitAssignment(selectedAgentId: string) {
    if (!selectedAgentId) return

    if (isAgent) {
      transferMutation.mutate({
        jid: contact.jid,
        sessionId: contact.session_id,
        userId: selectedAgentId,
      })
      return
    }

    assignMutation.mutate({
      jid: contact.jid,
      sessionId: contact.session_id,
      userId: selectedAgentId,
    })
  }

  if (isClosed) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2 h-7 text-[0.8rem] font-medium transition-all hover:bg-muted hover:text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
          <MoreVerticalIcon className="size-4" />
          Actions
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {canTransfer && availableAgents.length > 0 && (
            <>
              {availableAgents.map((agent) => (
                <DropdownMenuItem
                  disabled={isAgent ? agent.status !== 'online' : false}
                  key={agent.id}
                  onClick={() => submitAssignment(agent.id)}
                >
                  <AgentOption agent={agent} />
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            disabled={closeTicketMutation.isPending}
            onClick={() => setConfirmCloseOpen(true)}
            variant="destructive"
          >
            <CheckCircle2Icon className="mr-2 size-4" />
            Close ticket
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog onOpenChange={setConfirmCloseOpen} open={confirmCloseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close this ticket?</AlertDialogTitle>
            <AlertDialogDescription>
              This archives the current conversation and marks the ticket as
              closed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closeTicketMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={closeTicketMutation.isPending}
              onClick={(event) => {
                event.preventDefault()
                closeTicketMutation.mutate(
                  { jid: contact.jid, sessionId: contact.session_id },
                  { onSuccess: () => setConfirmCloseOpen(false) }
                )
              }}
              variant="destructive"
            >
              {closeTicketMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : null}
              Close ticket
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function ChatActionsSheet({ contact }: ChatActionsSheetProps) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <Button
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="outline"
      >
        <NotebookTabsIcon className="size-4" />
        Details
      </Button>
      <SheetContent className="w-full sm:max-w-md">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-4">
          <div className="grid gap-4">
            <NotesSection contact={contact} />
            <Separator />
            <TagControls contact={contact} />
            <Separator />
            <AssignmentControls contact={contact} />
            <Separator />
            <TicketActions contact={contact} />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function NotesSection({ contact }: ChatActionsSheetProps) {
  const [noteText, setNoteText] = useState('')
  const notesQuery = useNotesQuery({
    jid: contact.jid,
    sessionId: contact.session_id,
  })
  const createNoteMutation = useCreateNoteMutation()
  const trimmedNote = noteText.trim()

  function submitNote() {
    if (!trimmedNote || createNoteMutation.isPending) return

    createNoteMutation.mutate(
      {
        jid: contact.jid,
        note: trimmedNote,
        sessionId: contact.session_id,
      },
      {
        onSuccess: () => setNoteText(''),
      }
    )
  }

  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Internal notes</h3>
      </div>

      {notesQuery.isPending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" />
          Loading notes
        </div>
      ) : notesQuery.isError ? (
        <p className="text-sm text-destructive">Notes could not be loaded.</p>
      ) : (
        <NoteList contact={contact} notes={notesQuery.data ?? []} />
      )}

      <div className="grid gap-2">
        <Textarea
          maxLength={1000}
          onChange={(event) => setNoteText(event.target.value)}
          placeholder="Add an internal note"
          rows={3}
          value={noteText}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {noteText.length}/1000
          </span>
          <Button
            disabled={!trimmedNote || createNoteMutation.isPending}
            onClick={submitNote}
            size="sm"
            type="button"
          >
            {createNoteMutation.isPending ? (
              <LoaderCircleIcon className="size-4 animate-spin" />
            ) : null}
            Save
          </Button>
        </div>
      </div>
    </section>
  )
}

function NoteList({ contact, notes }: NoteListProps) {
  if (notes.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card px-3 py-4 text-sm text-muted-foreground">
        No internal notes yet.
      </div>
    )
  }

  return (
    <div className="grid gap-2">
      {notes.map((note) => (
        <NoteItem contact={contact} key={note.id} note={note} />
      ))}
    </div>
  )
}

function NoteItem({ contact, note }: NoteItemProps) {
  const { user } = useAppAuth()
  const deleteNoteMutation = useDeleteNoteMutation()
  const canDelete =
    user?.role === 'super_admin' || user?.id === note.createdById

  return (
    <article className="grid gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="whitespace-pre-wrap break-words text-sm">{note.note}</p>
        {canDelete ? (
          <Button
            disabled={deleteNoteMutation.isPending}
            onClick={() =>
              deleteNoteMutation.mutate({
                jid: contact.jid,
                noteId: note.id,
                sessionId: contact.session_id,
              })
            }
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <Trash2Icon className="size-3" />
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {note.createdByName} · {formatNoteTimestamp(note.createdAt)}
      </p>
    </article>
  )
}

function TagControls({ contact }: TagControlsProps) {
  const { user } = useAppAuth()
  const setContactTagMutation = useSetContactTagMutation()
  const canTag = user?.role === 'super_admin' || user?.role === 'supervisor'

  if (!canTag) {
    return (
      <section className="grid gap-3">
        <h3 className="text-sm font-medium">Label</h3>
        {contact.tag ? (
          <Badge className="w-fit" variant="secondary">
            {contact.tag}
          </Badge>
        ) : (
          <p className="text-sm text-muted-foreground">No label selected.</p>
        )}
      </section>
    )
  }

  function setTag(tag: ContactTag | null) {
    setContactTagMutation.mutate({
      jid: contact.jid,
      sessionId: contact.session_id,
      tag,
    })
  }

  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-medium">Label</h3>
      <div className="flex flex-wrap gap-2">
        {tagOptions.map((tag) => (
          <Button
            disabled={setContactTagMutation.isPending}
            key={tag}
            onClick={() => setTag(tag)}
            size="xs"
            type="button"
            variant={contact.tag === tag ? 'secondary' : 'outline'}
          >
            {tag}
          </Button>
        ))}
        {contact.tag ? (
          <Button
            disabled={setContactTagMutation.isPending}
            onClick={() => setTag(null)}
            size="xs"
            type="button"
            variant="ghost"
          >
            Clear
          </Button>
        ) : null}
      </div>
    </section>
  )
}

function AssignmentControls({ contact }: AssignmentControlsProps) {
  const { user } = useAppAuth()
  const [selectedAgentId, setSelectedAgentId] = useState('')
  const agentsQuery = useAgentsQuery()
  const assignMutation = useAssignContactMutation()
  const transferMutation = useTransferContactMutation()
  const agents = agentsQuery.data ?? []
  const isAgent = user?.role === 'agent'
  const canAssign = user?.role === 'super_admin' || user?.role === 'supervisor'
  const canTransfer = isAgent || canAssign
  const isClosed = contact.ticket_status === 'closed'
  const availableAgents = isAgent
    ? agents.filter(
        (agent) => agent.status === 'online' && agent.id !== user?.id
      )
    : agents
  const selectedAgent = availableAgents.find(
    (agent) => agent.id === selectedAgentId
  )

  if (!canTransfer || isClosed) {
    return (
      <section className="grid gap-3">
        <h3 className="text-sm font-medium">Assignment</h3>
        <p className="text-sm text-muted-foreground">
          {contact.assigned_to
            ? 'This ticket is currently assigned.'
            : 'This ticket is unassigned.'}
        </p>
      </section>
    )
  }

  function submitAssignment() {
    if (!selectedAgentId) return

    if (isAgent) {
      transferMutation.mutate({
        jid: contact.jid,
        sessionId: contact.session_id,
        userId: selectedAgentId,
      })
      return
    }

    assignMutation.mutate({
      jid: contact.jid,
      sessionId: contact.session_id,
      userId: selectedAgentId,
    })
  }

  return (
    <section className="grid gap-3">
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">
          {isAgent ? 'Transfer chat' : 'Assignment'}
        </h3>
        <p className="text-xs text-muted-foreground">
          {isAgent
            ? 'Transfer this ticket to another online agent.'
            : 'Assign this ticket to an agent, or remove the current assignment.'}
        </p>
      </div>

      {agentsQuery.isPending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" />
          Loading agents
        </div>
      ) : agentsQuery.isError ? (
        <p className="text-sm text-destructive">Agents could not be loaded.</p>
      ) : availableAgents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No available agents for this action.
        </p>
      ) : (
        <div className="grid gap-2">
          <Select
            onValueChange={(value) => setSelectedAgentId(value ?? '')}
            value={selectedAgentId}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select agent" />
            </SelectTrigger>
            <SelectContent>
              {availableAgents.map((agent) => (
                <SelectItem
                  disabled={isAgent ? agent.status !== 'online' : false}
                  key={agent.id}
                  value={agent.id}
                >
                  <AgentOption agent={agent} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedAgent ? (
            <p className="text-xs text-muted-foreground">
              Target: {selectedAgent.name} · {selectedAgent.status}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                !selectedAgentId ||
                assignMutation.isPending ||
                transferMutation.isPending
              }
              onClick={submitAssignment}
              size="sm"
              type="button"
            >
              {assignMutation.isPending || transferMutation.isPending ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <SendIcon className="size-4" />
              )}
              {isAgent ? 'Transfer' : 'Assign'}
            </Button>
            {canAssign && contact.assigned_to ? (
              <Button
                disabled={assignMutation.isPending}
                onClick={() =>
                  assignMutation.mutate({
                    jid: contact.jid,
                    sessionId: contact.session_id,
                    userId: null,
                  })
                }
                size="sm"
                type="button"
                variant="outline"
              >
                <UserRoundMinusIcon className="size-4" />
                Unassign
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}

function AgentOption({ agent }: AgentOptionProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          'size-2 rounded-full',
          agent.status === 'online' ? 'bg-primary' : 'bg-muted-foreground'
        )}
      />
      {agent.name}
      <span className="text-xs text-muted-foreground">{agent.status}</span>
    </span>
  )
}

function TicketActions({ contact }: ChatActionsSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const closeTicketMutation = useCloseTicketMutation()
  const isClosed = contact.ticket_status === 'closed'

  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">Ticket status</h3>
          <p className="text-xs text-muted-foreground">
            {contact.ticket_number ?? 'No ticket number'}
          </p>
        </div>
        <Badge variant={isClosed ? 'secondary' : 'default'}>
          {isClosed ? 'closed' : 'open'}
        </Badge>
      </div>

      {isClosed ? (
        <p className="text-sm text-muted-foreground">
          This ticket is sealed. A new customer message creates a new ticket.
        </p>
      ) : (
        <>
          <Button
            disabled={closeTicketMutation.isPending}
            onClick={() => setConfirmOpen(true)}
            type="button"
            variant="outline"
          >
            <CheckCircle2Icon className="size-4" />
            Close ticket
          </Button>

          <AlertDialog onOpenChange={setConfirmOpen} open={confirmOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Close this ticket?</AlertDialogTitle>
                <AlertDialogDescription>
                  This archives the current conversation and marks the ticket as
                  closed.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={closeTicketMutation.isPending}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={closeTicketMutation.isPending}
                  onClick={(event) => {
                    event.preventDefault()
                    closeTicketMutation.mutate(
                      {
                        jid: contact.jid,
                        sessionId: contact.session_id,
                      },
                      {
                        onSuccess: () => setConfirmOpen(false),
                      }
                    )
                  }}
                  variant="destructive"
                >
                  {closeTicketMutation.isPending ? (
                    <LoaderCircleIcon className="size-4 animate-spin" />
                  ) : null}
                  Close ticket
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </section>
  )
}
