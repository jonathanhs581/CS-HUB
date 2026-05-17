import type { Request, Response, NextFunction } from 'express'
import { ROLES, type Role } from '../utils/constants'

const APPROVED_ROLES = new Set<Role>([ROLES.SUPER_ADMIN, ROLES.SUPERVISOR, ROLES.AGENT])

export function requireApprovedRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !APPROVED_ROLES.has(req.user.role as Role) || !roles.includes(req.user.role as Role)) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    next()
  }
}

export const requireRole = requireApprovedRole
