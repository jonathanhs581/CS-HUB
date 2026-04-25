import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'

import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { RealtimeProvider } from '@/features/realtime/providers/RealtimeProvider'
import { queryClient } from '@/lib/query-client'

import { ClerkAppProvider } from './ClerkAppProvider'

type AppProvidersProps = {
  children: ReactNode
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ClerkAppProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        disableTransitionOnChange
        enableSystem={false}
        forcedTheme="dark"
      >
        <QueryClientProvider client={queryClient}>
          <RealtimeProvider>
            <TooltipProvider delay={150}>{children}</TooltipProvider>
          </RealtimeProvider>
          <Toaster position="top-right" richColors />
        </QueryClientProvider>
      </ThemeProvider>
    </ClerkAppProvider>
  )
}
