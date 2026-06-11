import axios, { AxiosHeaders } from 'axios'
import { toast } from 'sonner'

import { API_URL } from '@/config/env'

type AccessTokenGetter = () => Promise<string | null>

let accessTokenGetter: AccessTokenGetter | null = null

export function setAccessTokenGetter(getter: AccessTokenGetter | null) {
  accessTokenGetter = getter
}

export const apiClient = axios.create({
  baseURL: API_URL,
})

apiClient.interceptors.request.use(async (config) => {
  const headers = AxiosHeaders.from(config.headers)
  const accessToken = accessTokenGetter ? await accessTokenGetter() : null

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  if (config.data instanceof FormData) {
    headers.delete('Content-Type')
  } else if (config.data !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  config.headers = headers

  return config
})

let hasNotified401 = false

apiClient.interceptors.response.use(
  (response) => {
    hasNotified401 = false
    return response
  },
  (error) => {
    if (error.response?.status === 401 && !hasNotified401) {
      hasNotified401 = true
      toast.error('Session expired', {
        description: 'Please sign in again to continue.',
      })

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('api:unauthorized'))
      }
    }
    return Promise.reject(error)
  }
)
