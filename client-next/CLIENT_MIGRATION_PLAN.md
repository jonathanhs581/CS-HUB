# Power AI Client Migration Plan

## Purpose

This document defines how to migrate the old `client/` app into the new `client-next/` app while keeping:

- the same backend
- the same product behavior
- the same overall UI structure
- the same role-based access model
- the same Clerk authentication flow

The goal is not a redesign. The goal is a cleaner implementation with better file boundaries, typed API access, predictable state ownership, and smaller React components.

## Scope

In scope:

- React + TypeScript in `client-next/`
- Vite + Bun
- Clerk
- `react-router-dom`
- shadcn/ui with Base UI
- Tailwind CSS
- Axios
- TanStack Query
- Zustand for client-side interactive state only
- migration plan for all current frontend features

Out of scope:

- backend rewrites
- database schema changes
- API contract changes unless the user explicitly asks for them
- visual redesign that changes the product structure
- inventing a new domain model that diverges from the current behavior

## Migration Principles

1. Keep the backend contract stable.
2. Keep route behavior stable.
3. Keep role restrictions stable.
4. Keep the three-panel main dashboard structure stable.
5. Move fetch logic out of page components.
6. Move socket wiring out of large UI components.
7. Use TanStack Query for server data and server-side mutations.
8. Use Zustand only for interaction state, selection state, UI panels, filters, and local workflow state.
9. Keep `components/ui` for shadcn-generated components only.
10. Avoid generic abstractions that are bigger than the problem.

## What Is Wrong In The Old Client

These are the actual problems visible in the current codebase, not hypothetical style issues.

### 1. Large files own too many responsibilities

Current hotspots:

- `client/src/App.jsx`: 760 lines
- `client/src/components/ChatWindow.jsx`: 1008 lines
- `client/src/components/Sidebar.jsx`: 656 lines
- `client/src/pages/ExecutiveDashboard.jsx`: 520 lines
- `client/src/pages/UserManagement.jsx`: 498 lines
- `client/src/pages/MonitoringPanel.jsx`: 472 lines

Those files mix:

- view rendering
- fetch calls
- socket reactions
- local state
- permission checks
- form logic
- optimistic updates
- navigation
- inline styling
- utility functions

That is the main reason the app feels hard to extend.

### 2. Too many `useState` and `useEffect`

The problem is not that hooks exist. The problem is that the wrong state lives at the wrong level.

Examples:

- `App.jsx` owns sessions, contacts, selected session, selected contact, messages, QR flow, notification toggle, toast, canned responses, SLA settings, users, agent list, and ticket status filter.
- `ChatWindow.jsx` owns notes, note saving, tag mutation, canned response picker, upload flow, transfer flow, SLA timer, scroll behavior, and composer state.
- admin pages fetch directly in `useEffect` and keep request state local instead of using query caching and invalidation.

This creates duplicated fetch patterns and many fragile effect chains.

### 3. Custom auth and fetch plumbing is spread around the app

The old app centralizes Clerk token injection in `AuthContext`, but every feature still manually calls `authFetch`, parses JSON, handles errors ad hoc, and stores results in local component state.

That creates:

- inconsistent error handling
- no query caching
- no structured invalidation
- hard-to-test fetch logic

### 4. Backend response shapes leak directly into UI code

The backend returns a mix of:

- snake_case DTOs for contacts and messages
- camelCase objects in some routes
- route-specific response shapes with little normalization

The old client consumes these shapes directly. That makes refactors harder and spreads backend naming details across the entire UI.

### 5. Sockets and REST updates are mixed together in component code

`App.jsx` currently combines:

- initial fetches
- socket event listeners
- local optimistic updates
- selection state
- notification logic
- unread state

This makes correctness depend on callback timing and ref synchronization.

### 6. Styling is hand-built and repetitive

The old app uses a lot of inline styles and custom one-off components. That slows down future work and makes consistency expensive.

The new client should keep the same layout and behavior, but build on:

- shadcn/ui for primitives
- Tailwind utilities
- a small number of local layout components

## Old Client Feature Inventory

### Route map

From `client/src/main.jsx`:

- `/login/*`
- `/sign-up/*`
- `/users`
- `/audit-logs`
- `/canned-responses`
- `/settings`
- `/monitoring`
- `/executive-dashboard`
- `/*` -> main dashboard app

### Main dashboard behavior

The current root dashboard is a three-panel layout:

- left panel: WhatsApp sessions and global navigation
- middle panel: contacts for the selected session
- right panel: chat window for the selected contact

Supporting behaviors:

- session creation
- QR modal
- session reconnect
- new QR
- session rename
- session delete
- contact filtering by open/closed
- contact filtering by tag
- browser notifications
- unread count updates
- live socket message updates
- notes
- tags
- transfer or assign
- close ticket
- media upload
- canned responses
- SLA timer

### Admin and supervisor features

- user management
- audit logs
- canned responses management
- settings and workload
- monitoring dashboard
- executive dashboard

## Backend Contract Summary

### Base config

Old client config:

- `VITE_API_URL` defaults to `http://localhost:3001/api`
- `API_BASE` is `VITE_API_URL` without `/api`
- Socket.IO connects to `API_BASE`

The new client should keep that exact default.

### Authentication and identity

Routes:

- `GET /api/auth/me`
- `PATCH /api/auth/status`

Important behavior:

- backend resolves Clerk identity to local app user
- roles are `unset`, `super_admin`, `supervisor`, `agent`
- pending users with role `unset` are authenticated but blocked from normal app usage

### User endpoints

Routes:

- `GET /api/users`
- `GET /api/users/agents`
- `POST /api/users`
- `PATCH /api/users/:id`
- `DELETE /api/users/:id`

Role rules:

- list, invite, update, delete users: `super_admin`
- list agents: `super_admin`, `supervisor`, `agent`

### Session and ticket endpoints

Routes:

- `GET /api/sessions`
- `GET /api/sessions/assigned`
- `POST /api/sessions`
- `DELETE /api/sessions/:id`
- `POST /api/sessions/:id/reconnect`
- `POST /api/sessions/:id/new-qr`
- `POST /api/sessions/:id/send-media`
- `PATCH /api/sessions/:id/rename`
- `GET /api/sessions/:id/contacts`
- `GET /api/sessions/:id/contacts/:jid`
- `PATCH /api/sessions/:sessionId/contacts/:jid/assign`
- `POST /api/sessions/:sessionId/contacts/:jid/transfer`
- `GET /api/sessions/:id/messages/:jid`
- `POST /api/sessions/:id/contacts/:jid/read`
- `GET /api/sessions/:sessionId/contacts/:jid/notes`
- `POST /api/sessions/:sessionId/contacts/:jid/notes`
- `DELETE /api/sessions/:sessionId/contacts/:jid/notes/:noteId`
- `PATCH /api/sessions/:sessionId/contacts/:jid/tag`
- `POST /api/sessions/:sessionId/contacts/:jid/close`
- `GET /api/sessions/tickets/search`

Important behavior:

- `/assigned` is the main source of contact lists and supports `status=open|closed`
- agents only see tickets assigned to themselves
- message fetch marks unread count to zero asynchronously
- transfer emits both `contact-assigned` and `new-message` socket events
- close ticket archives history and emits `ticket-closed`

### Settings endpoints

Routes:

- `GET /api/settings`
- `GET /api/settings/sla`
- `PATCH /api/settings`
- `GET /api/settings/agents/workload`

Important behavior:

- global settings are mostly super-admin only
- SLA settings are readable by all authenticated users

### Canned response endpoints

Routes:

- `GET /api/canned-responses`
- `POST /api/canned-responses`
- `PATCH /api/canned-responses/:id`
- `DELETE /api/canned-responses/:id`

Important behavior:

- optional `sessionId` query affects what is returned
- create, update, delete are `super_admin` or `supervisor`

### Audit endpoints

Routes:

- `GET /api/audit-logs`
- `GET /api/audit-logs/actions`

Important behavior:

- `super_admin` only
- paginated response with `logs`, `total`, `page`, `totalPages`

### Monitoring endpoints

Routes:

- `GET /api/monitoring/overview`
- `GET /api/monitoring/agents`
- `GET /api/monitoring/queue`
- `GET /api/monitoring/activity`
- `POST /api/monitoring/reset-unread`

Important behavior:

- `super_admin` and `supervisor`
- queue response is paginated under `data` + `meta`

### Executive dashboard endpoint

Route:

- `GET /api/dashboard/summary`

Important behavior:

- `super_admin` and `supervisor`
- aggregates multiple dashboard zones into one payload
- old client also subscribes to Supabase realtime and refetches this endpoint

### Socket events currently used by the frontend

The server emits and the old client consumes:

- `qr`
- `connection-status`
- `new-message`
- `message-sent`
- `message-error`
- `session-deleted`
- `history-sync`
- `unread-update`
- `contact-assigned`
- `contact-tagged`
- `user-status-update`
- `ticket-closed`
- `ticket-reopened`

## Response Shape Problem and Type Strategy

The backend returns mixed shapes. That is one of the main sources of frontend noise.

The new client should not let raw API shapes leak into components.

### Rule

Every backend call should return one of two things:

- an API DTO type that matches the backend exactly
- a normalized domain type used by the React UI

The normalization should happen in the service layer, not in components.

### Recommended type layers

1. API DTO types

These mirror the server response exactly. Example:

- `ApiContact`
- `ApiMessage`
- `ApiSession`
- `ApiUser`
- `ApiCannedResponse`

2. Domain types

These are the frontend-friendly versions used everywhere above services. Example:

- `Contact`
- `Message`
- `Session`
- `User`
- `CannedResponse`

### Example normalization policy

Server returns:

```ts
type ApiContact = {
  session_id: string
  last_message: string | null
  unread_count: number
  assigned_to: string | null
  ticket_status: "open" | "closed"
}
```

Frontend uses:

```ts
type Contact = {
  sessionId: string
  lastMessage: string | null
  unreadCount: number
  assignedTo: string | null
  ticketStatus: "open" | "closed"
}
```

This should be handled once in `services/.../mappers.ts` or directly inside service modules.

### Where to normalize

- sessions, contacts, messages: yes
- users: yes
- canned responses: yes
- settings: yes
- audit logs: optional, but still recommended
- monitoring and executive dashboard: yes, especially if multiple components consume the same shape

## New Folder Structure

This is the target structure for `client-next/src/`.

```txt
src/
  app/
    App.tsx
    router.tsx
    providers/
  assets/
  components/
    ui/
    layout/
    feedback/
    data-display/
  config/
    env.ts
  features/
    auth/
    sessions/
    contacts/
    messages/
    notes/
    canned-responses/
    users/
    settings/
    monitoring/
    executive-dashboard/
    audit-logs/
  hooks/
  lib/
    api-client.ts
    query-client.ts
    utils.ts
  routes/
  services/
  stores/
  types/
  main.tsx
  index.css
```

### Folder rules

`app/`

- app-wide providers
- router setup
- root-level composition only

`components/ui/`

- shadcn-generated components only

`components/layout/`

- app shell pieces
- sidebar
- page header
- dashboard layout
- protected layout

`components/feedback/`

- empty states
- loading shells
- error panels
- confirmation wrappers if they are reused

`components/data-display/`

- purpose-named reusable display widgets that are not feature-owned
- example: metric cards, audit badges, status pills

`features/`

- feature-owned UI, hooks, query hooks, mutations, mappers, and types

`services/`

- raw HTTP operations
- no React hooks
- no UI state

`stores/`

- Zustand only
- never store fetched server data here

`hooks/`

- generic hooks only
- if the hook belongs to one feature, keep it in that feature

`types/`

- app-wide cross-feature types only
- prefer feature-local types first

### Component props rule

Use named props types for React components instead of inline object types in the function signature.

Preferred:

```tsx
type MessageComposerProps = {
  contact: Contact
}

export function MessageComposer({ contact }: MessageComposerProps) {
  // ...
}
```

Avoid:

```tsx
export function MessageComposer({ contact }: { contact: Contact }) {
  // ...
}
```

### Naming rule

Do not use underscore-prefixed local variable names. Prefer explicit names, or avoid binding a value when it is not needed.

## Import Direction Rules

The project should follow this direction:

```txt
app -> routes -> features -> services/lib/components
```

Allowed:

- `app` imports `routes`, `config`, `lib`, app providers
- `routes` imports feature pages and layout components
- `features` import services, lib, stores, and purpose-named component folders
- purpose-named component folders import shadcn UI, lib, and types
- services import lib and types
- stores import types and small lib helpers

Disallowed:

- services importing React components
- lib importing features
- stores importing routes
- purpose-named components importing routes
- components importing app-level router code

Also:

- avoid barrel files at the beginning of the migration
- use direct imports until boundaries stabilize

## State Management Plan

### TanStack Query owns server state

Use TanStack Query for:

- current user bootstrap once Clerk is ready
- sessions list
- assigned contacts list
- message history
- notes list
- canned responses list
- users list
- agents list
- settings
- workload
- audit logs
- monitoring data
- executive dashboard summary

TanStack Query also owns server mutations:

- create session
- delete session
- reconnect session
- request new QR
- rename session
- assign chat
- transfer chat
- mark read
- close ticket
- add note
- delete note
- set tag
- send media
- create/update/delete canned response
- create/update/delete users
- update user status
- update settings

### Zustand owns interaction state

Zustand should be small and purpose-specific.

Recommended stores:

`stores/auth-ui.store.ts`

- pending auth UI flags if needed

`stores/dashboard-ui.store.ts`

- selected session id
- selected contact id or composite contact key
- mobile panel mode
- QR modal open state
- QR modal pending session metadata
- toast queue or active toast id if app-level custom handling is needed

`stores/chat-ui.store.ts`

- notes panel open
- canned popup open
- canned query text
- composer draft keyed by contact if draft persistence is wanted
- attachment upload dialog state

`stores/preferences.store.ts`

- notifications enabled
- maybe persisted to local storage

### Local component state stays local

Keep local state in a component when it is strictly view-local and does not need sharing.

Examples:

- table sorting state
- modal input before submit
- one-off dropdown open state
- hover and disclosure state

### Hard rule

If the state comes from the server, do not put it in Zustand.

## Query Key Plan

Define query keys centrally enough to stay consistent, but do not build a complex key factory framework.

Recommended shape:

```ts
queryKeys.auth.me
queryKeys.sessions.list
queryKeys.sessions.assigned({ sessionId, status, page, limit })
queryKeys.sessions.messages({ sessionId, jid, before, limit })
queryKeys.sessions.contact({ sessionId, jid })
queryKeys.sessions.notes({ sessionId, jid })
queryKeys.users.list
queryKeys.users.agents
queryKeys.settings.system
queryKeys.settings.sla
queryKeys.settings.workload
queryKeys.cannedResponses.list({ sessionId })
queryKeys.auditLogs.list(filters)
queryKeys.auditLogs.actions
queryKeys.monitoring.overview(days)
queryKeys.monitoring.agents
queryKeys.monitoring.queue({ days, page, limit })
queryKeys.monitoring.activity
queryKeys.executive.summary({ date, channel })
```

The implementation can be simple exported objects or small helper functions.

## Socket Strategy

Sockets should not live inside page components the way they do now.

### Recommended approach

Create one app-level socket provider or one focused socket client module under `features/sessions/live/`.

Responsibilities:

- connect after Clerk session is available
- register listeners once
- expose connection state if needed
- patch TanStack Query caches on events
- trigger targeted invalidation only when patching is not reliable

### Event ownership plan

`qr`

- update dashboard UI store for QR modal state

`connection-status`

- patch sessions list query
- close QR flow if the pending session becomes connected

`new-message`

- patch active messages query if the conversation is loaded
- patch contacts list query for the relevant session and status
- update unread count
- optionally show browser notification

`message-sent`

- patch message history query optimistically or via event payload
- patch last message for the contact

`session-deleted`

- remove from sessions query
- clear selected session/contact if affected

`history-sync`

- invalidate the active contacts query for that session

`unread-update`

- patch contact unread count

`contact-assigned`

- patch contact lists for affected roles and sessions
- if the current agent lost the ticket, clear selected contact if needed

`contact-tagged`

- patch the contact tag in active query caches

`user-status-update`

- patch agents query
- patch monitoring agent data if present

`ticket-closed`

- patch active contact list
- patch selected contact state if affected

`ticket-reopened`

- patch contact list and selected contact if applicable

### Important implementation rule

Socket handlers should call:

- query cache updates
- query invalidation
- Zustand UI updates

They should not directly manipulate arbitrary component state.

## Auth Plan

The old app uses:

- `ClerkProvider`
- an `AuthProvider` that calls `/auth/me`
- a protected route that blocks by role

The new app should keep the behavior but simplify the structure.

### Proposed auth structure

`features/auth/`

- `components/ProtectedRoute.tsx`
- `components/PublicRoute.tsx`
- `hooks/useAppAuth.ts`
- `queries.ts`
- `services.ts`
- `types.ts`

### Auth flow

1. Clerk handles sign-in and sign-up UI.
2. After Clerk session exists, fetch `/auth/me` with Axios and Clerk token.
3. Store the result in TanStack Query.
4. Protected route reads the query result and role status.
5. `unset` users see a pending approval screen.
6. Logout uses Clerk sign-out.

### Axios auth integration

Axios should inject the Clerk token through a request interceptor or a small request wrapper that can access Clerk auth.

Keep this simple:

- if there is a Clerk token, attach `Authorization: Bearer ...`
- do not copy old `authFetch` everywhere

## Route Plan

Recommended route ownership:

```txt
src/routes/
  login-route.tsx
  sign-up-route.tsx
  dashboard-route.tsx
  users-route.tsx
  audit-logs-route.tsx
  canned-responses-route.tsx
  settings-route.tsx
  monitoring-route.tsx
  executive-dashboard-route.tsx
  not-found-route.tsx
```

Route components should stay thin. They should mostly render feature entry components plus layout wrappers.

## Feature Breakdown

### 1. Auth

Current sources:

- `client/src/main.jsx`
- `client/src/context/AuthContext.jsx`
- `client/src/components/ProtectedRoute.jsx`
- `client/src/components/PublicRoute.jsx`

Migration outcome:

- Clerk setup in `app/providers`
- auth query for `/auth/me`
- protected route using typed user data
- pending approval screen
- loading and sync timeout states moved into feature-owned UI

### 2. Sessions

Current sources:

- `client/src/App.jsx`
- `client/src/components/Sidebar.jsx`
- `server/routes/sessions.routes.js`

Responsibilities:

- list sessions
- create session
- reconnect
- request QR
- rename
- delete
- connection status

Proposed structure:

```txt
features/sessions/
  components/
    SessionSidebar.tsx
    SessionList.tsx
    SessionListItem.tsx
    SessionActionsMenu.tsx
    QrSessionDialog.tsx
  queries.ts
  mutations.ts
  services.ts
  socket.ts
  mappers.ts
  types.ts
```

State split:

- TanStack Query: sessions list
- Zustand: selected session id, QR dialog state, pending session name

### 3. Contacts

Current sources:

- `client/src/App.jsx`
- `client/src/components/ContactList.jsx`

Responsibilities:

- assigned contacts list per session
- tag filter
- open/closed filter
- search
- contact selection

Proposed structure:

```txt
features/contacts/
  components/
    ContactPanel.tsx
    ContactSearch.tsx
    ContactFilters.tsx
    ContactList.tsx
    ContactListItem.tsx
  queries.ts
  services.ts
  mappers.ts
  types.ts
```

State split:

- TanStack Query: contacts list
- Zustand: selected contact key, ticket status filter
- local state: search text, local tag filter unless the app needs to preserve it globally

### 4. Messages and chat window

Current sources:

- `client/src/App.jsx`
- `client/src/components/ChatWindow.jsx`

Responsibilities:

- load messages
- send text
- upload media
- message list rendering
- date grouping
- browser notifications
- close ticket
- notes panel
- tag controls
- canned response picker
- transfer modal
- SLA timer

This is too much for one component.

Proposed structure:

```txt
features/messages/
  components/
    ChatPanel.tsx
    ChatHeader.tsx
    MessageList.tsx
    MessageBubble.tsx
    MessageComposer.tsx
    AttachmentButton.tsx
    NewMessagesButton.tsx
  queries.ts
  mutations.ts
  services.ts
  mappers.ts
  types.ts

features/notes/
  components/
    NotesPanel.tsx
    NotesList.tsx
    NoteComposer.tsx
  queries.ts
  mutations.ts
  services.ts
  types.ts
```

Supporting folders:

```txt
features/canned-responses/
  components/
    CannedPicker.tsx
```

State split:

- TanStack Query: messages history, notes, canned responses
- Zustand: notes panel open, canned picker open state, canned query, selected highlight, draft input if needed
- local state: textarea auto-grow and transient focus behavior

### 5. User management

Current source:

- `client/src/pages/UserManagement.jsx`

Proposed structure:

```txt
features/users/
  components/
    UsersPage.tsx
    UsersTable.tsx
    UserRoleBadge.tsx
    InviteUserDialog.tsx
    EditUserDialog.tsx
    DeleteUserDialog.tsx
  queries.ts
  mutations.ts
  services.ts
  mappers.ts
  types.ts
```

Use:

- TanStack Table is optional but reasonable here
- shadcn dialog, table, badge, dropdown-menu, alert-dialog

### 6. Canned responses management

Current source:

- `client/src/pages/CannedResponses.jsx`

Proposed structure:

```txt
features/canned-responses/
  components/
    CannedResponsesPage.tsx
    CannedResponsesTabs.tsx
    CannedResponsesTable.tsx
    CannedResponseDialog.tsx
    DeleteCannedResponseDialog.tsx
  queries.ts
  mutations.ts
  services.ts
  mappers.ts
  types.ts
```

### 7. Settings

Current source:

- `client/src/pages/Settings.jsx`

Proposed structure:

```txt
features/settings/
  components/
    SettingsPage.tsx
    AutoAssignCard.tsx
    SlaSettingsCard.tsx
    WorkloadCard.tsx
    AgentWorkloadList.tsx
  queries.ts
  mutations.ts
  services.ts
  mappers.ts
  types.ts
```

### 8. Audit logs

Current source:

- `client/src/pages/AuditLog.jsx`

Proposed structure:

```txt
features/audit-logs/
  components/
    AuditLogsPage.tsx
    AuditFilters.tsx
    AuditTable.tsx
    AuditActionBadge.tsx
  queries.ts
  services.ts
  mappers.ts
  types.ts
```

Use:

- TanStack Query for logs and filter options
- TanStack Table is reasonable here

### 9. Monitoring

Current source:

- `client/src/pages/MonitoringPanel.jsx`

Proposed structure:

```txt
features/monitoring/
  components/
    MonitoringPage.tsx
    MonitoringOverview.tsx
    MonitoringQueue.tsx
    MonitoringAgents.tsx
    MonitoringActivityFeed.tsx
  queries.ts
  mutations.ts
  services.ts
  socket.ts
  mappers.ts
  types.ts
```

Important note:

Monitoring has partial live behavior from sockets. It should use:

- TanStack Query for fetches
- socket-driven query cache patching or invalidation

### 10. Executive dashboard

Current source:

- `client/src/pages/ExecutiveDashboard.jsx`

Proposed structure:

```txt
features/executive-dashboard/
  components/
    ExecutiveDashboardPage.tsx
    KpiGrid.tsx
    HourlyTrafficChart.tsx
    TicketResolutionChart.tsx
    AgentLeaderboardTable.tsx
  queries.ts
  services.ts
  realtime.ts
  mappers.ts
  types.ts
```

Important note:

This feature uses both:

- `GET /dashboard/summary`
- Supabase realtime subscriptions

That logic should live in the feature, not in the page component.

## UI Structure Parity Plan

The new client should preserve the existing product layout.

### Main dashboard

Keep:

- session sidebar
- contact list
- chat panel
- QR modal
- same route structure
- same role-based nav items in the sidebar

Improve:

- build the panels with layout components instead of one huge `App.jsx`
- move inline styles to Tailwind + shadcn primitives
- replace custom menus, dialogs, tabs, buttons, inputs, and table shells with shadcn components

### Admin pages

Keep:

- same information architecture
- same actions
- same role restrictions

Improve:

- consistent page header layout
- shadcn forms and dialogs
- tables that are easier to scan and extend
- clearer loading, empty, and error states

## Practical Component Choices

Use shadcn where it actually helps:

- `Button`
- `Input`
- `Textarea`
- `Dialog`
- `AlertDialog`
- `DropdownMenu`
- `Tabs`
- `Select`
- `Checkbox`
- `Switch`
- `Sheet`
- `Tooltip`
- `Badge`
- `Card`
- `Table`
- `Skeleton`
- `Sonner`

Use purpose-built libraries where the feature benefits from them:

- TanStack Query for server state
- TanStack Table for dense table pages like users and audit logs
- Recharts can stay for the executive dashboard if it still fits

Avoid:

- rebuilding low-level primitives by hand
- storing server data in Zustand
- building a generic form system before the app needs one

## Proposed App-Level Layout Files

Recommended app shell files:

```txt
app/
  App.tsx
  router.tsx
  providers/
    AppProviders.tsx
    ClerkAppProvider.tsx
    QueryProvider.tsx
    SocketProvider.tsx

components/layout/
  AppShell.tsx
  SidebarNav.tsx
  DashboardThreePanelLayout.tsx
  PageHeader.tsx
  ProtectedLayout.tsx
```

## Suggested Generic Hooks

Only add generic hooks when they are actually generic.

Likely useful:

- `useLocalStorageBoolean`
- `useMediaQuery`
- `useDebouncedValue`
- `useDocumentTitle`

Do not create generic hooks for feature-specific behavior that belongs in a feature folder.

## Error Handling Plan

The new client should standardize these cases:

- unauthorized
- forbidden
- not found
- network failure
- validation error
- timeout or startup sync failure

Recommended rule:

- services throw structured errors
- query hooks surface those errors
- pages and panels render user-facing error states consistently
- mutations show `sonner` toasts for success or failure where appropriate

## Loading State Plan

Replace ad hoc spinners with consistent loading rules:

- page-level skeleton for full page fetches
- panel-level skeleton for list fetches
- button loading states for mutations
- optimistic updates only where they reduce obvious delay and can be reverted safely

## Notification and Preference Plan

The old client stores notification preference in local storage and requests browser notification permission.

That behavior should stay, but move into a small preference layer:

- persisted Zustand preference store or a focused local storage hook
- notification service helper
- chat socket handler decides when to display a notification

Keep the current behavior:

- only notify for relevant incoming messages
- focus and visibility checks matter

## Migration Phases

This migration should not start with every page at once.

### Phase 0: Foundation

Deliver:

- app router
- app providers
- Clerk wiring
- Axios auth setup
- TanStack Query provider
- global error/loading scaffolding
- initial folder structure
- normalized service pattern

### Phase 1: Auth and shell

Deliver:

- login route
- sign-up route
- protected route
- pending approval screen
- dashboard shell with empty three-panel layout
- sidebar navigation shell

### Phase 2: Sessions and contacts read path

Deliver:

- sessions list query
- contact list query
- session selection store
- contact selection store
- contact search and filter UI

At the end of this phase, the app should browse live data read-only.

### Phase 3: Message history and chat actions

Deliver:

- messages query
- message list UI
- send text mutation
- mark read mutation
- media upload mutation
- notes queries and mutations
- tag mutation
- close ticket mutation
- canned response picker in chat

### Phase 4: Socket parity

Deliver:

- query cache patching for live events
- QR flow
- connection status updates
- live unread updates
- live assignment updates
- live ticket close updates
- browser notifications

At the end of this phase, the main dashboard should match old behavior.

### Phase 5: Admin and supervisor pages

Deliver in this order:

1. users
2. canned responses
3. settings
4. audit logs
5. monitoring
6. executive dashboard

Reason:

- users, canned responses, and settings are simpler CRUD and config work
- monitoring and executive dashboard depend more on live and aggregate behavior

### Phase 6: Cleanup and parity hardening

Deliver:

- route-by-route parity testing
- permission testing
- loading and empty states
- UI consistency pass
- remove old dead assumptions from the new client

## Detailed Implementation Order

This is the recommended practical order of work.

1. Create `app/router.tsx` and move routing there.
2. Move `AppProviders` under `app/providers`.
3. Implement typed auth query around `/auth/me`.
4. Implement Axios token injection for Clerk.
5. Create `services/sessions.service.ts`.
6. Create `features/sessions/queries.ts` and `features/contacts/queries.ts`.
7. Create dashboard UI store for selected session and selected contact.
8. Rebuild the three-panel dashboard with empty layout components.
9. Port sessions sidebar.
10. Port contacts list.
11. Port messages read view.
12. Port send message and mark read.
13. Port QR flow and session mutations.
14. Port notes, tags, close ticket, transfer, canned picker, media upload.
15. Add socket cache patching.
16. Port admin pages one by one.

## Feature-Specific Query and Mutation Notes

### Sessions

Queries:

- sessions list

Mutations:

- create
- delete
- reconnect
- new QR
- rename

Invalidation:

- invalidate sessions list on create/delete/reconnect/rename when patching is not enough

### Contacts

Queries:

- assigned contacts by session and status

Mutations:

- assign
- transfer
- mark read
- close ticket
- tag

Invalidation:

- invalidate the active contacts list after assign/transfer/close if socket patching is not deterministic

### Messages

Queries:

- messages by session and jid

Mutations:

- send text
- send media

Cache strategy:

- optimistic append is acceptable if the socket or HTTP response guarantees enough data
- otherwise invalidate the active message query after mutation success

### Notes

Queries:

- notes by session and jid

Mutations:

- create note
- delete note

### Audit logs

Queries:

- logs with filters
- actions list
- users list for filter dropdown

### Monitoring

Queries:

- overview
- agents
- queue
- activity

Mutations:

- reset unread
- assign from queue if the UI keeps that action

### Executive dashboard

Queries:

- summary by date and channel

Live behavior:

- realtime subscriptions should invalidate the summary query with debounce

## What We Should Not Overengineer

Do not add:

- a repository pattern
- a generic CRUD framework
- a generic event bus
- a universal modal manager unless the app actually needs one
- a giant `types/` directory full of premature cross-feature types
- a state machine library unless a specific workflow proves unstable without it

Do add:

- clear feature folders
- typed services
- normalized domain models
- structured query keys
- small Zustand stores
- focused layout components

## Risks

### 1. Socket and query cache disagreement

This is the biggest technical risk.

Mitigation:

- patch cache only when payload is reliable
- otherwise invalidate the relevant query
- do not mix component-local state and cache state for the same entity

### 2. Mixed backend naming conventions

Mitigation:

- normalize in services
- never let raw DTOs spread through component code

### 3. Role-specific behavior regression

The app behaves differently for:

- `super_admin`
- `supervisor`
- `agent`
- `unset`

Mitigation:

- make role guards explicit in route and feature entry points
- keep role-based query scoping close to the service/query layer

### 4. Dashboard selection coupling

The main dashboard depends on coordinated session and contact selection.

Mitigation:

- one small dashboard UI store
- query-driven panels
- clear reset rules when session changes or a ticket disappears

## Acceptance Criteria

The migration is successful when:

- the new client uses the same backend without backend changes
- all current routes exist in the new app
- role restrictions match the old app
- the dashboard remains a three-panel session/contact/chat experience
- chat, notes, tags, assignment, transfer, canned responses, media upload, and close ticket all work
- monitoring and executive dashboards show the same data categories as before
- user management, settings, audit logs, and canned response CRUD work
- no giant page or panel component owns unrelated concerns
- server data is managed by TanStack Query
- interactive client UI state is managed by Zustand or local component state
- `components/ui` contains shadcn-generated components only

## Final Recommendation

Do not migrate file-by-file by copying JSX first and cleaning later.

That will reproduce the old architecture in TypeScript.

Instead:

1. build the app shell and providers first
2. establish typed services and query ownership
3. migrate the dashboard by responsibility
4. then migrate admin pages by feature

That approach is slower for the first few files and much faster for the full migration.
