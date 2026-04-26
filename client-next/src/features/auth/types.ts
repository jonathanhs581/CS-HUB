export type AppRole = 'unset' | 'super_admin' | 'supervisor' | 'agent'

export type AppUserStatus =
  | 'online'
  | 'offline'
  | 'away'
  | 'lunch'
  | 'dinner'

export type AppUser = {
  id: string
  clerkUserId: string
  name: string
  email: string
  role: AppRole
  status: AppUserStatus
  statusChangedAt: number | null
}
