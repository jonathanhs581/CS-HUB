import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { BellIcon, BellOffIcon, WifiOffIcon } from 'lucide-react'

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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import { useUpdateCurrentUserStatusMutation } from '@/features/auth/mutations'
import type { AppUserStatus } from '@/features/auth/types'
import { formatStatusDuration, statusLabels } from '@/features/auth/utils'
import { useRealtime } from '@/features/realtime/providers/RealtimeProvider'
import { runInBackground } from '@/lib/async'
import { cn } from '@/lib/utils'
import { usePreferencesStore } from '@/stores/preferences.store'

type AppShellProps = {
  children?: ReactNode
}

type AppWorkspaceGridProps = {
  sidebar: ReactNode
  contacts: ReactNode
  conversation: ReactNode
}

export type WorkspaceTab = 'sidebar' | 'contacts' | 'conversation'

export type WorkspaceContextType = {
  activeTab: WorkspaceTab
  setActiveTab: (tab: WorkspaceTab) => void
}

export const WorkspaceContext = createContext<WorkspaceContextType | null>(null)

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used within AppWorkspaceGrid')
  return ctx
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

const sidebarOpenStorageKey = 'power-ai-sidebar-open'

const statusToneClasses: Record<AppUserStatus, string> = {
  away: 'bg-amber-500',
  dinner: 'bg-violet-500',
  lunch: 'bg-orange-500',
  offline: 'bg-muted-foreground',
  online: 'bg-primary',
}

const statusBgClasses: Record<AppUserStatus, string> = {
  away: 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  dinner: 'border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-400',
  lunch: 'border-orange-500/20 bg-orange-500/10 text-orange-700 dark:text-orange-400',
  offline: 'border-border bg-muted/50 text-muted-foreground',
  online: 'border-primary/20 bg-primary/10 text-primary',
}

function getInitialSidebarOpen() {
  if (typeof window === 'undefined') return false

  return window.localStorage.getItem(sidebarOpenStorageKey) === 'true'
}

export function AppShell({ children }: AppShellProps) {
  const { user } = useAppAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(getInitialSidebarOpen)
  const [statusNowMs, setStatusNowMs] = useState(() => Date.now())
  const { isConnected } = useRealtime()
  const [showDisconnectBanner, setShowDisconnectBanner] = useState(false)
  const notificationsEnabled = usePreferencesStore(
    (state) => state.notificationsEnabled,
  )
  const toggleNotifications = usePreferencesStore(
    (state) => state.toggleNotifications,
  )
  const updateStatusMutation = useUpdateCurrentUserStatusMutation()
  const pageLabel = getAppNavLabel(location.pathname)
  const content = children ?? <Outlet />
  const statusChangedAt = user?.statusChangedAt ?? null
  const statusDuration = formatStatusDuration(statusChangedAt, statusNowMs)

  useEffect(() => {
    if (!statusChangedAt) return

    const timer = window.setInterval(() => {
      setStatusNowMs(Date.now())
    }, 30000)

    return () => {
      window.clearInterval(timer)
    }
  }, [statusChangedAt])

  useEffect(() => {
    if (isConnected) {
      setShowDisconnectBanner(false)
      return
    }

    const timer = window.setTimeout(() => setShowDisconnectBanner(true), 2000)
    return () => window.clearTimeout(timer)
  }, [isConnected])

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

  function handleSidebarOpenChange(open: boolean) {
    setSidebarOpen(open)
    window.localStorage.setItem(sidebarOpenStorageKey, String(open))
  }

  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={handleSidebarOpenChange}>
      <AppSidebar />
      <SidebarInset className="min-w-0 h-svh overflow-hidden flex flex-col">
        {showDisconnectBanner && (
          <div className="flex items-center justify-center gap-2 bg-amber-500/10 px-4 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
            <WifiOffIcon className="size-3.5" />
            Connection lost. Reconnecting...
          </div>
        )}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <div className="mr-2 h-4 w-px shrink-0 bg-border self-center" />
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
              <div
                className={cn(
                  'flex items-center gap-2 rounded-md border px-2 py-1 transition-colors',
                  statusBgClasses[user.status],
                )}
              >
                <span
                  className={cn(
                    'size-2 rounded-full',
                    statusToneClasses[user.status],
                  )}
                />
                <Select
                  disabled={updateStatusMutation.isPending}
                  onValueChange={handleStatusChange}
                  value={user.status}
                >
                  <SelectTrigger
                    className="h-7 min-w-24 border-0 bg-transparent px-0 shadow-none hover:bg-transparent focus-visible:ring-0 dark:bg-transparent dark:hover:bg-transparent"
                    size="sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((status) => (
                      <SelectItem key={status} value={status}>
                        {statusLabels[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {statusDuration ? (
                  <span className="hidden border-l border-current/20 pl-2 text-xs opacity-80 tabular-nums md:inline">
                    {statusDuration}
                  </span>
                ) : null}
              </div>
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
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('sidebar')

  return (
    <WorkspaceContext.Provider value={{ activeTab, setActiveTab }}>
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile Tabs Navigation (Hidden on lg+ screens) */}
        <div className="flex-none border-b border-border bg-background p-2 lg:hidden">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as WorkspaceTab)} className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="sidebar">Channels</TabsTrigger>
              <TabsTrigger value="contacts">Tickets</TabsTrigger>
              <TabsTrigger value="conversation">Chat</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Main Workspace Layout (Grid on Desktop, Single Column on Mobile) */}
        <div className="flex flex-1 overflow-hidden lg:grid lg:grid-cols-[280px_340px_minmax(0,1fr)] xl:grid-cols-[320px_380px_minmax(0,1fr)] xl:grid-rows-1">
          {/* Channels Panel (sidebar) */}
          <aside className={`${activeTab === 'sidebar' ? 'block' : 'hidden'} w-full shrink-0 border-r border-border bg-card/50 lg:block lg:w-auto lg:min-h-0 xl:border-b-0`}>
            {sidebar}
          </aside>

          {/* Tickets Panel (contacts) */}
          <section className={`${activeTab === 'contacts' ? 'block' : 'hidden'} w-full shrink-0 border-r border-border bg-background lg:block lg:w-auto lg:min-h-0 lg:border-r xl:border-r xl:border-b-0`}>
            {contacts}
          </section>

          {/* Chat Panel (conversation) */}
          <main className={`${activeTab === 'conversation' ? 'flex' : 'hidden'} min-h-0 w-full shrink-0 flex-col overflow-hidden bg-muted/20 lg:flex lg:w-auto xl:col-span-1`}>
            {conversation}
          </main>
        </div>
      </div>
    </WorkspaceContext.Provider>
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
