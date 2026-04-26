import { useQuery } from '@tanstack/react-query'

import { listAgents, listUsers } from './services'

export const usersQueryKey = ['users'] as const
export const agentsQueryKey = ['users', 'agents'] as const

export function useUsersQuery() {
  return useQuery({
    queryFn: listUsers,
    queryKey: usersQueryKey,
  })
}

export function useAgentsQuery() {
  return useQuery({
    queryFn: listAgents,
    queryKey: agentsQueryKey,
  })
}
