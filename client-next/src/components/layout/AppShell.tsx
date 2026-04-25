import type { ReactNode } from 'react'
import {
  BellIcon,
  ChartColumnIcon,
  CogIcon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
  UsersIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

type AppShellProps = {
  sidebar: ReactNode
  contacts: ReactNode
  conversation: ReactNode
}

type NavItem = {
  icon: ReactNode
  label: string
}

const navItems: NavItem[] = [
  { icon: <LayoutDashboardIcon className="size-4" />, label: 'Dashboard' },
  { icon: <UsersIcon className="size-4" />, label: 'Users' },
  { icon: <ShieldCheckIcon className="size-4" />, label: 'Audit' },
  { icon: <CogIcon className="size-4" />, label: 'Settings' },
  { icon: <ChartColumnIcon className="size-4" />, label: 'Monitoring' },
]

export function AppShell({ sidebar, contacts, conversation }: AppShellProps) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <MessageSquareIcon className="size-4" />
            </div>
            <div className="grid gap-0.5">
              <span className="text-sm font-semibold">Power AI</span>
              <span className="text-xs text-muted-foreground">
                Migration client
              </span>
            </div>
          </div>

          <div className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <Button
                key={item.label}
                disabled
                size="sm"
                variant={item.label === 'Dashboard' ? 'secondary' : 'ghost'}
              >
                {item.icon}
                {item.label}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button disabled size="icon-sm" variant="ghost">
              <BellIcon className="size-4" />
            </Button>
            <Badge variant="outline">Phase 1</Badge>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] lg:min-h-[calc(100svh-57px)] lg:grid-cols-[320px_380px_minmax(0,1fr)]">
        <aside className="border-b border-border bg-card/50 lg:border-r lg:border-b-0">
          {sidebar}
        </aside>

        <section className="border-b border-border bg-background lg:border-r lg:border-b-0">
          {contacts}
        </section>

        <main className="bg-muted/20">{conversation}</main>
      </div>
    </div>
  )
}

export function AppShellSection({
  title,
  eyebrow,
  children,
}: {
  title: string
  eyebrow?: string
  children: ReactNode
}) {
  return (
    <section className="flex h-full flex-col">
      <div className="grid gap-1 px-4 py-4 sm:px-5">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <Separator />
      <div className="flex-1">{children}</div>
    </section>
  )
}
