import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { runAllInBackground } from '@/lib/async'

import { updateSystemSettings } from './services'
import {
  agentWorkloadQueryKey,
  slaSettingsQueryKey,
  systemSettingsQueryKey,
} from './queries'
import type { SystemSettings } from './types'

export function useUpdateSystemSettingsMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateSystemSettings,
    onSuccess: (settings: SystemSettings) => {
      queryClient.setQueryData(systemSettingsQueryKey, settings)
      runAllInBackground([
        queryClient.invalidateQueries({ queryKey: slaSettingsQueryKey }),
        queryClient.invalidateQueries({ queryKey: agentWorkloadQueryKey }),
      ])
      toast.success('Settings saved')
    },
    onError: () => {
      toast.error('Failed to save settings')
    },
  })
}
