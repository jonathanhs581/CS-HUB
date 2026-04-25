// Centralized config to prevent hardcoded localhost inside components.
// VITE_API_URL already includes /api (e.g. http://localhost:3001/api)
// API_BASE is the raw host (no /api) — used for Socket.IO connections.
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';
export const API_BASE = API_URL.replace(/\/api$/, '');

// Supabase Realtime (used by Executive Dashboard for live updates)
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
