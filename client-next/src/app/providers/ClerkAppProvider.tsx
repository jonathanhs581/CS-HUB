import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { ClerkProvider, useAuth as useClerkAuth } from '@clerk/clerk-react'
import { AlertCircleIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { CLERK_PUBLISHABLE_KEY } from '@/config/env'
import { setAccessTokenGetter } from '@/lib/api-client'

type ClerkAppProviderProps = {
  children: ReactNode
}

const KEEPALIVE_INTERVAL_MS = 5 * 60 * 1000

function ClerkTokenBridge() {
  const { getToken, isSignedIn, signOut } = useClerkAuth()
  const getTokenRef = useRef(getToken)
  getTokenRef.current = getToken

  const refreshSessionToken = useCallback(async () => {
    if (!document.hidden) {
      try {
        await getTokenRef.current()
      } catch {}
    }
  }, [])

  useEffect(() => {
    if (!isSignedIn) {
      setAccessTokenGetter(null)

      return
    }

    setAccessTokenGetter(async () => {
      const token = await getToken()

      return token ?? null
    })

    return () => {
      setAccessTokenGetter(null)
    }
  }, [getToken, isSignedIn])

  useEffect(() => {
    if (!isSignedIn) return

    function handleUnauthorized() {
      runInBackground(signOut())
    }

    window.addEventListener('api:unauthorized', handleUnauthorized)

    return () => {
      window.removeEventListener('api:unauthorized', handleUnauthorized)
    }
  }, [isSignedIn, signOut])

  useEffect(() => {
    if (!isSignedIn) return

    const intervalId = window.setInterval(
      refreshSessionToken,
      KEEPALIVE_INTERVAL_MS
    )

    function handleVisibilityChange() {
      if (!document.hidden) {
        runInBackground(refreshSessionToken())
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isSignedIn, refreshSessionToken])

  return null
}

function runInBackground(promise: Promise<unknown>) {
  promise.catch(() => {})
}

function ClerkConfigurationScreen() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <section className="grid w-full max-w-lg gap-6 rounded-lg border border-border bg-card p-8 shadow-sm">
        <div className="flex size-12 items-center justify-center rounded-lg border border-destructive/30 bg-destructive/10 text-destructive">
          <AlertCircleIcon className="size-5" />
        </div>

        <div className="grid gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Configuration
          </p>
          <h1 className="text-2xl font-semibold text-balance">
            Clerk publishable key is missing
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> before running CS HUB.
            Authenticated routes cannot render without it.
          </p>
        </div>

        <div className="flex gap-3">
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </section>
    </main>
  )
}

export function ClerkAppProvider({ children }: ClerkAppProviderProps) {
  if (!CLERK_PUBLISHABLE_KEY) {
    return <ClerkConfigurationScreen />
  }

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY}>
      <ClerkTokenBridge />
      {children}
    </ClerkProvider>
  )
}
