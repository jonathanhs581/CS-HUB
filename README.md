# CS HUB 🚀

CS HUB is a scalable, modern **Omnichannel WhatsApp Dashboard** built for businesses to manage multiple WhatsApp numbers, automatically assign chats to human agents, and gain actionable insights through audit logging and real-time monitoring.

## 🏗️ Technology Stack
- **Backend**: Node.js (Express)
- **Frontend**: React (Vite)
- **Database**: PostgreSQL (Hosted on Supabase)
- **ORM**: Prisma
- **Real-Time Engine**: Socket.IO
- **WhatsApp API**: Baileys (Lightweight WA Web API)

## ✨ Key Features
- **Multi-Device Support**: Connect and manage multiple WhatsApp numbers simultaneously without interference from isolated sessions.
- **Auto-Assign Tickets**: Smart concurrency handling that automatically assigns incoming customer chats to the most available online agent using Prisma Transactions to prevent race conditions.
- **Asynchronous Media Handling**: Robust media download and storage mechanism capable of supporting file sizes up to 50MB using asynchronous streaming.
- **Real-Time Synchronization**: Instant socket-driven updates across all connected agents for messages, status changes, and queued conversations.
- **Detailed Audit Logging**: Comprehensive tracking of agent actions (ticket transfers, message sending, resolution) for performance metrics.
- **Singleton Connection Pooling**: Production-grade database connection management for optimal throughput on hosted environments like Supabase.

---

## 🛠️ Local Development Setup

Follow these steps to set up the project locally.

### 1. Prerequisites
- **Node.js** (v18+)
- **Supabase Account** (You will need to create a PostgreSQL database, preferably in the Singapore `ap-southeast-1` region for low latency)

### 2. Configure Environment Variables
Inside the `server/` directory, create a `.env` file based on the provided example. You must supply your Supabase connection strings here:

```env
# server/.env

# The standard database connection URL used by Prisma for regular queries
DATABASE_URL="postgresql://postgres.[YOUR_PROJECT_REF]:[YOUR_PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"

# the direct connection URL used for running migrations and pushing schemas
DIRECT_URL="postgresql://postgres.[YOUR_PROJECT_REF]:[YOUR_PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"

# Other configuration
PORT=3001
NODE_ENV=development

# Supabase Storage Configuration (For Media Uploads)
SUPABASE_PROJECT_URL="https://[YOUR_PROJECT_ID].supabase.co"
SUPABASE_ANON_KEY="your-anon-key-here"
```

### 3. Cloud Storage Setup (Supabase)
CS HUB uses Supabase Storage to store all incoming and outgoing WhatsApp media (images, documents, videos). 
To ensure media formatting works and the backend can upload efficiently:

1. Open your Supabase Dashboard and go to **Storage**.
2. Create a new bucket and name it exactly `whatsapp-media`.
3. Set the bucket as **Public** so that the frontend can read the images directly.
4. Go to **Storage Configuration -> Policies** and create a new policy for the `whatsapp-media` bucket:
   - **Allowed Operations**: `SELECT` and `INSERT`.
   - **Target Roles**: `anon` or `public` (this allows the backend and frontend to safely insert media using the anonymous API key).

### 4. Backend Setup & Database Sync
Navigate to the server directory, install dependencies, and sync the Prisma schema to your remote Supabase database:

```bash
cd server
npm install

# Push the Prisma schema to create tables and indexes on Supabase
npx prisma db push
```

### 5. Running the Dashboard
You need to run both the backend server and the frontend client simultaneously.

**Start the Backend Server (Term 1):**
```bash
cd server
npm run dev
```
*The server runs on `http://localhost:3001`*

**Start the Frontend Client (Term 2):**
```bash
cd client
npm install
npm run dev
```
*The frontend runs on `http://localhost:5173`*

---

## 📖 Usage Guide

1. Open your browser and navigate to **http://localhost:5173**
2. Use the default Super Admin credentials to log in:
   - **Email:** `admin@wadashboard.com`
   - **Password:** `Admin1234!`
3. Click the **"Add Number"** icon on the sidebar and enter a session name (e.g. "Support WA").
4. A QR Code will appear. Scan it using your WhatsApp application (Settings → Linked Devices → Link a Device).
5. Once connected, your device will begin syncing incoming chats to the dashboard!
