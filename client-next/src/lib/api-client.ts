import axios, { AxiosHeaders } from 'axios'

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

  // Clerk token is pulled lazily so Axios can stay outside React hooks.
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  // Let the browser set multipart boundaries for uploads.
  if (config.data instanceof FormData) {
    headers.delete('Content-Type')
  } else if (config.data !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  config.headers = headers

  return config
})
