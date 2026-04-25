import { apiClient } from '@/lib/api-client'

import type { ApiCannedResponse, CannedResponse } from './types'

export async function listCannedResponses({
  sessionId,
}: {
  sessionId?: string
}): Promise<CannedResponse[]> {
  const response = await apiClient.get<ApiCannedResponse[]>('/canned-responses', {
    params: sessionId ? { sessionId } : undefined,
  })

  return Array.isArray(response.data) ? response.data.map(mapCannedResponse) : []
}

function mapCannedResponse(response: ApiCannedResponse): CannedResponse {
  return {
    category: response.category ?? null,
    content: response.content,
    createdAt: response.createdAt ?? null,
    createdById: response.createdById ?? null,
    createdByName: response.createdByName ?? null,
    id: response.id,
    sessionId: response.sessionId ?? response.session_id ?? null,
    shortcut: response.shortcut,
    title: response.title,
  }
}
