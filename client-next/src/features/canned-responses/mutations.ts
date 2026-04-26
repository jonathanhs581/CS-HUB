import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { runInBackground } from '@/lib/async'

import {
  createCannedResponse,
  deleteCannedResponse,
  updateCannedResponse,
} from './services'
import { cannedResponsesQueryKey } from './queries'

const allCannedResponsesQueryKey = cannedResponsesQueryKey({})

export function useCreateCannedResponseMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createCannedResponse,
    onSuccess: () => {
      runInBackground(queryClient.invalidateQueries({
        queryKey: allCannedResponsesQueryKey,
      }))
      toast.success('Template created')
    },
    onError: () => {
      toast.error('Failed to create template')
    },
  })
}

export function useUpdateCannedResponseMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateCannedResponse,
    onSuccess: () => {
      runInBackground(queryClient.invalidateQueries({
        queryKey: allCannedResponsesQueryKey,
      }))
      toast.success('Template updated')
    },
    onError: () => {
      toast.error('Failed to update template')
    },
  })
}

export function useDeleteCannedResponseMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteCannedResponse,
    onSuccess: (result) => {
      if (!result.success) return

      runInBackground(queryClient.invalidateQueries({
        queryKey: allCannedResponsesQueryKey,
      }))
      toast.success('Template deleted')
    },
    onError: () => {
      toast.error('Failed to delete template')
    },
  })
}
