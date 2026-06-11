# Client Auth And RBAC

This document explains how authentication and authorization work in `client-next`.

The client uses two checks:

1. **Authentication:** Clerk tells us whether the user is signed in.
2. **Authorization:** the backend tells us what app role the user has.

The client uses those answers to show the right pages. The backend still needs to enforce permissions too.

## The Whole Flow

```mermaid
sequenceDiagram
  actor User
  participant Client as client-next
  participant Clerk
  participant API as Backend

  User->>Client: Opens a protected page
  Client->>Clerk: Check Clerk session

  alt Not signed in
    Client-->>User: Redirect to /login
  else Signed in
    Client->>Clerk: getToken()
    Clerk-->>Client: Clerk token
    Client->>API: GET /auth/me
    API-->>Client: App user + role
    Client-->>User: Render page if role is allowed
  end
```

## Step 1: Clerk Wraps The App

File: `src/app/providers/ClerkAppProvider.tsx`

```tsx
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
```

What this does:

- If `VITE_CLERK_PUBLISHABLE_KEY` is missing, the app shows a configuration screen.
- If the key exists, the app is wrapped in Clerk.
- `ClerkTokenBridge` runs inside Clerk so it can read Clerk auth state.

This is the root of browser-side authentication.

## Step 2: Clerk Token Is Connected To Axios

File: `src/app/providers/ClerkAppProvider.tsx`

```tsx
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
```

Why this exists:

- Clerk token access comes from React hooks.
- Axios services are plain functions, not React components.
- This bridge lets plain service functions still send Clerk auth tokens.

When the user signs in, we register a token getter. When the user signs out, we clear it.

File: `src/lib/api-client.ts`

```ts
apiClient.interceptors.request.use(async (config) => {
  const headers = AxiosHeaders.from(config.headers)
  const accessToken = accessTokenGetter ? await accessTokenGetter() : null

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  config.headers = headers
  return config
})
```

What this does:

- Before each API request, Axios asks for the latest Clerk token.
- If a token exists, Axios adds `Authorization: Bearer <token>`.
- Every feature service can simply call `apiClient.get(...)` or `apiClient.post(...)`.

This is how the backend knows which Clerk user is making the request.

## Step 3: The App Loads The Backend User

Clerk only proves identity. It does not decide app permissions.

After Clerk says the user is signed in, the client asks the backend for the local app user.

File: `src/features/auth/services.ts`

```ts
export async function getCurrentUser(): Promise<AppUser> {
  for (let attempt = 0; attempt < MAX_AUTH_RETRIES; attempt += 1) {
    try {
      const response = await apiClient.get<AppUser>('/auth/me')
      return response.data
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 429) {
        const retryAfterHeader = Number(error.response.headers?.['retry-after'])
        const retryDelayMs = Number.isFinite(retryAfterHeader)
          ? retryAfterHeader * 1000
          : AUTH_RETRY_DELAY_MS

        if (attempt < MAX_AUTH_RETRIES - 1) {
          await sleep(retryDelayMs)
          continue
        }
      }

      throw error
    }
  }

  throw new Error('Unable to load the current user')
}
```

What this does:

- Calls `GET /auth/me`.
- The request includes the Clerk bearer token because Axios adds it.
- The backend returns the app user, including `role` and `status`.
- If the backend rate-limits with `429`, the client retries up to 3 times.

The returned user shape is:

```ts
export type AppUser = {
  id: string
  clerkUserId: string
  name: string
  email: string
  role: AppRole
  status: AppUserStatus
}
```

The important field for RBAC is `role`.

## Step 4: TanStack Query Caches `/auth/me`

File: `src/features/auth/queries.ts`

```ts
export const currentUserQueryKey = ['auth', 'me'] as const

export function useCurrentUserQuery() {
  const { isLoaded, isSignedIn } = useClerkAuth()
  const { isLoaded: isUserLoaded } = useUser()

  return useQuery({
    enabled: isLoaded && isUserLoaded && isSignedIn,
    queryFn: getCurrentUser,
    queryKey: currentUserQueryKey,
  })
}
```

What this does:

- The query is disabled until Clerk is ready and signed in.
- Once enabled, it calls `getCurrentUser`.
- The result is cached under `['auth', 'me']`.

This avoids each component manually calling `/auth/me`.

## Step 5: `useAppAuth` Combines Clerk And Backend Auth

File: `src/features/auth/hooks/useAppAuth.ts`

```ts
export function useAppAuth() {
  const clerkAuth = useClerkAuth()
  const clerk = useClerk()
  const { isLoaded: isUserLoaded, user: clerkUser } = useUser()
  const userQuery = useCurrentUserQuery()

  const isSignedIn = Boolean(clerkAuth.isSignedIn)
  const isClerkReady = clerkAuth.isLoaded && isUserLoaded
  const user = isSignedIn ? userQuery.data ?? null : null
  const isInitialUserLoad = userQuery.isPending
  const isRefreshingMissingUser = userQuery.isFetching && !userQuery.data
  const isBackendUserLoading =
    isSignedIn && (isInitialUserLoad || isRefreshingMissingUser)
  const isLoading = !isClerkReady || isBackendUserLoading

  return {
    clerkUser,
    isLoading,
    isSignedIn,
    logout: () => clerk.signOut(),
    refetchUser: userQuery.refetch,
    user,
    userQuery,
  }
}
```

What this gives the rest of the app:

- `isSignedIn`: Clerk says the user has a session.
- `user`: backend app user with role.
- `isLoading`: true while Clerk or `/auth/me` is still loading.
- `logout`: signs out through Clerk.
- `refetchUser`: retries the backend account lookup.

The loading state is intentionally split into named variables. This keeps the logic readable:

- `isClerkReady`: Clerk has finished loading.
- `isInitialUserLoad`: `/auth/me` is loading for the first time.
- `isRefreshingMissingUser`: the query is fetching and there is no cached user yet.
- `isBackendUserLoading`: the user is signed in, but the backend account is not ready.

This hook is the main auth API for client components.

## Step 6: Routes Are Protected

File: `src/features/auth/components/ProtectedRoute.tsx`

```tsx
if (!isSignedIn) {
  return <Navigate to="/login" replace />
}
```

If Clerk says the user is not signed in, protected routes send them to `/login`.

```tsx
if (user?.role === 'unset') {
  return (
    <AuthStatusScreen
      actionLabel="Logout"
      description="Your Clerk account exists, but access is still pending approval from an administrator."
      eyebrow="Authentication"
      icon={Clock3Icon}
      onAction={() => {
        runInBackground(logout())
      }}
      title="Waiting for approval"
    />
  )
}
```

If the backend user exists but has `role: 'unset'`, the user is signed in but not approved.

They cannot enter the app yet.

```tsx
if (allowedRoles && user && !allowedRoles.includes(user.role)) {
  return <Navigate to="/" replace />
}
```

If a route has role requirements and the user role is not included, the user is redirected to `/`.

The route guard is the main client-side RBAC gate.

## Protected Route Decision Tree

```mermaid
flowchart TD
  A[Open protected route] --> B{Still loading Clerk or /auth/me?}
  B -- Yes --> C[Show loading screen]
  C --> D{Loading longer than 5s?}
  D -- Yes --> E[Show sync timeout screen]
  D -- No --> C

  B -- No --> F{Signed in?}
  F -- No --> G[Redirect to /login]
  F -- Yes --> H{/auth/me failed?}

  H -- Yes --> I[Show retry screen]
  H -- No --> J{Role is unset?}

  J -- Yes --> K[Show waiting approval screen]
  J -- No --> L{Route has allowed roles?}

  L -- No --> M[Render page]
  L -- Yes --> N{User role is allowed?}
  N -- Yes --> M
  N -- No --> O[Redirect to /]
```

## RBAC Roles

| Role | Meaning | Access |
| --- | --- | --- |
| `unset` | User signed in with Clerk, but has not been approved in the app. | Blocked from protected app pages. |
| `agent` | Support agent. | Main dashboard and assigned chat work. |
| `supervisor` | Operations supervisor. | Monitoring, executive dashboard, canned responses, dashboard. |
| `super_admin` | Full admin. | All current client-next routes. |

## Route Permissions

File: `src/app/router.tsx`

```tsx
<Route element={<ProtectedRoute />}>
  <Route path="/" element={<DashboardRoute />} />
  <Route path="/dashboard" element={<Navigate to="/" replace />} />
</Route>
```

No `allowedRoles` means any approved role can open the route.

```tsx
<Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
  <Route path="/audit-logs" element={<AuditLogsRoute />} />
  <Route path="/users" element={<UsersRoute />} />
  <Route path="/settings" element={<SettingsRoute />} />
</Route>
```

Only `super_admin` can open admin pages.

```tsx
<Route
  element={<ProtectedRoute allowedRoles={['super_admin', 'supervisor']} />}
>
  <Route path="/canned-responses" element={<CannedResponsesRoute />} />
  <Route path="/executive-dashboard" element={<ExecutiveDashboardRoute />} />
  <Route path="/monitoring" element={<MonitoringRoute />} />
</Route>
```

`super_admin` and `supervisor` can open operations/reporting pages.

| Route | Allowed Roles |
| --- | --- |
| `/` | `agent`, `supervisor`, `super_admin` |
| `/users` | `super_admin` |
| `/audit-logs` | `super_admin` |
| `/settings` | `super_admin` |
| `/monitoring` | `supervisor`, `super_admin` |
| `/executive-dashboard` | `supervisor`, `super_admin` |
| `/canned-responses` | `supervisor`, `super_admin` |

## Capability Matrix

| Capability | `unset` | `agent` | `supervisor` | `super_admin` |
| --- | --- | --- | --- | --- |
| Sign in with Clerk | Yes | Yes | Yes | Yes |
| Enter the app | No | Yes | Yes | Yes |
| Main dashboard | No | Yes | Yes | Yes |
| Change own status | No | Yes | No | No |
| Monitoring | No | No | Yes | Yes |
| Executive dashboard | No | No | Yes | Yes |
| Canned responses | No | No | Yes | Yes |
| Users | No | No | No | Yes |
| Audit logs | No | No | No | Yes |
| Settings | No | No | No | Yes |

## Navigation Is Also Role-Aware

File: `src/components/layout/AppShell.tsx`

```ts
const navItems: NavItem[] = [
  { icon: <LayoutDashboardIcon className="size-4" />, label: 'Dashboard', to: '/' },
  {
    icon: <UsersIcon className="size-4" />,
    label: 'Users',
    roles: ['super_admin'],
    to: '/users',
  },
  {
    icon: <ChartColumnIcon className="size-4" />,
    label: 'Monitoring',
    roles: ['super_admin', 'supervisor'],
    to: '/monitoring',
  },
]
```

Each nav item can define roles.

```ts
function canViewNavItem(item: NavItem, role: AppRole | undefined) {
  if (!item.roles) return true
  if (!role) return false

  return item.roles.includes(role)
}
```

What this does:

- If a nav item has no roles, everyone approved can see it.
- If it has roles, the current user role must be included.
- If the user has no role yet, role-based links are hidden.

This is only for UI clarity. Direct URL access is still checked by `ProtectedRoute`.

## Agent Status Control

File: `src/components/layout/AppShell.tsx`

```tsx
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
    ...
  </Select>
) : null}
```

Only agents see the status selector.

This lets agents set statuses like `online`, `away`, `lunch`, `dinner`, or `offline`.

## Public Routes

File: `src/features/auth/components/PublicRoute.tsx`

```tsx
if (isSignedIn) {
  return <Navigate to="/" replace />
}

return <Outlet />
```

Public routes are for `/login` and `/sign-up`.

If a user is already signed in, they are sent back to the app.

## How This Matches The Old Client

The old client also used:

- Clerk for sign-in/sign-up.
- `/auth/me` to load the backend app user.
- `role: 'unset'` as a pending approval state.
- `ProtectedRoute` with optional `allowedRoles`.
- `super_admin` and `supervisor` for monitoring and executive dashboard.

One difference:

| Area | Old Client | client-next |
| --- | --- | --- |
| `/canned-responses` | Route was available to any signed-in user, but the page only loaded/manage data for `super_admin` or `supervisor`. | Route itself is restricted to `super_admin` and `supervisor`. |

The new behavior is stricter and simpler.

## Practical Rules For New Pages

When adding a page:

1. Put the route in `src/app/router.tsx`.
2. Wrap it with `ProtectedRoute`.
3. Add `allowedRoles` if not every approved user should access it.
4. Use `useAppAuth()` if the component needs the current user.
5. Use `apiClient` in services so the Clerk token is sent automatically.
6. Do not rely on hidden buttons as security. The backend must still enforce the rule.

Example:

```tsx
<Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
  <Route path="/admin-only-page" element={<AdminOnlyRoute />} />
</Route>
```

That page will only render for `super_admin`.
