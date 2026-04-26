import type { ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { BellIcon, BellOffIcon } from 'lucide-react'

import { AppSidebar, getAppNavLabel } from '@/components/layout/AppSidebar'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { useUpdateCurrentUserStatusMutation } from '@/features/auth/mutations'
import type { AppUserStatus } from '@/features/auth/types'
import { runInBackground } from '@/lib/async'
import { usePreferencesStore } from '@/stores/preferences.store'

type AppShellProps = {
  children?: ReactNode
}

type AppWorkspaceGridProps = {
  sidebar: ReactNode
  contacts: ReactNode
  conversation: ReactNode
}

type AppShellSectionProps = {
  title: string
  eyebrow?: string
  children: ReactNode
}

const statusOptions: AppUserStatus[] = [
  'online',
  'away',
  'lunch',
  'dinner',
  'offline',
]

export function AppShell({ children }: AppShellProps) {
  const { user } = useAppAuth()
  const location = useLocation()
  const notificationsEnabled = usePreferencesStore(
    (state) => state.notificationsEnabled,
  )
  const toggleNotifications = usePreferencesStore(
    (state) => state.toggleNotifications,
  )
  const updateStatusMutation = useUpdateCurrentUserStatusMutation()
  const pageLabel = getAppNavLabel(location.pathname)
  const content = children ?? <Outlet />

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

  function handleStatusChange(value: AppUserStatus | null) {
    if (!value) return

    updateStatusMutation.mutate({
      status: value,
    })
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 h-svh overflow-hidden">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator
              className="mr-2 data-[orientation=vertical]:h-4"
              orientation="vertical"
            />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbPage>{pageLabel}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'agent' ? (
              <Select
                disabled={updateStatusMutation.isPending}
                onValueChange={handleStatusChange}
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
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {content}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function AppWorkspaceGrid({
  sidebar,
  contacts,
  conversation,
}: AppWorkspaceGridProps) {
  return (
    <div className="flex flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:grid-rows-[minmax(0,40svh)_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[320px_380px_minmax(0,1fr)] xl:grid-rows-1">
      <aside className="w-[85vw] shrink-0 snap-start border-r border-border bg-card/50 sm:w-[320px] lg:w-auto lg:min-h-0 lg:border-b xl:border-b-0">
        {sidebar}
      </aside>

      <section className="w-[85vw] shrink-0 snap-start border-r border-border bg-background sm:w-[380px] lg:w-auto lg:min-h-0 lg:border-b lg:border-r-0 xl:border-r xl:border-b-0">
        {contacts}
      </section>

      <main className="flex min-h-0 w-[90vw] shrink-0 snap-start flex-col overflow-hidden bg-muted/20 sm:w-[600px] lg:col-span-2 lg:w-auto xl:col-span-1">
        {conversation}
      </main>
    </div>
  )
}

export function AppShellSection({
  title,
  eyebrow,
  children,
}: AppShellSectionProps) {
  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="grid gap-1 px-4 py-4 sm:px-5">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <Separator />
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </section>
  )
}
