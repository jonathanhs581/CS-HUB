export type Message = {
  id?: string | number
  session_id: string
  remote_jid: string
  sender?: string | null
  message_text?: string | null
  timestamp?: number | null
  is_from_me?: boolean | number | null
  message_id?: string | null
  media_url?: string | null
  media_type?: string | null
  media_filename?: string | null
  media_size?: number | null
}
