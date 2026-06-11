import { apiClient } from '@/lib/api-client'

import type { Note } from './types'

type ContactNoteParams = {
  jid: string
  sessionId: string
}

type CreateNoteParams = ContactNoteParams & {
  note: string
}

type DeleteNoteParams = ContactNoteParams & {
  noteId: string
}

export async function listNotes({
  jid,
  sessionId,
}: ContactNoteParams): Promise<Note[]> {
  const response = await apiClient.get<Note[]>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/notes`,
  )

  return Array.isArray(response.data) ? response.data : []
}

export async function createNote({
  jid,
  note,
  sessionId,
}: CreateNoteParams): Promise<Note> {
  const response = await apiClient.post<Note>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/notes`,
    { note },
  )

  return response.data
}

export async function deleteNote({
  jid,
  noteId,
  sessionId,
}: DeleteNoteParams) {
  const response = await apiClient.delete<{ success: true }>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/notes/${noteId}`,
  )

  return response.data
}
