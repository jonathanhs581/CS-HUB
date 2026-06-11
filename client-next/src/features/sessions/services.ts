import { apiClient } from '@/lib/api-client'

import type {
  Contact,
  ContactTag,
  PaginatedResponse,
  Session,
  TicketStatus,
} from './types'

type ListAssignedContactsParams = {
  sessionId?: string
  status?: TicketStatus
  page?: number
  limit?: number
}

function normalizeContactsResponse(
  response: Contact[] | PaginatedResponse<Contact>,
): PaginatedResponse<Contact> {
  if (Array.isArray(response)) {
    return {
      data: response,
      meta: {
        limit: response.length,
        page: 1,
        total: response.length,
        totalPages: 1,
      },
    }
  }

  return response
}

export async function listSessions(): Promise<Session[]> {
  const response = await apiClient.get<Session[]>('/sessions')

  return Array.isArray(response.data) ? response.data : []
}

export async function createSession({ name }: { name: string }): Promise<Session> {
  const response = await apiClient.post<Session>('/sessions', { name })

  return response.data
}

export async function deleteSession({ sessionId }: { sessionId: string }) {
  const response = await apiClient.delete<{ success: true }>(
    `/sessions/${sessionId}`,
  )

  return response.data
}

export async function reconnectSession({ sessionId }: { sessionId: string }) {
  const response = await apiClient.post<unknown>(`/sessions/${sessionId}/reconnect`)

  return response.data
}

export async function requestNewSessionQr({
  sessionId,
}: {
  sessionId: string
}): Promise<Partial<Session>> {
  const response = await apiClient.post<Partial<Session>>(
    `/sessions/${sessionId}/new-qr`,
  )

  return response.data
}

export async function renameSession({
  name,
  sessionId,
}: {
  name: string
  sessionId: string
}) {
  const response = await apiClient.patch<{ name: string; success: true }>(
    `/sessions/${sessionId}/rename`,
    { name },
  )

  return response.data
}

export async function listAssignedContacts({
  sessionId,
  status = 'open',
  page = 1,
  limit = 50,
}: ListAssignedContactsParams): Promise<PaginatedResponse<Contact>> {
  if (!sessionId) {
    return {
      data: [],
      meta: { limit, page, total: 0, totalPages: 1 },
    }
  }

  const response = await apiClient.get<Contact[] | PaginatedResponse<Contact>>(
    '/sessions/assigned',
    {
      params: {
        limit,
        page,
        sessionId,
        status,
      },
    },
  )

  return normalizeContactsResponse(response.data)
}

export async function setContactTag({
  jid,
  sessionId,
  tag,
}: {
  jid: string
  sessionId: string
  tag: ContactTag | null
}) {
  const response = await apiClient.patch<{ success: true }>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/tag`,
    { tag },
  )

  return response.data
}

export async function closeTicket({
  jid,
  sessionId,
}: {
  jid: string
  sessionId: string
}) {
  const response = await apiClient.post<{
    message: string
    success: true
    ticketNumber?: string | null
  }>(`/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/close`)

  return response.data
}

export async function assignContact({
  jid,
  sessionId,
  userId,
}: {
  jid: string
  sessionId: string
  userId: string | null
}): Promise<Contact> {
  const response = await apiClient.patch<Contact>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/assign`,
    { userId },
  )

  return response.data
}

export async function transferContact({
  jid,
  sessionId,
  userId,
}: {
  jid: string
  sessionId: string
  userId: string
}) {
  const response = await apiClient.post<{ success: true }>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/transfer`,
    { userId },
  )

  return response.data
}

export async function markContactRead({
  jid,
  sessionId,
}: {
  jid: string
  sessionId: string
}) {
  const response = await apiClient.post<{ success: true }>(
    `/sessions/${sessionId}/contacts/${encodeURIComponent(jid)}/read`,
  )

  return response.data
}
