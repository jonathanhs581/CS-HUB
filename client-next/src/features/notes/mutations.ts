import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { createNote, deleteNote } from './services'
import { notesQueryKey } from './queries'
import type { Note } from './types'

type CreateNoteVariables = {
  jid: string
  note: string
  sessionId: string
}

type DeleteNoteVariables = {
  jid: string
  noteId: string
  sessionId: string
}

export function useCreateNoteMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createNote,
    onSuccess: (createdNote, variables: CreateNoteVariables) => {
      queryClient.setQueryData<Note[]>(
        notesQueryKey({ jid: variables.jid, sessionId: variables.sessionId }),
        (notes) => [createdNote, ...(notes ?? [])],
      )
      toast.success('Note saved')
    },
    onError: () => {
      toast.error('Failed to save note')
    },
  })
}

export function useDeleteNoteMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteNote,
    onSuccess: (result, variables: DeleteNoteVariables) => {
      if (!result.success) return

      queryClient.setQueryData<Note[]>(
        notesQueryKey({ jid: variables.jid, sessionId: variables.sessionId }),
        (notes) => notes?.filter((note) => note.id !== variables.noteId) ?? [],
      )
      toast.success('Note deleted')
    },
    onError: () => {
      toast.error('Failed to delete note')
    },
  })
}
