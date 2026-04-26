# Power AI Client Next

This is the TypeScript React migration client. It keeps the existing backend contract and Clerk authentication flow while moving the frontend into smaller feature folders with typed services, TanStack Query, Zustand, shadcn/ui, and Tailwind CSS.

## Stack

- Bun for package management and scripts
- Vite for local development and builds
- React with TypeScript
- Clerk for authentication
- React Router DOM for routing
- Axios for backend HTTP calls
- TanStack Query for server state
- TanStack Form with Zod for editable form state, validation, and submit handlers
- Zustand with immer for client-side interaction state
- shadcn/ui with Base UI for UI primitives
- Tailwind CSS for styling
- date-fns for date formatting

## Scripts

```bash
bun run dev
bun run typecheck
bun run build
bun run preview
```

Do not start the dev server automatically during agent work unless explicitly requested.

## Runtime Flow

1. `src/main.tsx` renders the app.
2. `src/app/providers` wires Clerk, Axios token access, TanStack Query, realtime sockets, and toasts.
3. `src/app/router.tsx` defines role-protected routes.
4. Protected routes fetch `/auth/me` through TanStack Query.
5. Feature pages call typed query hooks.
6. Query hooks call service functions.
7. Services call the existing backend through `src/lib/api-client.ts`.
8. Realtime socket handlers patch or invalidate TanStack Query caches.
9. Zustand stores keep only UI and interaction state.

For authentication and authorization details, see [Client Authentication And RBAC](docs/auth-rbac.md).

## Folder Structure

```txt
src/
  app/                  root app composition and providers
  components/
    layout/             app shell and layout components
    ui/                 shadcn-generated components only
  config/               environment config
  features/             feature-owned UI, queries, mutations, services, types
  hooks/                generic hooks only
  lib/                  api client, query client, cn, async helpers
  routes/               thin route entry components
  stores/               app-wide Zustand stores
  types/                app-wide types when feature-local types do not fit
```

Keep feature code inside its owning feature. Prefer feature-local types and utilities until something is truly app-wide.

## Server State

TanStack Query owns all backend data:

- auth user
- sessions and assigned contacts
- messages, notes, canned responses
- users and agents
- settings and workload
- audit logs
- monitoring data
- executive dashboard summary

Query keys must be arrays. Simple resources can use constants:

```ts
export const usersQueryKey = ['users'] as const
```

Parameterized queries should include variables in a serializable object segment:

```ts
export const messagesQueryKey = ({ sessionId, jid }: Params) =>
  ['messages', { sessionId: sessionId ?? null, jid: jid ?? null }] as const
```

Prefix invalidation is acceptable when intentionally refreshing a family of queries:

```ts
queryClient.invalidateQueries({ queryKey: ['sessions'] })
```

Use the central defaults in `src/lib/query-client.ts`. Do not add per-query `staleTime` unless there is a concrete reason.

## Client State

Zustand is only for interaction state, not server data. Stores use the immer middleware:

```ts
export const useStore = create<State>()(
  immer((set) => ({
    setOpen: (open) =>
      set((state) => {
        state.open = open
      }),
  })),
)
```

Current store examples:

- `features/sessions/stores/dashboard.store.ts`
- `features/messages/stores/message-composer.store.ts`
- `stores/preferences.store.ts`

## Forms

Use TanStack Form with Zod schemas for editable forms and submit handlers. Keep field bindings inside `form.Field`, call `form.handleSubmit()` from submit events, and use `form.Subscribe` or `useStore(form.store, ...)` when button state or previews need form values.

Parse values with the same Zod schema in `onSubmit` before sending mutation inputs. This keeps trimming and validation in one place instead of splitting it across button disabled checks and mutation handlers.

Zustand can still support form-adjacent interaction state when it has a real cross-component purpose, such as preserving per-contact message drafts or template picker state.

## Code Style

- Use named props types for React components.
- Avoid underscore-prefixed local variable names.
- Avoid leading `void` for promises. Use `runInBackground` from `src/lib/async.ts`.
- Extract complex click handlers into named functions.
- Use intermediary variables when inline conditionals become hard to read.
- Avoid object and array values as `useEffect` dependencies. Depend on primitives, stable functions, or refs.
- Use `cn` from `src/lib/utils.ts` for conditional Tailwind classes.
- Add short comments for non-obvious infrastructure details, such as token bridging or realtime debounce.

## UI Rules

- Use shadcn/ui primitives from `src/components/ui`.
- Do not edit `src/components/ui` by hand.
- Custom components belong in feature folders, `components/layout`, or another purpose-named folder.
- Style custom components with Tailwind and shadcn tokens such as `bg-card`, `border-border`, `text-muted-foreground`, and semantic variants.
- Avoid heavy gradients.

## Backend Contract

The backend is unchanged. `VITE_API_URL` defaults to:

```txt
http://localhost:3001/api
```

Socket.IO uses the same URL without `/api`.
