import { apiClient } from '@/lib/api-client'

import type { Contact, PaginatedResponse, Session, TicketStatus } from './types'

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
