# CS-HUB Production Readiness

Dokumen ini adalah checklist dasar untuk pilot berbayar UMKM. Fokusnya kesiapan operasional bertahap, bukan refactor besar atau tenant isolation.

## Environment Separation

Gunakan environment terpisah untuk development, staging, dan production. Jangan pakai database, Clerk app, Supabase project, atau storage bucket production untuk development.

Server:

```env
APP_ENV=production
NODE_ENV=production
PORT=3001
CORS_ORIGIN=https://app.example.com
DATABASE_URL=postgresql://...
DIRECT_URL=postgresql://...
SUPABASE_PROJECT_URL=https://example.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
CLERK_SECRET_KEY=...
CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL=owner@example.com
CLERK_INVITE_REDIRECT_URL=https://app.example.com
WA_QUERY_TIMEOUT_MS=60000
WA_CONNECT_TIMEOUT_MS=30000
```

Client:

```env
VITE_API_URL=https://api.example.com/api
VITE_CLERK_PUBLISHABLE_KEY=...
VITE_SUPABASE_URL=https://example.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_SENTRY_DSN=...
```

Rules:

- `SUPABASE_SERVICE_ROLE_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`, and `DIRECT_URL` stay on the backend only.
- Client may only receive `VITE_*` values that are safe for browsers.
- Staging should mirror production topology with separate credentials.
- `APP_ENV=staging` and `APP_ENV=production` enable strict server startup validation.
- Production logs must not print request body, auth tokens, cookies, raw query strings, database URLs, or service-role keys.

## Backend Deploy Checklist

1. Install dependencies with `bun install --frozen-lockfile` inside `server/`.
2. Validate TypeScript with `bun run typecheck`.
3. Confirm strict server env validation passes for `APP_ENV=production`.
4. Back up the production database or confirm provider point-in-time recovery.
5. Run Prisma migrations with `bun run migrate:deploy`.
6. Start the server with `bun run start`.
7. Check liveness: `GET /api/health` returns 200.
8. Check readiness: `GET /api/ready` returns 200 only after DB initialization succeeds.
9. Confirm `Strict-Transport-Security` header is present in responses (enabled by Helmet).
10. Confirm Socket.IO clients can reconnect after deploy.
11. Confirm WhatsApp sessions restore or show actionable disconnected/scanning status.

Do not run `prisma db push` against production. Use `migrate:deploy` only.

## Client Deploy Checklist

1. Install dependencies with `bun install --frozen-lockfile` inside `client-next/`.
2. Validate TypeScript with `bun run typecheck`.
3. Build with `bun run build`.
4. Deploy `client-next/dist/` to static hosting.
5. Confirm the production `VITE_API_URL` points to the backend `/api` base URL.
6. Confirm Clerk allowed origins/redirect URLs include the production client URL.
7. Run the [CS-HUB Pilot Smoke Test](pilot-smoke-test.md).

## Prisma Migration Flow

Development:

```bash
cd server
bun run migrate:dev
```

Production:

```bash
cd server
bun run migrate:deploy
```

Production migration guardrails:

- Review generated SQL before deploy when a migration touches existing columns or constraints.
- Prefer additive migrations for pilot releases.
- Backfill data in a separate, repeatable script when needed.
- Keep `DIRECT_URL` available for Prisma migrations and `DATABASE_URL` for runtime pooled connections.

## Health And Readiness

- `/api/health` is liveness. It should stay lightweight and return 200 while the process is alive.
- `/api/ready` is readiness. It returns 503 while startup is running, while shutdown is in progress, or when the DB ping fails.
- Load balancers and container platforms should use `/api/ready` before sending traffic.
- Monitoring can alert on repeated `/api/ready` failures, not on a single transient failure during deploy.

## Runtime Reliability Notes

- Startup DB failure is fatal by design. The process exits so the process manager can restart it.
- WhatsApp session restore is non-fatal. A failed restore is logged and the server remains available for admin intervention.
- Graceful shutdown closes HTTP, disconnects sockets, stops WhatsApp session health checks, and disconnects Prisma.
- Vite large chunk warnings are non-blocking for pilot deploys. If they become noisy or load time regresses, split heavy route components with `React.lazy` and route-level dynamic imports.

## Supabase Free-Tier Keep Alive

The repository includes `.github/workflows/keep-alive.yml` to reduce the chance of Supabase Free-tier auto-pausing after inactivity. The workflow runs daily and can wake the project in either of these ways:

- Preferred: set `KEEP_ALIVE_READY_URL` to the deployed backend readiness URL, for example `https://api.example.com/api/ready`. This endpoint runs a lightweight `SELECT 1` through Prisma.
- Fallback/direct: set both `SUPABASE_PROJECT_URL` and `SUPABASE_SERVICE_ROLE_KEY` as GitHub Actions secrets. The workflow calls `system_settings?select=key&limit=1` through Supabase REST.
- Backward-compatible secret names `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are also accepted by the workflow.

Do not expose `SUPABASE_SERVICE_ROLE_KEY` in frontend hosting or client code. Store it only in backend environment variables and GitHub Actions secrets.
