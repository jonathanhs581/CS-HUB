# Power AI Client Guidance

This folder contains the Power AI React client. Keep the existing `../client` and `../server` folders unchanged unless the user explicitly asks otherwise.

## Package Manager

- Use Bun for package management and scripts.
- Prefer `bun add`, `bun remove`, `bunx`, and `bun run`.
- Do not start a dev server unless the user explicitly asks.

## Routing

- Use `react-router-dom` for client-side routing.
- Keep route definitions easy to find from `src/app/router.tsx` once the app folder is introduced.
- Prefer route modules under `src/routes` for page-level components and layouts.

## Server State And API

- Use TanStack Query for server state.
- Query keys must be arrays. For parameterized queries, include changing variables in a serializable object segment, for example `['messages', { sessionId, jid }]`.
- Prefix array invalidation is allowed when intentionally invalidating a resource family, for example `queryClient.invalidateQueries({ queryKey: ['sessions'] })`.
- Use Axios through `src/lib/api-client.ts` for HTTP calls.
- The backend API URL comes from `VITE_API_URL`.
- Match the old client fallback: `http://localhost:3001/api`.
- Keep API and query helpers centralized before using them in routes or feature components.
- Prefer central TanStack Query defaults from `src/lib/query-client.ts`. Do not add per-query cache options such as `staleTime` unless the feature has a specific reason.
- Avoid object or array values as `useEffect` dependencies. Depend on stable primitives, specific functions, or derived scalar values instead. Use refs for long-lived objects such as clients when an effect should not restart because object identity changes.
- Define named props types for React components. Prefer `type ComponentNameProps = { ... }` near the component over inline parameter object types.
- Do not use underscore-prefixed local variable names. Choose explicit names or avoid binding unused values.
- Avoid leading `void` for fire-and-forget promises. Use `runInBackground` from `src/lib/async.ts` or a named handler that handles the promise.
- Avoid complex inline event handlers. Extract download logic, multi-query refreshes, and mutation preparation into named functions.
- Avoid hard-to-read inline ternaries or destructuring inside complex conditions. Use intermediate variables with clear names when the expression has business meaning.
- Use Zustand with the `immer` middleware for app and feature stores.
- Use TanStack Form with Zod schemas for editable forms and submit handlers. Keep transient non-form interaction state in Zustand when it needs to survive component boundaries or contact/session switches.
- Keep keyboard interactions predictable. In the chat composer, `/shortcut` templates should expand on Enter or Tab when a match exists; Enter should not send the raw slash command first.
- Prefer reading current input values from the event target inside keyboard handlers when the handler depends on the exact text being typed. Store/form state can lag during keydown.

## Styling

- Use Tailwind CSS for styling.
- Use shadcn/ui components for reusable UI primitives.
- This project uses shadcn with Base UI, not Radix UI.
- New shadcn components should be generated through the shadcn CLI and should continue using the Base UI setup.
- Prefer imports from `@/components/ui/*` for shadcn components and `@/lib/utils` for class utilities.
- Use existing shadcn components when they fit the interaction: buttons, inputs, dialogs, sheets, tabs, tables, dropdowns, badges, alerts, skeletons, and similar primitives should usually come from `src/components/ui`.
- Avoid heavy gradient styling. Prefer restrained surfaces using shadcn tokens, borders, contrast, spacing, and state colors. Gradients should be rare and purposeful, not a default decoration.
- `src/components/ui` is for shadcn-generated components only. Do not place custom app components there.
- Do not manually edit files inside `src/components/ui`. Treat that folder as vendor-generated code.
- If a shadcn primitive needs different behavior or presentation, create a wrapper or composed component outside `src/components/ui`.
- If a generated primitive truly needs to change at the source level, prefer regenerating it through the shadcn CLI or replacing it deliberately instead of patching the generated file in place.
- Custom components are allowed when they express product-specific composition or behavior. Put them outside `src/components/ui` and style them with Tailwind using shadcn tokens such as `bg-background`, `bg-card`, `text-muted-foreground`, `border-border`, `ring-ring`, and semantic variants.
- If custom reusable UI is needed, choose a deliberate location based on ownership: `components/layout`, a feature-local `components` folder, or a purpose-named folder such as `components/feedback` or `components/data-display`.
- Use `cn` from `@/lib/utils` for conditional Tailwind classes instead of hand-built conditional strings when classes depend on state.
- Keep operational screens compact. Avoid oversized headers, repeated explanatory copy, and stacked title/subtitle blocks when a single row or small label will do.
- Do not show redundant client/contact names in multiple places. If the selected item is already obvious from the list or context, prioritize actions, status, and useful metadata.
- Loading states should be quiet and proportional. Prefer three compact skeleton rows for lists, or a small focused placeholder for panels. Avoid noisy spinners and large fake layouts unless the page needs a full-screen initial state.
- Toasts should follow the app theme. Do not use full green/red toast backgrounds; use the normal surface with subtle status accents such as an icon or small border.
- Use shadcn sidebar primitives for app navigation. Default the desktop sidebar to collapsed/hidden, persist the user toggle state across reloads, and keep the nav flat unless the user explicitly asks for nested sections.
- For Clerk auth screens, use Clerk's built-in dark theme and keep the layout minimal. Avoid extra marketing panels or explanatory auth copy unless requested.

## Project Structure

Use this structure as the client grows:

```txt
src/
  app/
  assets/
  components/
    ui/
    layout/
  config/
  features/
  hooks/
  lib/
  routes/
  services/
  stores/
  types/
```

- `src/app`: root app composition, router setup, and app-wide providers.
- `src/assets`: static assets imported by React code.
- `src/components/ui`: generated shadcn/ui components only.
- `src/components/layout`: shell components such as sidebar, topbar, page header, and protected layout.
- `src/config`: environment-driven runtime configuration.
- `src/features`: feature-owned UI, hooks, queries, mutations, stores, and types.
- `src/hooks`: generic reusable hooks only.
- `src/lib`: low-level utilities, API client, query client, and `cn`.
- `src/routes`: thin route-level page entries.
- `src/services`: raw backend calls through Axios. Do not put React hooks here.
- `src/stores`: app-wide Zustand stores for client-side interactive state only. Feature-specific stores should live inside the owning feature.
- `src/types`: app-wide TypeScript types. Prefer feature-local types when possible.

Add new feature folders only when a feature has enough code to justify ownership boundaries.

## Dependency Direction

Follow one-way imports to avoid cyclic dependencies:

```txt
app -> routes -> features -> services/lib/components
```

- `app` can import routes, providers, config, and lib.
- `routes` can import features, layout components, and stores.
- `features` can import `components/ui`, purpose-named component folders, services, lib, stores, and types.
- Purpose-named component folders can import `components/ui`, lib, and types.
- `services` can import `lib/api-client`, feature types, and app-wide types.
- `stores` should import types and small lib helpers only.
- `lib` should not import app, routes, features, services, or stores.
- `components/ui` should import only `@/lib/utils` and external packages, and it should not be manually patched during feature work.

Do not import backward across the dependency direction. For example, services must not import UI, lib must not import feature code, and purpose-named component folders must not import routes.

Avoid barrel files such as `index.ts` while ownership boundaries are still changing. Prefer direct imports until the ownership boundaries are stable.
