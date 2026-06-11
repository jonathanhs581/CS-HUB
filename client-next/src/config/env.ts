export const API_URL =
  import.meta.env.VITE_API_URL?.trim() || 'http://localhost:3001/api'

export const API_BASE = API_URL.replace(/\/api\/?$/, '')

export const CLERK_PUBLISHABLE_KEY =
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || ''

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() || ''

export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || ''

export const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN?.trim() || ''

export const APP_ENV = import.meta.env.MODE || 'development'
