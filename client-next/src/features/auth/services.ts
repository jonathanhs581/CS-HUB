import { isAxiosError } from 'axios'

import { apiClient } from '@/lib/api-client'

import type { AppUser, AppUserStatus } from './types'

const MAX_AUTH_RETRIES = 3
const AUTH_RETRY_DELAY_MS = 1500

function sleep(durationMs: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, durationMs)
  })
}

export async function getCurrentUser(): Promise<AppUser> {
  for (let attempt = 0; attempt < MAX_AUTH_RETRIES; attempt += 1) {
    try {
      const response = await apiClient.get<AppUser>('/auth/me')

      return response.data
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 429) {
        const retryAfterHeader = Number(error.response.headers?.['retry-after'])
        const retryDelayMs = Number.isFinite(retryAfterHeader)
          ? retryAfterHeader * 1000
          : AUTH_RETRY_DELAY_MS

        if (attempt < MAX_AUTH_RETRIES - 1) {
          await sleep(retryDelayMs)
          continue
        }
      }

      throw error
    }
  }

  throw new Error('Unable to load the current user')
}

export async function updateCurrentUserStatus({
  status,
}: {
  status: AppUserStatus
}): Promise<AppUser> {
  const response = await apiClient.patch<AppUser>('/auth/status', { status })

  return response.data
}
