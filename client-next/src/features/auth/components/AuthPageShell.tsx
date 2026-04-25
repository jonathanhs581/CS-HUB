import type { ReactNode } from 'react'
import { LockKeyholeIcon, ShieldCheckIcon, WorkflowIcon } from 'lucide-react'

type AuthPageShellProps = {
  eyebrow: string
  title: string
  description: string
  children: ReactNode
}

const authSignals = [
  {
    icon: <LockKeyholeIcon className="size-4" />,
    label: 'Clerk identity',
  },
  {
    icon: <ShieldCheckIcon className="size-4" />,
    label: 'Role-gated access',
  },
  {
    icon: <WorkflowIcon className="size-4" />,
    label: 'Same backend contract',
  },
]

export function AuthPageShell({
  eyebrow,
  title,
  description,
  children,
}: AuthPageShellProps) {
  return (
    <main className="grid min-h-svh bg-background text-foreground lg:grid-cols-[minmax(0,1fr)_560px]">
      <section className="relative hidden overflow-hidden border-r border-border bg-card/35 lg:flex">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.04),transparent_50%),radial-gradient(circle_at_top_left,rgba(255,255,255,0.08),transparent_38%)]" />
        <div className="relative flex w-full flex-col justify-between p-10 xl:p-14">
          <div className="grid gap-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Power AI
            </p>
            <div className="grid gap-3">
              <h1 className="max-w-xl text-4xl font-semibold leading-tight text-balance">
                Clean migration path for the existing operations client.
              </h1>
              <p className="max-w-lg text-sm leading-6 text-muted-foreground">
                This app keeps the current backend and authentication model,
                while the client architecture moves to typed services, query
                caching, and smaller feature boundaries.
              </p>
            </div>
          </div>

          <div className="grid gap-3">
            {authSignals.map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-3 border border-border/70 bg-background/70 px-4 py-3 text-sm"
              >
                <span className="text-muted-foreground">{item.icon}</span>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="grid w-full max-w-md gap-6">
          <div className="grid gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {eyebrow}
            </p>
            <h2 className="text-3xl font-semibold text-balance">{title}</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          </div>

          {children}
        </div>
      </section>
    </main>
  )
}
