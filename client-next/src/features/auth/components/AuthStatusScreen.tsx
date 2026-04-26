import type { LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type AuthStatusScreenProps = {
  icon: LucideIcon
  eyebrow: string
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  animateIcon?: boolean
  tone?: 'default' | 'danger'
}

export function AuthStatusScreen({
  icon: Icon,
  eyebrow,
  title,
  description,
  actionLabel,
  onAction,
  animateIcon = false,
  tone = 'default',
}: AuthStatusScreenProps) {
  const isDangerTone = tone === 'danger'

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-10 text-foreground">
      <section className="grid w-full max-w-lg gap-6 rounded-lg border border-border bg-card p-8 shadow-sm">
        <div
          className={cn(
            'flex size-12 items-center justify-center rounded-lg border',
            isDangerTone
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : 'border-border bg-card text-foreground',
          )}
        >
          <Icon className={cn('size-5', animateIcon && 'animate-spin')} />
        </div>

        <div className="grid gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {eyebrow}
          </p>
          <h1 className="text-2xl font-semibold text-balance">{title}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        </div>

        {actionLabel && onAction ? (
          <div className="flex gap-3">
            <Button
              onClick={onAction}
              variant={isDangerTone ? 'destructive' : 'default'}
            >
              {actionLabel}
            </Button>
          </div>
        ) : null}
      </section>
    </main>
  )
}
