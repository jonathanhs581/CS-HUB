import { CompassIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'

export function NotFoundRoute() {
  const navigate = useNavigate()

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <section className="grid w-full max-w-lg gap-6 rounded-lg border border-border bg-card p-8 shadow-sm">
        <div className="flex size-12 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
          <CompassIcon className="size-5" />
        </div>

        <div className="grid gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Routing
          </p>
          <h1 className="text-2xl font-semibold">Page not found</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            The route does not exist in the migration client yet.
          </p>
        </div>

        <div className="flex gap-3">
          <Button onClick={() => navigate('/')}>Return to dashboard</Button>
        </div>
      </section>
    </main>
  )
}
