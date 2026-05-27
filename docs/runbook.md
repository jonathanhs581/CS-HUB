# CS-HUB Runbook

This document provides operational guidelines for running, deploying, and maintaining the CS-HUB dashboard during the SMB Pilot.

## 1. Startup Instructions

This project exclusively uses **Bun** as its package manager and runtime. Do NOT use `npm`.

### Local Development

1. Install dependencies:
   ```bash
   bun install
   ```
2. Start the backend:
   ```bash
   cd server
   bun run dev
   ```
3. Start the frontend:
   ```bash
   cd client-next
   bun run dev
   ```

### Production Build

```bash
cd client-next
bun run build
```

## 2. Monitoring & Alerts

### Sentry
- Sentry is integrated into the Express backend and React client.
- Ensure `SENTRY_DSN` is configured for the backend and `VITE_SENTRY_DSN` is configured for the frontend.
- Check the Sentry dashboard for stack traces and user impact analysis.

### UptimeRobot
- Configure it to ping `GET /api/ready` every 5 minutes.
- `/api/ready` verifies that startup is complete and the database responds to a lightweight query.
- Alerts are sent to the admin email if the endpoint returns non-200 or times out.

## 3. Database Management

### Supabase Free Tier Limitations
The pilot uses Supabase Free, which can pause projects after inactivity.
- **Keep-Alive**: UptimeRobot or `.github/workflows/keep-alive.yml` should ping `/api/ready` so the database receives a lightweight query.
- **Manual Backups**: Supabase Free does not support automated daily PITR backups. Before significant go-live milestones, perform a manual pg_dump:
  ```bash
  pg_dump -U postgres -h [db.hostname.supabase.co] -p 5432 -d postgres > backup.sql
  ```

## 4. Deployment

### Backend (Railway)
- The backend runs on Railway. 
- Deployment is triggered automatically via GitHub integration on pushes to the `main` branch.
- **Commands**: Railway uses the `bun` buildpack or Dockerfile automatically. Ensure `bun run start` is set as the start command.

### Frontend (Vercel)
- The frontend is hosted on Vercel.
- Vercel automatically detects the Vite/React project and handles the build process.
- **Environment**: Ensure `VITE_API_URL` points to the Railway backend URL.
