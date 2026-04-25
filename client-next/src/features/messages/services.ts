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

export async function sendMediaMessage({
  caption,
  file,
  jid,
  sessionId,
}: {
  caption?: string
  file: File
  jid: string
  sessionId: string
}) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('jid', jid)
  formData.append('caption', caption ?? '')

  const response = await apiClient.post<{
    is_from_me: 1
    media_filename: string
    media_size: number
    media_type: string
    media_url: string
    messageId: string
    message_text: string
    timestamp: number
  }>(`/sessions/${sessionId}/send-media`, formData)

  return response.data
}
