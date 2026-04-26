import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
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
      invalidateCannedResponses(queryClient)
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
      invalidateCannedResponses(queryClient)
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

      invalidateCannedResponses(queryClient)
      toast.success('Template deleted')
    },
    onError: () => {
      toast.error('Failed to delete template')
    },
  })
}

function invalidateCannedResponses(queryClient: QueryClient) {
  const cannedResponsesInvalidation = queryClient.invalidateQueries({
    queryKey: allCannedResponsesQueryKey,
  })

  runInBackground(cannedResponsesInvalidation)
}
