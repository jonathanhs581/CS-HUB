# Client Authentication And RBAC

This document explains the client-side authentication and authorization system in `client-next`.

The short version:

- Clerk proves who the user is.
- The backend tells us what app role that user has.
- React Router blocks pages based on that role.
- Axios sends the Clerk token to the backend on every API request.
- The backend is still the final security boundary. Client-side RBAC is for user experience and early blocking.

## Main Concepts

| Term | Meaning | Where It Lives |
| --- | --- | --- |
| Clerk session | The browser-side identity session from Clerk. It answers "is this person signed in?" | `@clerk/clerk-react` |
| Clerk token | The bearer token sent to the backend so the backend can verify the user. | `src/app/providers/ClerkAppProvider.tsx` and `src/lib/api-client.ts` |
| Backend account | The app account returned by `/auth/me`. It includes app-specific fields like `role` and `status`. | `src/features/auth/services.ts` |
| App role | The local role used for RBAC: `unset`, `super_admin`, `supervisor`, or `agent`. | `src/features/auth/types.ts` |
| Protected route | A route wrapper that requires sign-in, backend account loading, and optional roles. | `src/features/auth/components/ProtectedRoute.tsx` |
| Public route | A route wrapper for login and sign-up screens. Signed-in users are redirected away. | `src/features/auth/components/PublicRoute.tsx` |

## Authentication Flow

The app does not trust only the Clerk browser session. After Clerk says the user is signed in, the client asks the backend for the local app account.

```mermaid
sequenceDiagram
  actor User
  participant Browser as client-next
  participant Clerk
  participant API as Backend API
  participant Query as TanStack Query

  User->>Browser: Opens app
  Browser->>Clerk: Load Clerk session
  Clerk-->>Browser: isLoaded + isSignedIn

  alt User is not signed in
    Browser-->>User: Redirect to /login
  else User is signed in
    Browser->>Clerk: getToken()
    Clerk-->>Browser: Clerk token
    Browser->>API: GET /auth/me with Authorization header
    API-->>Browser: Backend account with role/status
    Browser->>Query: Cache ['auth', 'me']
    Browser-->>User: Render allowed route
  end
```

## Provider Flow

Authentication is wired at the app-provider level.

```mermaid
flowchart TD
  Main[src/main.tsx] --> AppProviders[src/app/providers/AppProviders.tsx]
  AppProviders --> ClerkProvider[src/app/providers/ClerkAppProvider.tsx]
  ClerkProvider --> TokenBridge[ClerkTokenBridge]
  TokenBridge --> ApiClient[src/lib/api-client.ts]
  AppProviders --> QueryClient[TanStack Query Provider]
  QueryClient --> RealtimeProvider[RealtimeProvider]
  RealtimeProvider --> Router[src/app/router.tsx]
```

### What The Token Bridge Does

`ClerkTokenBridge` connects React-only Clerk hooks to the Axios client:

1. It reads `getToken()` from Clerk.
2. It registers an async token getter in `api-client.ts`.
3. Axios calls that getter before each request.
4. If a token exists, Axios adds `Authorization: Bearer <token>`.
5. If the user signs out, the token getter is cleared.

This keeps API services simple. Services call `apiClient`; they do not need to know about Clerk hooks.

## Route Protection Flow

Every protected page passes through `ProtectedRoute`.

```mermaid
flowchart TD
  Start[Route matched] --> Loading{Clerk or /auth/me loading?}
  Loading -- Yes --> Timeout{Loading over 5 seconds?}
  Timeout -- No --> LoadingScreen[Show loading screen]
  Timeout -- Yes --> TimeoutScreen[Show sync timeout + logout]

  Loading -- No --> SignedIn{Signed in?}
  SignedIn -- No --> Login[Redirect to /login]
  SignedIn -- Yes --> BackendError{Backend account error?}

  BackendError -- Yes --> RetryScreen[Show retry screen]
  BackendError -- No --> Pending{role is unset?}

  Pending -- Yes --> ApprovalScreen[Show waiting approval screen]
  Pending -- No --> RoleCheck{Route has allowedRoles?}

  RoleCheck -- No --> Render[Render route]
  RoleCheck -- Yes --> Allowed{User role included?}
  Allowed -- Yes --> Render
  Allowed -- No --> Home[Redirect to /]
```

## RBAC Roles

| Role | Meaning | Typical Access |
| --- | --- | --- |
| `unset` | Signed in through Clerk, but not approved in the app yet. | No protected app access. Shows waiting approval screen. |
| `agent` | Handles assigned conversations. | Main dashboard, own operational chat workflow. |
| `supervisor` | Oversees operations and monitoring. | Dashboard, monitoring, executive dashboard, canned responses. |
| `super_admin` | Full administrative role. | All current client-next routes. |

## Current Route Permissions

These permissions are defined in `src/app/router.tsx`.

| Route | Component | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `/login/*` | `LoginRoute` | Public only | Signed-in users redirect to `/`. |
| `/sign-up/*` | `SignUpRoute` | Public only | Used for invited users. Signed-in users redirect to `/`. |
| `/` | `DashboardRoute` | Any approved role | Main app workspace. |
| `/dashboard` | Redirect | Any approved role | Redirects to `/`. |
| `/users` | `UsersRoute` | `super_admin` | User management. |
| `/audit-logs` | `AuditLogsRoute` | `super_admin` | Audit trail. |
| `/settings` | `SettingsRoute` | `super_admin` | System settings and workload configuration. |
| `/monitoring` | `MonitoringRoute` | `super_admin`, `supervisor` | Operational monitoring. |
| `/executive-dashboard` | `ExecutiveDashboardRoute` | `super_admin`, `supervisor` | Reporting dashboard. |
| `/canned-responses` | `CannedResponsesRoute` | `super_admin`, `supervisor` | Client-next gates this at route level. |
| `*` | `NotFoundRoute` | Public fallback | Not a protected app page. |

### Difference From The Old Client

The old client mounted `/canned-responses` behind a generic protected route, then the page only loaded/manage data for `super_admin` or `supervisor`.

`client-next` blocks `/canned-responses` at the route level for everyone except `super_admin` and `supervisor`. That is stricter, but it matches who can actually manage canned responses.

## RBAC Matrix

| Capability | `unset` | `agent` | `supervisor` | `super_admin` |
| --- | --- | --- | --- | --- |
| Sign in through Clerk | Yes | Yes | Yes | Yes |
| Enter protected app | No | Yes | Yes | Yes |
| Use main dashboard | No | Yes | Yes | Yes |
| Change own status | No | Yes | No | No |
| View monitoring | No | No | Yes | Yes |
| View executive dashboard | No | No | Yes | Yes |
| Manage canned responses | No | No | Yes | Yes |
| Manage users | No | No | No | Yes |
| View audit logs | No | No | No | Yes |
| Manage settings | No | No | No | Yes |

## Navigation Visibility

The app shell uses the same role model to hide links the user cannot open.

```mermaid
flowchart LR
  UserRole[Current user role] --> Filter[Filter navItems]
  Filter --> Dashboard[Dashboard link]
  Filter --> AdminLinks[Users / Audit / Settings]
  Filter --> OpsLinks[Monitoring / Executive]

  AdminLinks -->|super_admin only| VisibleAdmin[Visible]
  OpsLinks -->|super_admin or supervisor| VisibleOps[Visible]
```

Navigation hiding is not the security layer. The route guard is still checked when a URL is opened directly.

## API Request Authentication

Every API service uses Axios through `src/lib/api-client.ts`.

```mermaid
sequenceDiagram
  participant Service as Feature service
  participant Axios as apiClient
  participant Bridge as Token getter
  participant Clerk
  participant API as Backend

  Service->>Axios: apiClient.get('/sessions')
  Axios->>Bridge: get access token
  Bridge->>Clerk: getToken()
  Clerk-->>Bridge: token
  Bridge-->>Axios: token
  Axios->>API: Request with Authorization header
  API-->>Axios: JSON response
  Axios-->>Service: response.data
```

## Auth State Table

| State | Condition | UI Behavior |
| --- | --- | --- |
| Clerk key missing | `VITE_CLERK_PUBLISHABLE_KEY` is empty | Show configuration error screen. |
| Public route loading | Clerk or backend account is still loading | Show auth loading screen. |
| Protected route loading | Clerk or `/auth/me` is still loading | Show workspace loading screen. |
| Sync timeout | Protected route loading for more than 5 seconds | Show timeout screen with logout action. |
| Not signed in | Clerk says no active session | Redirect to `/login`. |
| Backend account error | `/auth/me` fails | Show retry screen. |
| Pending approval | Backend account role is `unset` | Show waiting approval screen with logout action. |
| Role mismatch | Route requires roles and user role is not included | Redirect to `/`. |
| Allowed | User is signed in, approved, and role matches route | Render route. |

## Important Files

| File | Responsibility |
| --- | --- |
| `src/app/providers/ClerkAppProvider.tsx` | Creates the Clerk provider and token bridge. |
| `src/lib/api-client.ts` | Axios client that injects the Clerk bearer token. |
| `src/features/auth/queries.ts` | TanStack Query hook for `/auth/me`. |
| `src/features/auth/services.ts` | Backend auth calls like `/auth/me` and `/auth/status`. |
| `src/features/auth/hooks/useAppAuth.ts` | Combines Clerk state with backend account query state. |
| `src/features/auth/components/ProtectedRoute.tsx` | Blocks protected pages and checks roles. |
| `src/features/auth/components/PublicRoute.tsx` | Keeps signed-in users out of login/sign-up pages. |
| `src/app/router.tsx` | Defines route-level RBAC. |
| `src/components/layout/AppShell.tsx` | Hides navigation items based on role. |

## Rules For Future Work

- Add new protected pages through `ProtectedRoute`.
- Put route-level role requirements in `src/app/router.tsx`.
- Use backend roles from `/auth/me`, not Clerk metadata, for app authorization.
- Keep Axios calls inside services and use `apiClient`, not raw `fetch`.
- Do not rely on hidden buttons or hidden navigation for security.
- If a role can open a route but only some actions are allowed, gate those actions in the component and make sure the backend also enforces the rule.
- Keep `unset` as a blocked role until an admin assigns a real app role.
