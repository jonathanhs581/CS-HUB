import type { Request } from 'express'

export const getClientIp = (req: Request): string => {
  const xff = req.headers['x-forwarded-for']
  return (typeof xff === 'string' ? xff : Array.isArray(xff) ? xff[0] : '') || req.socket.remoteAddress || req.ip || ''
}

export const toSafeInt = (val: unknown, fallback = 0) => {
  const parsed = parseInt(String(val), 10)
  return isNaN(parsed) ? fallback : parsed
}

export const maskEmail = (email: string | null | undefined) => {
  if (!email || !email.includes('@')) return 'unknown'
  const [local, domain] = email.split('@')
  if (local.length <= 2) return `${local}***@${domain}`
  return `${local.substring(0, 2)}***@${domain}`
}

export const sendSuccess = (res: import('express').Response, data: unknown, status = 200) => {
  return res.status(status).json(data)
}

export const sendError = (res: import('express').Response, message: string, status = 500) => {
  return res.status(status).json({ error: message })
}
