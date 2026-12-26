# CS-HUB

**A shared WhatsApp inbox for small support teams.** Agents can pick up a conversation, leave a private note and transfer the ticket without losing its history.

[Ticket routing](server/utils/autoAssign.ts) · [Automated tests](server/tests/assignment.test.js) · [Local setup](#local-development) · [Pilot checklist](docs/pilot-smoke-test.md)

![CS-HUB landing page on desktop](qa/browser-act/landing-playwright-desktop-viewport.png)

## How a ticket reaches an agent

With automatic assignment enabled, the server checks which agents in the team are online and below their ticket limit. It chooses the agent with the fewest open tickets.

| Agent | Status | Open tickets | Outcome with a limit of five |
| --- | --- | --- | --- |
| Nadia | Online | 3 | Available |
| Bima | Online | 1 | Receives the next ticket |
| Dian | Offline | 0 | Skipped |

If no one is available, the ticket stays unassigned. When two workers try to assign the same conversation, the database update only succeeds while the conversation is still unassigned. Only the worker that changes the row sends the assignment notification.

```mermaid
flowchart LR
    WA[WhatsApp] --> B[Baileys] --> S[Bun and Express]
    S <-->|Prisma| DB[(PostgreSQL)]
    S <-->|API and Socket.IO| UI[React inbox]
    S --> M[Supabase Storage]
    UI --> C[Clerk authentication]
```

## Project status

Independent project under development. It has not been used by a business in production. The [browser QA report](qa/browser-act/report.md) covers the landing page and sign-in redirect. Authenticated workflows still need a pilot smoke test.

## Features

- Multiple WhatsApp session management through Baileys.
- Shared inbox with ticket lifecycle, assignment, transfer, notes, and close actions.
- Role-based access for super admin, supervisor, agent, and pending users.
- Real-time Socket.IO updates for messages, user status, assignments, and ticket events.
- SLA settings, monitoring views, audit logs, canned responses, and executive analytics.
- Private media upload and download flow through authenticated backend routes.
- Production-oriented health and readiness endpoints.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Backend | Bun, Express, Socket.IO |
| Database | PostgreSQL, Prisma |
| Auth | Clerk |
| Storage | Supabase Storage |
| Realtime | Socket.IO |
| WhatsApp | Baileys |

## Repository Layout

| Path | Description |
|---|---|
| `client-next/` | Active React/Vite frontend used by CI |
| `client/` | Earlier frontend, kept for reference |
| `server/` | Express API, Socket.IO server, Prisma schema, WhatsApp session runtime |
| `docs/` | Operational and pilot-readiness documentation |
| `qa/` | Local QA artifacts and reports |

## Prerequisites

- Bun latest stable.
- Node.js 18 or newer.
- PostgreSQL database, Supabase recommended for hosted pilot deployments.
- Clerk application for authentication.
- Supabase Storage bucket for private WhatsApp media.

## Environment Setup

Create backend and frontend env files from the examples:

```bash
cp server/.env.example server/.env
cp client-next/.env.example client-next/.env
```

Backend secrets must stay in `server/.env` only. Do not expose `DATABASE_URL`, `DIRECT_URL`, `CLERK_SECRET_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` to frontend hosting.

Frontend env values must only use publishable keys or public URLs.

## Local Development

Start each terminal at the repository root. Fill in both environment files first. Use a disposable development database for schema setup. For a managed pilot, follow the [runbook](docs/runbook.md).

**Terminal 1 · API**

```sh
cd server
bun install --frozen-lockfile
bun run prisma:generate
bun run db:push
bun run dev
```

**Terminal 2 · Web**

```sh
cd client-next
bun install --frozen-lockfile
bun run dev
```

Default local URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

## First Run

1. Open the frontend.
2. Sign up with Clerk.
3. Use the email configured in `CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL` to bootstrap the first super admin.
4. Add a WhatsApp session from the dashboard.
5. Scan the QR code using WhatsApp Linked Devices.
6. Invite supervisors or agents from the users page.

## Verification

Run these commands from the repository root after installation.

```sh
(cd server && bun run typecheck && bun test tests && bun audit --audit-level=moderate)
(cd client-next && bun run typecheck && bun run build && bun audit --audit-level=moderate)
```

The routing tests simulate database operations and socket notifications. The [tenant checks](server/tests/tenant-scope.static.test.js) inspect source files and migrations. Neither suite requires a live WhatsApp number. Use the [smoke test](docs/pilot-smoke-test.md) for a connected environment.

## Production Notes

Before deploying a pilot:

- Configure strict backend and frontend environment variables.
- Use private Supabase Storage for media.
- Confirm `CORS_ORIGIN` only includes trusted frontend origins.
- Run typecheck and build for both app surfaces.
- Run a secret scan before making the repository public or deploying production credentials.
- Review [docs/production-readiness.md](docs/production-readiness.md).

## Security

Please read [SECURITY.md](SECURITY.md) before reporting vulnerabilities or handling production credentials.

## License

No open-source license has been granted yet. All rights are reserved by the repository owner unless a license file is added later.
