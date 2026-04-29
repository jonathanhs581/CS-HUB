# CS HUB

CS HUB is a scalable, modern **Omnichannel WhatsApp Customer Service Dashboard** that enables businesses to manage multiple WhatsApp numbers from a single platform, with intelligent chat routing, SLA tracking, and real-time analytics.

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19 + TypeScript + Tailwind CSS + shadcn/ui |
| **Backend** | Node.js + Express + Socket.IO |
| **Database** | PostgreSQL (Supabase) + Prisma ORM |
| **WhatsApp** | Baileys (multi-session engine) |
| **Auth** | Clerk (JWT-based enterprise identity) |
| **Storage** | Supabase Cloud Storage (media up to 50 MB) |
| **State** | TanStack Query + Zustand + Immer |

## Key Features

- **Multi-WhatsApp Management** — Connect unlimited WhatsApp numbers, each isolated by session
- **Smart Auto-Assignment** — Least-busy agent routing with configurable capacity (default: 20 tickets/agent)
- **Ticket Lifecycle with Strict SLA** — 2-tier SLA timers (yellow: 15 min, red: 60 min), auto-resets on new message after close
- **First Response Time (FRT)** — Measured per ticket with day-over-day trend analysis
- **Channel Isolation** — Contacts and messages separated per WhatsApp number with unique ticket prefixes
- **Real-Time Synchronization** — Instant Socket.IO updates for messages, status changes, and assignments
- **Executive Dashboard** — Live KPIs: queue count, SLA breaches, hourly traffic, agent leaderboard
- **Monitoring Panel** — Real-time agent workload, unassigned queue, and live activity feed
- **Full Audit Trail** — Every action logged with user identity, timestamp, and IP address
- **Canned Responses** — Quick reply templates with keyboard shortcuts
- **Dark/Light Theme** — Persistent theme toggle
- **Media Handling** — Async download and cloud storage up to 50 MB per file
- **Crash Recovery** — Exponential backoff reconnection, periodic health checks, crash logging

## Role-Based Access

| Role | Access |
|---|---|
| **Super Admin** | Full control: sessions, users, settings, audit logs |
| **Supervisor** | Monitoring, analytics, canned responses, ticket reassignment |
| **Agent** | Assigned conversations only — send messages, notes, close/transfer |
| **Unset** | Blocked until admin activates account |

## Project Structure

```
Power-AI/
├── client-next/       # Active frontend (React 19 + TypeScript)
├── client/            # Legacy frontend (deprecated)
├── server/            # Backend (Node.js + Express)
│   ├── prisma/        # Database schema and migrations
│   ├── routes/        # API route handlers
│   ├── middleware/     # Auth and role middleware
│   ├── utils/         # Helpers (audit logger, auto-assign, etc.)
│   └── index.js       # Server entry point
└── package.json       # Root package (shared dependencies)
```

## Local Development Setup

### 1. Prerequisites
- **Node.js** (v18+)
- **Supabase Account** — PostgreSQL database (recommended: `ap-southeast-1` region)
- **Clerk Account** — For authentication (create an application at [clerk.com](https://clerk.com))

### 2. Configure Server Environment

Create a `.env` file in the `server/` directory:

```env
# server/.env

# Supabase Database (Prisma)
DATABASE_URL="postgresql://postgres.[PROJECT_REF]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[PROJECT_REF]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"

# Supabase Storage (Media Uploads)
SUPABASE_PROJECT_URL="https://[PROJECT_ID].supabase.co"
SUPABASE_ANON_KEY="your-anon-key-here"

# Clerk Backend
CLERK_SECRET_KEY="sk_test_..."
CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL="your-email@example.com"

# Server
PORT=3001
NODE_ENV=development
CORS_ORIGIN="http://localhost:5173"
```

### 3. Configure Client Environment

Create a `.env` file in the `client-next/` directory:

```env
# client-next/.env

VITE_API_URL=http://localhost:3001/api
VITE_CLERK_PUBLISHABLE_KEY="pk_test_..."
VITE_SUPABASE_URL="https://[PROJECT_ID].supabase.co"
VITE_SUPABASE_ANON_KEY="your-anon-key-here"
```

### 4. Supabase Storage Setup

1. Open your Supabase Dashboard and go to **Storage**.
2. Create a bucket named `whatsapp-media`.
3. Set the bucket as **Public**.
4. Under **Storage > Policies**, create a policy for `whatsapp-media`:
   - **Allowed Operations**: `SELECT` and `INSERT`
   - **Target Roles**: `anon` or `public`

### 5. Install Dependencies and Sync Database

```bash
# Server
cd server
npm install
npx prisma db push

# Client
cd client-next
npm install
```

### 6. Run the Application

**Start the Backend Server:**
```bash
cd server
npm run dev
```
*Runs on `http://localhost:3001`*

**Start the Frontend Client:**
```bash
cd client-next
npm run dev
```
*Runs on `http://localhost:5173`*

## Usage

1. Open **http://localhost:5173** in your browser.
2. Sign up via Clerk (the first user matching `CLERK_BOOTSTRAP_SUPER_ADMIN_EMAIL` becomes Super Admin).
3. Click **"Add Number"** on the dashboard and enter a session name (e.g. "Sales WA").
4. A QR code will appear. Scan it using WhatsApp (Settings > Linked Devices > Link a Device).
5. Once connected, incoming chats sync to the dashboard automatically.
6. Invite agents via the **Users** page — they will receive a Clerk email invitation.

## API Endpoints

| Endpoint | Auth | Roles |
|---|---|---|
| `GET /api/health` | Public | — |
| `GET /api/auth/me` | Bearer | Any |
| `PATCH /api/auth/status` | Bearer | Any |
| `GET/POST /api/sessions` | Bearer | GET: Any, POST: super_admin |
| `GET /api/sessions/assigned` | Bearer | Any |
| `GET/PATCH /api/sessions/:id/contacts/:jid/*` | Bearer | Role-scoped |
| `GET/PATCH/DELETE /api/users` | Bearer | super_admin |
| `GET/PATCH /api/settings` | Bearer | super_admin |
| `GET/POST/PATCH/DELETE /api/canned-responses` | Bearer | GET: Any, CUD: super_admin, supervisor |
| `GET /api/audit-logs` | Bearer | super_admin |
| `GET /api/monitoring/*` | Bearer | super_admin, supervisor |
| `GET /api/dashboard/summary` | Bearer | super_admin, supervisor |
