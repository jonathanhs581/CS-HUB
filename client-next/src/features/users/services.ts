import { apiClient } from '@/lib/api-client'

import type { Agent, UpsertUserInput, User } from './types'

export async function listUsers(): Promise<User[]> {
  const response = await apiClient.get<User[]>('/users')

  return Array.isArray(response.data) ? response.data : []
}

export async function listAgents(): Promise<Agent[]> {
  const response = await apiClient.get<Agent[]>('/users/agents')

  return Array.isArray(response.data) ? response.data : []
}

export async function inviteUser(input: UpsertUserInput): Promise<{
  invitationId: string
  success: true
  user: User
}> {
  const response = await apiClient.post<{
    invitationId: string
    success: true
    user: User
  }>('/users', input)

  return response.data
}

export async function updateUser({
  id,
  input,
}: {
  id: string
  input: UpsertUserInput
}): Promise<User> {
  const response = await apiClient.patch<User>(`/users/${id}`, input)

  return response.data
}

export async function deleteUser({ id }: { id: string }) {
  const response = await apiClient.delete<{ success: true }>(`/users/${id}`)

  return response.data
}
