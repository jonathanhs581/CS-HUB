import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import {
  BellIcon,
  BellOffIcon,
  ChartColumnIcon,
  CogIcon,
  GaugeIcon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
  UsersIcon,
} from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useUpdateCurrentUserStatusMutation } from '@/features/auth/mutations'
import type { AppRole, AppUserStatus } from '@/features/auth/types'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { runInBackground } from '@/lib/async'
import { usePreferencesStore } from '@/stores/preferences.store'
import { cn } from '@/lib/utils'

type AppShellProps = {
  sidebar: ReactNode
  contacts: ReactNode
  conversation: ReactNode
}

type NavItem = {
  icon: ReactNode
  label: string
  roles?: AppRole[]
  to: string
}

const navItems: NavItem[] = [
  { icon: <LayoutDashboardIcon className="size-4" />, label: 'Dashboard', to: '/' },
  {
    icon: <UsersIcon className="size-4" />,
    label: 'Users',
    roles: ['super_admin'],
    to: '/users',
  },
  {
    icon: <ShieldCheckIcon className="size-4" />,
    label: 'Audit',
    roles: ['super_admin'],
    to: '/audit-logs',
  },
  {
    icon: <CogIcon className="size-4" />,
    label: 'Settings',
    roles: ['super_admin'],
    to: '/settings',
  },
  {
    icon: <ChartColumnIcon className="size-4" />,
    label: 'Monitoring',
    roles: ['super_admin', 'supervisor'],
    to: '/monitoring',
  },
  {
    icon: <GaugeIcon className="size-4" />,
    label: 'Executive',
    roles: ['super_admin', 'supervisor'],
    to: '/executive-dashboard',
  },
]

const statusOptions: AppUserStatus[] = [
  'online',
  'away',
  'lunch',
  'dinner',
  'offline',
]

function canViewNavItem(item: NavItem, role: AppRole | undefined) {
  if (!item.roles) return true
  if (!role) return false

  return item.roles.includes(role)
}

export function AppShell({ sidebar, contacts, conversation }: AppShellProps) {
  const { user } = useAppAuth()
  const notificationsEnabled = usePreferencesStore(
    (state) => state.notificationsEnabled,
  )
  const toggleNotifications = usePreferencesStore(
    (state) => state.toggleNotifications,
  )
  const updateStatusMutation = useUpdateCurrentUserStatusMutation()
  const visibleNavItems = navItems.filter((item) =>
    canViewNavItem(item, user?.role),
  )

  function handleToggleNotifications() {
    if (
      !notificationsEnabled &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      runInBackground(Notification.requestPermission())
    }

    toggleNotifications()
  }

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
            {visibleNavItems.map((item) => (
              <NavLink
                className={({ isActive }) =>
                  cn(
                    buttonVariants({
                      size: 'sm',
                      variant: isActive ? 'secondary' : 'ghost',
                    }),
                  )
                }
                key={item.to}
                to={item.to}
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'agent' ? (
              <Select
                disabled={updateStatusMutation.isPending}
                onValueChange={(value) => {
                  if (!value) return
                  updateStatusMutation.mutate({
                    status: value as AppUserStatus,
                  })
                }}
                value={user.status}
              >
                <SelectTrigger className="hidden min-w-28 sm:flex" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button
              onClick={handleToggleNotifications}
              size="icon-sm"
              type="button"
              variant={notificationsEnabled ? 'secondary' : 'ghost'}
            >
              {notificationsEnabled ? (
                <BellIcon className="size-4" />
              ) : (
                <BellOffIcon className="size-4" />
              )}
            </Button>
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

type AppShellSectionProps = {
  title: string
  eyebrow?: string
  children: ReactNode
}

export function AppShellSection({
  title,
  eyebrow,
  children,
}: AppShellSectionProps) {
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
