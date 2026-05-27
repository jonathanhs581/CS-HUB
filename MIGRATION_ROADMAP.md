# CS HUB — Enterprise Migration Roadmap

This document outlines the phased improvement plan from MVP development to production-scale (enterprise-ready).

> **STATUS:** In Progress
> **RULE:** Complete one phase at a time. Do not skip phases.

---

## Phase 1: Foundation (Data & Auth)

- [x] **Step 1.1: Migrate Database to Supabase (PostgreSQL + Prisma)**
  - PostgreSQL hosted on Supabase with Prisma ORM.
  - Singleton connection pooling via PgBouncer.
  - All CRUD operations use Prisma with async/await.
  - 10 database models: sessions, contacts, messages, users, internal_notes, audit_logs, canned_responses, system_settings, ticket_history, agent_state_logs.

- [x] **Step 1.2: Clerk Authentication Integration**
  - Replaced legacy auth with Clerk (JWT-based enterprise identity).
  - Role-based access control: super_admin, supervisor, agent, unset.
  - Socket.IO authentication via Clerk tokens.
  - Clerk invitation flow for user onboarding.

- [x] **Step 1.3: Move Baileys Auth State from Filesystem to Database**
  - Custom Prisma-backed auth state adapter implemented in `server/utils/authState.ts`.
  - Baileys sessions now use `auth_creds` and `auth_keys` tables instead of `/auth_sessions`.
  - Session restore checks database auth before reconnecting WhatsApp sessions.
  - Test: server TypeScript check passes after Prisma Client generation.

---

## Phase 2: Code Robustness (Anti-Crash & Type Safety)

- [x] **Step 2.1: Migrate Server to TypeScript**
  - All 24 production files converted from `.js` to `.ts` (0 type errors).
  - `tsx` used for dev (`tsx watch`) and production (`tsx`) — no separate build step.
  - Strict mode with `noImplicitAny: false` for gradual typing.
  - ES Modules for `.ts` files; test/debug `.js` files preserved.
  - Type declarations for Express `Request.user` and `Application.get('io')`.
  - `sessionManager.ts` split into 3 focused modules (955 → 443 + 286 + 87 lines).

- [x] **Step 2.2: Global Error Handlers & Crash Recovery**
  - `unhandledRejection` handler — logs but does not crash the server.
  - `uncaughtException` handler — tracks sequential crashes (3 in 30s = shutdown).
  - Crash log file (`crash.log`) for post-mortem debugging.
  - Graceful shutdown with connection drain and DB state preservation.

- [x] **Step 2.3: Client TypeScript React Migration**
  - `client-next` is fully TypeScript with React 19 + Vite 8.
  - shadcn/ui components with Base UI (not Radix).
  - TanStack Query for server state, Zustand + Immer for client state.
  - TanStack Form + Zod for form validation.
  - Legacy `client` folder is deprecated.

---

## Phase 3: Scalability (High-Load Message Queue)

*Handles traffic spikes when hundreds/thousands of chats arrive simultaneously.*

- [ ] **Step 3.1: Install Redis and BullMQ**
  - Set up Redis locally (WSL / Docker) for development.
  - Integrate BullMQ message queue library.

- [ ] **Step 3.2: Queue Worker Architecture**
  - Replace direct DB writes inside Baileys `messages.upsert` handler.
  - Enqueue with `Queue.add('incoming-chat', data)`.
  - Create a dedicated Node.js worker that pulls from the queue and writes to Supabase safely.

---

## Phase 4: Microservices (Independent Scaling)

*Separate the brain and hands so UI performance is not affected by bot/engine workloads.*

- [ ] **Step 4.1: Decouple into 3 Services**
  1. **Dashboard Frontend** — React / Vite UI only.
  2. **WhatsApp Bot Worker** — Baileys engine + Redis queue only.
  3. **WebSocket API Server** — Socket.IO, auth manager, and REST API.

---

## Phase 5: Go Live (Production Deployment)

*Ship the service to the internet for client and agent access.*

- [ ] **Step 5.1: Deployment Configuration**
  - Separate `.env` for Development, Staging, and Production.
  - Deploy **Dashboard Frontend** to **Vercel**.
  - Deploy **WhatsApp Bot Worker & API Server** to **Railway / Render / VPS**.
  - Add HTTPS enforcement (HSTS via Helmet).

- [ ] **Step 5.2: Production Monitoring**
  - Integrate error tracking (e.g. Sentry) for crash alerts.
  - Replace `console.log` with structured logging service.
  - Set up uptime monitoring and alerting.

---

## Completed Features (Built During MVP Phase)

- [x] Multi-WhatsApp session management with QR scanning
- [x] Smart auto-assignment (least-busy agent routing)
- [x] Ticket lifecycle with strict SLA (yellow/red thresholds)
- [x] First Response Time (FRT) tracking with day-over-day trend
- [x] Real-time updates via Socket.IO
- [x] Full audit trail (user, action, IP, timestamp)
- [x] Executive dashboard with live KPIs, hourly traffic, agent leaderboard
- [x] Monitoring panel with live activity feed
- [x] Dark/light theme toggle with persistent preference
- [x] Canned responses (quick reply templates)
- [x] Media upload to Supabase Storage (up to 50MB)
- [x] Periodic health check (revives dead sessions every 2 minutes)
- [x] Exponential backoff reconnection (up to 10 attempts per session)
