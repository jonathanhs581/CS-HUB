import { format } from 'date-fns'

import type { UserRole } from './types'

export const userRoleOptions: UserRole[] = ['agent', 'supervisor', 'super_admin']
export const inviteUserRoleOptions: UserRole[] = ['agent', 'supervisor']

export function formatUserRole(role: UserRole) {
  if (role === 'super_admin') return 'Super admin'

  return role.charAt(0).toUpperCase() + role.slice(1)
}

export function formatCreatedAt(timestamp?: number | null) {
  if (!timestamp) return '-'

  return format(new Date(timestamp * 1000), 'MMM d, yyyy')
}
