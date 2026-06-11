import type { ComponentType } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  BookOpenTextIcon,
  ChartColumnIcon,
  ChevronsUpDownIcon,
  CogIcon,
  GaugeIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MessageSquareIcon,
  MoonIcon,
  ShieldCheckIcon,
  SunIcon,
  UsersIcon,
  type LucideProps,
} from 'lucide-react'
import { useTheme } from 'next-themes'

import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAppAuth } from '@/features/auth/hooks/useAppAuth'
import type { AppRole } from '@/features/auth/types'
import { runInBackground } from '@/lib/async'

type AppSidebarIcon = ComponentType<LucideProps>

export type AppNavItem = {
  icon: AppSidebarIcon
  label: string
  roles?: AppRole[]
  to: string
}

export const appNavItems: AppNavItem[] = [
  { icon: LayoutDashboardIcon, label: 'Dashboard', to: '/' },
  {
    icon: BookOpenTextIcon,
    label: 'Responses',
    roles: ['super_admin', 'supervisor'],
    to: '/canned-responses',
  },
  {
    icon: UsersIcon,
    label: 'Users',
    roles: ['super_admin'],
    to: '/users',
  },
  {
    icon: ShieldCheckIcon,
    label: 'Audit',
    roles: ['super_admin'],
    to: '/audit-logs',
  },
  {
    icon: CogIcon,
    label: 'Settings',
    roles: ['super_admin'],
    to: '/settings',
  },
  {
    icon: ChartColumnIcon,
    label: 'Monitoring',
    roles: ['super_admin', 'supervisor'],
    to: '/monitoring',
  },
  {
    icon: GaugeIcon,
    label: 'Executive',
    roles: ['super_admin', 'supervisor'],
    to: '/executive-dashboard',
  },
]

export function canViewAppNavItem(item: AppNavItem, role: AppRole | undefined) {
  if (!item.roles) return true
  if (!role) return false

  return item.roles.includes(role)
}

export function getAppNavLabel(pathname: string) {
  const exactMatch = appNavItems.find((item) => item.to === pathname)
  if (exactMatch) return exactMatch.label

  return 'Dashboard'
}

export function AppSidebar() {
  const { logout, user } = useAppAuth()
  const { isMobile } = useSidebar()
  const { resolvedTheme, setTheme } = useTheme()
  const location = useLocation()
  const visibleNavItems = appNavItems.filter((item) =>
    canViewAppNavItem(item, user?.role),
  )

  function handleLogout() {
    runInBackground(logout())
  }

  function handleToggleTheme() {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip="CS HUB">
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <MessageSquareIcon className="size-4" />
              </span>
              <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">CS HUB</span>
                <span className="truncate text-xs">Operations console</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarMenu>
            {visibleNavItems.map((item) => {
              const ItemIcon = item.icon

              return (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    isActive={location.pathname === item.to}
                    render={<NavLink to={item.to} />}
                    tooltip={item.label}
                  >
                    <ItemIcon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    size="lg"
                    className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
                  />
                }
              >
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
                  {(user?.name || 'U').charAt(0).toUpperCase()}
                </span>
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user?.name ?? 'User'}</span>
                  <span className="truncate text-xs">
                    <Badge
                      variant={
                        user?.role === 'super_admin'
                          ? 'destructive'
                          : user?.role === 'supervisor'
                            ? 'default'
                            : 'secondary'
                      }
                      className="h-4 px-1 py-0 text-[10px] leading-none"
                    >
                      {user?.role ?? 'loading'}
                    </Badge>
                  </span>
                </span>
                <ChevronsUpDownIcon className="ml-auto size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? 'bottom' : 'right'}
                className="w-(--sidebar-width) min-w-56 rounded-lg"
                align="end"
                sideOffset={12}
              >
                <div className="flex items-center gap-2 p-2">
                  <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
                    {(user?.name || 'U').charAt(0).toUpperCase()}
                  </span>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{user?.name ?? 'User'}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user?.email ?? ''}
                    </span>
                  </div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleToggleTheme} className="cursor-pointer">
                  {resolvedTheme === 'dark' ? (
                    <SunIcon className="mr-2 size-4" />
                  ) : (
                    <MoonIcon className="mr-2 size-4" />
                  )}
                  <span>{resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
                  <LogOutIcon className="mr-2 size-4" />
                  <span>Logout</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
