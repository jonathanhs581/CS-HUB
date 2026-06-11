import { format } from 'date-fns'

export function formatNoteTimestamp(timestamp: number) {
  return format(new Date(timestamp * 1000), 'MMM d, HH:mm')
}
