import { apiClient } from '@/lib/api-client'

import type {
  ApiCannedResponse,
  CannedResponse,
  CannedResponseInput,
} from './types'

export async function listCannedResponses({
  sessionId,
}: {
  sessionId?: string
}): Promise<CannedResponse[]> {
  const params: { sessionId?: string } = {}
  if (sessionId) {
    params.sessionId = sessionId
  }

  const response = await apiClient.get<ApiCannedResponse[]>('/canned-responses', {
    params,
  })

  return Array.isArray(response.data) ? response.data.map(mapCannedResponse) : []
}

export async function createCannedResponse(
  input: CannedResponseInput,
): Promise<CannedResponse> {
  const response = await apiClient.post<ApiCannedResponse>(
    '/canned-responses',
    input,
  )

  return mapCannedResponse(response.data)
}

export async function updateCannedResponse({
  id,
  input,
}: {
  id: string
  input: CannedResponseInput
}): Promise<CannedResponse> {
  const response = await apiClient.patch<ApiCannedResponse>(
    `/canned-responses/${id}`,
    input,
  )

  return mapCannedResponse(response.data)
}

export async function deleteCannedResponse({ id }: { id: string }) {
  const response = await apiClient.delete<{ success: true }>(
    `/canned-responses/${id}`,
  )

  return response.data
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
