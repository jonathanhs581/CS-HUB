export type ApiCannedResponse = {
  id: string
  sessionId?: string | null
  session_id?: string | null
  title: string
  shortcut: string
  content: string
  category?: string | null
  createdById?: string | null
  createdByName?: string | null
  createdAt?: number | null
}

export type CannedResponse = {
  id: string
  sessionId: string | null
  title: string
  shortcut: string
  content: string
  category: string | null
  createdById: string | null
  createdByName: string | null
  createdAt: number | null
}

export type CannedResponseInput = {
  category: string
  content: string
  session_id: string | null
  shortcut: string
  title: string
}
