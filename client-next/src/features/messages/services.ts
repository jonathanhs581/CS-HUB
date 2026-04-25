import { apiClient } from '@/lib/api-client'

import type { Message } from './types'

type ListMessagesParams = {
  sessionId: string
  jid: string
  limit?: number
  before?: number
}

export async function listMessages({
  before,
  jid,
  limit = 200,
  sessionId,
}: ListMessagesParams): Promise<Message[]> {
  const response = await apiClient.get<Message[]>(
    `/sessions/${sessionId}/messages/${encodeURIComponent(jid)}`,
    {
      params: {
        before,
        limit,
      },
    },
  )

  return Array.isArray(response.data) ? response.data : []
}
