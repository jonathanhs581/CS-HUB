import { useEffect, useRef } from 'react'
import { createClient } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/config/env'
import { runInBackground } from '@/lib/async'

import { executiveDashboardSummaryQueryKey } from '../queries'
import type { ExecutiveChannel } from '../types'

const watchedTables = [
  'contacts',
  'users',
  'messages',
  'ticket_history',
  'audit_logs',
] as const

export function useExecutiveDashboardRealtime({
  channel,
  date,
}: {
  channel: ExecutiveChannel
  date: string
}) {
  const queryClient = useQueryClient()
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    const realtimeChannel = supabase.channel('dashboard-metrics')
    const invalidateSummary = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      // Supabase can emit bursts for one dashboard event; debounce the refetch.
      timeoutRef.current = setTimeout(() => {
        runInBackground(
          queryClient.invalidateQueries({
            queryKey: executiveDashboardSummaryQueryKey({ channel, date }),
          }),
        )
      }, 1000)
    }

    for (const table of watchedTables) {
      realtimeChannel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        invalidateSummary,
      )
    }

    realtimeChannel.subscribe()

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      runInBackground(supabase.removeChannel(realtimeChannel))
    }
  }, [channel, date, queryClient])
}
