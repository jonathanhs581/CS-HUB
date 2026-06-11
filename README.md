# CS-HUB

CS-HUB is an omnichannel WhatsApp customer service dashboard for small teams that need shared inbox workflows, ticket assignment, SLA tracking, and operational analytics.

The project is designed around a managed deployment model: a backend service handles WhatsApp sessions, media storage, authentication, and tenant-scoped business data, while the frontend provides the daily workspace for owners, supervisors, and agents.

## Status

CS-HUB is under active development and is intended for managed pilot deployments. Review the production checklist before using it with real customer data.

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
| `client-next/` | Main React/Vite frontend |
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

Install backend dependencies and prepare the database:

```bash
cd server
bun install
bun run db:push
```

Install frontend dependencies:

```bash
cd client-next
bun install
```

Run the backend:

```bash
cd server
bun run dev
```

Run the frontend:

```bash
cd client-next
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
