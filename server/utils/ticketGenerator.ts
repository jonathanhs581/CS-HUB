import crypto from 'node:crypto'

const CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const SUFFIX_LENGTH = 5

export function generateTicketNumber(channelPrefix = 'WA') {
  const now = new Date()
  const yy = String(now.getFullYear()).slice(-2)
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const datePart = `${yy}${mm}${dd}`

  const bytes = crypto.randomBytes(SUFFIX_LENGTH)
  let suffix = ''
  for (let i = 0; i < SUFFIX_LENGTH; i++) {
    suffix += CHARSET[bytes[i] % CHARSET.length]
  }

  return `${channelPrefix}-${datePart}-${suffix}`
}

export function deriveChannelPrefix(sessionName: string | null | undefined) {
  if (!sessionName) return 'WA'

  const name = sessionName.trim()

  if (/^wa_[a-f0-9]+$/i.test(name)) return 'WA'

  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').split(/\s+/).filter(Boolean)

  if (words.length >= 2) {
    return words
      .map(w => w[0].toUpperCase())
      .join('')
      .slice(0, 4)
  }

  const single = words[0] || 'WA'
  return single.slice(0, 3).toUpperCase()
}
