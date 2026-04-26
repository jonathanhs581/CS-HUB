import type { AppUserStatus } from '@/features/auth/types'

export type UserRole = 'super_admin' | 'supervisor' | 'agent'
export type UserStatus = AppUserStatus | 'invited'

export type User = {
  id: string
  clerkUserId?: string | null
  name: string
  email: string
  role: UserRole
  status: UserStatus
  createdAt?: number | null
}

export type Agent = {
  id: string
  name: string
  status: AppUserStatus
}

export type UpsertUserInput = {
  email: string
  name: string
  role: UserRole
}
