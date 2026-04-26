import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { runInBackground } from '@/lib/async'

import { deleteUser, inviteUser, updateUser } from './services'
import { usersQueryKey } from './queries'
import type { User } from './types'

export function useInviteUserMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: inviteUser,
    onSuccess: (result) => {
      if (!result.success) return

      const usersInvalidation = queryClient.invalidateQueries({
        queryKey: usersQueryKey,
      })

      runInBackground(usersInvalidation)
      toast.success(`Invitation sent to ${result.email}`)
    },
    onError: () => {
      toast.error('Failed to invite user')
    },
  })
}

export function useUpdateUserMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateUser,
    onSuccess: (updatedUser: User) => {
      queryClient.setQueryData<User[]>(usersQueryKey, (users) => {
        if (!users) return []

        return users.map((user) => {
          if (user.id !== updatedUser.id) return user

          return updatedUser
        })
      })
      toast.success(`${updatedUser.name} updated`)
    },
    onError: () => {
      toast.error('Failed to update user')
    },
  })
}

export function useDeleteUserMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteUser,
    onSuccess: (result, variables: { id: string }) => {
      if (!result.success) return

      queryClient.setQueryData<User[]>(usersQueryKey, (users) =>
        users?.filter((user) => user.id !== variables.id) ?? [],
      )
      toast.success('User deleted')
    },
    onError: () => {
      toast.error('Failed to delete user')
    },
  })
}
