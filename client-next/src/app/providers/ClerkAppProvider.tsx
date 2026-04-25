import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { ClerkProvider, useAuth as useClerkAuth } from '@clerk/clerk-react'
import { AlertCircleIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { CLERK_PUBLISHABLE_KEY } from '@/config/env'
import { setAccessTokenGetter } from '@/lib/api-client'

type ClerkAppProviderProps = {
  children: ReactNode
}

function ClerkTokenBridge() {
  const { getToken, isSignedIn } = useClerkAuth()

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

  return null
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
            Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> before running the new
            client. The migration app cannot render authenticated routes without
            it.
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
