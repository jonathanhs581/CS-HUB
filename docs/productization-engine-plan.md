# CS-HUB Productization Engine Plan

Dokumen ini adalah rencana paling kecil dan bertahap untuk mengubah CS-HUB dari dashboard internal/single-business menjadi produk yang bisa dijual sebagai managed WhatsApp customer service platform.

Fokus dokumen ini bukan landing page, pricing, atau marketing. Fokusnya adalah engine, isolation, dashboard internal, dan arsitektur supaya customer tidak pernah menyentuh data, WhatsApp session, atau konfigurasi milik bisnis lain.

## Prinsip Utama

1. Tidak ada customer yang boleh memakai WhatsApp milik CS-HUB.
2. Tidak ada customer yang boleh melihat data customer lain.
3. Tidak ada user customer yang boleh punya akses platform-wide.
4. Semua query data operasional harus punya batas tenant.
5. WhatsApp session, auth state, contact, message, media, ticket, setting, audit, dan canned response harus jelas milik siapa.
6. Jangan langsung lompat ke microservices besar. Mulai dari boundary data yang benar.
7. Setiap fase harus punya validasi sebelum lanjut.

## Definisi Target

### Tenant

Tenant adalah bisnis/customer yang memakai CS-HUB.

Contoh:
- Toko A
- Klinik B
- Travel C

Setiap tenant punya:
- nomor WhatsApp sendiri
- user sendiri
- role sendiri
- session WhatsApp sendiri
- contact/customer sendiri
- message sendiri
- setting SLA sendiri
- canned response sendiri
- audit log sendiri

### Platform Admin

Platform admin adalah tim internal CS-HUB.

Platform admin boleh:
- melihat daftar tenant
- melihat health tenant
- membantu onboarding
- suspend tenant
- melihat status WA session
- membaca log operasional yang diperlukan

Platform admin tidak sama dengan `super_admin` customer.

### Tenant User

Tenant user adalah user milik bisnis/customer.

Role tenant:
- `tenant_owner`
- `tenant_supervisor`
- `tenant_agent`
- `tenant_unset`

Role platform:
- `platform_admin`
- `platform_operator`

## Kondisi Sekarang

Berdasarkan schema saat ini:

- `Session` belum punya `tenantId`.
- `Contact` belum punya `tenantId`.
- `Message` belum punya `tenantId`.
- `User` belum punya `tenantId`.
- `InternalNote` belum punya `tenantId`.
- `AuditLog` belum punya `tenantId`.
- `CannedResponse` belum punya `tenantId`.
- `SystemSetting` masih global.
- `TicketHistory` belum punya `tenantId`.
- `AgentStateLog` belum punya `tenantId`.
- `AuthCreds` dan `AuthKey` hanya keyed by `sessionId`.

Kesimpulan:

CS-HUB saat ini cocok untuk demo dan pilot internal terkontrol, tetapi belum aman sebagai produk multi-customer.

## Realitas Saat Ini

Kondisi aktual produk:

- belum ada customer aktif
- belum ada tester eksternal
- user aktif praktis hanya founder/operator
- data existing bisa dianggap data internal/demo
- belum perlu migrasi kompleks untuk melindungi banyak tenant existing

Konsekuensi:

1. Jangan over-engineer.
2. Jangan langsung bikin `TenantMembership` multi-tenant user kalau belum dibutuhkan.
3. Jangan langsung pecah microservices.
4. Jangan bikin billing, plan enforcement, atau self-serve onboarding.
5. Fokus pada boundary minimum agar customer pertama tidak pernah menyentuh data/WA milik operator.

Lean target:

- satu default tenant untuk data internal saat ini
- satu tenant per customer baru
- satu user hanya berada di satu tenant untuk tahap awal
- platform admin cukup berupa flag/role internal yang sangat terbatas
- Redis/BullMQ dan Docker tetap ditunda sampai tenant boundary dasar stabil

## Non-Goals Untuk Tahap Awal

Jangan kerjakan ini dulu:

- Landing page baru.
- Pricing automation.
- Billing gateway.
- Full self-serve signup.
- Multi-region deployment.
- Kubernetes.
- Split ke banyak service.
- Rewrite total backend.
- WhatsApp Official API migration.

## Roadmap Mikro

### Phase 0: Freeze dan Audit Baseline

Tujuan: tahu persis titik global yang harus dipisah.

Scope kecil:

1. Buat daftar semua Prisma model.
2. Tandai model yang perlu `tenantId`.
3. Tandai model yang boleh tetap platform-global.
4. Audit semua route backend.
5. Audit semua socket event.
6. Audit semua helper yang membaca data global.
7. Audit semua frontend query yang mengasumsikan satu bisnis.

Output:

- matrix model ownership
- matrix route ownership
- matrix socket event ownership
- daftar query paling berisiko

Validasi:

- Tidak ada code behavior berubah.
- `bun run typecheck` server pass.
- `bun run typecheck` client pass.

### Phase 1: Tenant Model Tanpa Mengubah Behavior

Tujuan: menambahkan konsep tenant paling dasar tanpa langsung memecahkan app.

Perubahan kecil:

1. Tambah model `Tenant`.
2. Tambah field `tenantId` nullable dulu ke model utama.
3. Tambah default tenant untuk data yang sudah ada.
4. Buat seed/migration untuk memasukkan data existing ke default tenant.
5. Tambah helper `getDefaultTenantId()` untuk transisi.

Model yang perlu `tenantId`:

- `Session`
- `Contact`
- `Message`
- `User`
- `InternalNote`
- `AuditLog`
- `CannedResponse`
- `SystemSetting`
- `TicketHistory`
- `AgentStateLog`
- `AuthCreds`
- `AuthKey`

Catatan:

- Pada fase ini `tenantId` boleh nullable untuk migration aman.
- Setelah semua data backfilled, baru dibuat required.

Validasi:

- Prisma migration berhasil di database lokal.
- Semua existing feature tetap jalan untuk default tenant.
- Tidak ada perubahan UI yang terlihat.

### Phase 2: Tenant Context Middleware

Tujuan: setiap request punya tenant context yang jelas.

Perubahan kecil:

1. Tambah `tenantId` ke user context setelah auth.
2. Buat middleware `requireTenantContext`.
3. Platform admin boleh memilih tenant aktif.
4. Tenant user otomatis memakai tenant miliknya.
5. Block request tenant user tanpa tenant.

Rules:

- `tenant_agent` hanya boleh tenant sendiri.
- `tenant_supervisor` hanya boleh tenant sendiri.
- `tenant_owner` hanya boleh tenant sendiri.
- `platform_admin` boleh akses tenant lain hanya melalui endpoint platform/internal.

Validasi:

- User tanpa tenant tidak bisa masuk dashboard tenant.
- Tenant user tidak bisa request data tenant lain walaupun menebak id.
- Platform admin endpoint tetap terpisah dari endpoint tenant.

### Phase 3: Scope Route Backend Per Tenant

Tujuan: semua route operasional membaca dan menulis data dalam tenant yang sama.

Urutan paling kecil:

1. Scope `/api/sessions`.
2. Scope contact list.
3. Scope messages.
4. Scope media upload.
5. Scope notes.
6. Scope assignment.
7. Scope ticket close/reopen.
8. Scope canned responses.
9. Scope settings.
10. Scope monitoring.
11. Scope dashboard metrics.
12. Scope audit logs.

Contoh aturan:

- `findMany({ where: { tenantId } })`
- `findUnique` yang kritis diganti `findFirst({ where: { id, tenantId } })`
- unique constraint yang sebelumnya global harus ditinjau ulang.

Unique constraint yang perlu berubah:

- `User.email` mungkin tetap global jika satu email hanya boleh satu account.
- `CannedResponse.shortcut` harus unique per tenant, bukan global.
- `Contact.sessionId + jid` tetap valid karena session sudah milik tenant.
- `ticketNumber` perlu dipastikan tidak tabrakan antar tenant, atau dibuat unique per tenant.

Validasi:

- Tenant A tidak bisa melihat sessions Tenant B.
- Tenant A tidak bisa fetch messages Tenant B.
- Tenant A tidak bisa download media Tenant B.
- Tenant A tidak bisa melihat audit Tenant B.

### Phase 4: Scope Socket Room Per Tenant

Tujuan: realtime event tidak bocor antar tenant.

Perubahan kecil:

1. Tambah tenant room, contoh `tenant:{tenantId}`.
2. User join room tenant setelah socket auth.
3. Agent join room personal/user.
4. Session events dikirim ke tenant yang benar.
5. QR event dikirim hanya ke owner/supervisor/platform admin yang berwenang.

Event yang harus dicek:

- `qr`
- `connection-status`
- `new-message`
- `message-sent`
- `message-error`
- `contact-assigned`
- `ticket-closed`
- `ticket-reopened`
- `role-changed`
- monitoring invalidation events

Validasi:

- Browser tenant A tidak menerima event tenant B.
- QR tenant A tidak pernah muncul di tenant B.
- Agent hanya menerima event assignment yang relevan.

### Phase 5: WhatsApp Session Ownership

Tujuan: WhatsApp session benar-benar milik tenant tertentu.

Perubahan kecil:

1. `Session` wajib punya `tenantId`.
2. `AuthCreds` wajib punya `tenantId`.
3. `AuthKey` wajib punya `tenantId`.
4. Active session map tetap keyed by `sessionId`, tetapi setiap operation memverifikasi tenant.
5. Restore sessions dikelompokkan per tenant.
6. Delete session hanya boleh oleh tenant owner/supervisor atau platform admin internal.

Validasi:

- Tenant A tidak bisa restore/delete session Tenant B.
- `sendMessage` memverifikasi session milik tenant request.
- WA reconnect logs menyebut tenant/session supaya ops bisa trace.

### Phase 6: Media Storage Isolation

Tujuan: media tenant tidak bercampur secara path dan akses.

Perubahan kecil:

1. Storage path pakai `tenantId/sessionId/...`.
2. Media metadata menyimpan `tenantId`.
3. Media proxy wajib cek tenant dan assignment.
4. Existing media lama dimapping ke default tenant.

Validasi:

- URL media Tenant A tidak bisa dipakai Tenant B.
- Agent Tenant A tidak bisa download file Tenant B.
- Platform admin bisa melihat metadata untuk support, bukan otomatis semua content.

### Phase 7: Platform Ops Dashboard Minimal

Tujuan: CS-HUB punya dashboard internal untuk memantau customer.

Jangan bikin lengkap dulu. Mulai dari minimal.

Halaman pertama:

- daftar tenant
- status tenant: active, suspended, onboarding
- jumlah user
- jumlah WhatsApp session
- status WA: connected, disconnected, reconnecting, qr_pending
- message volume hari ini
- last error
- last activity

Actions minimal:

- create tenant
- edit tenant name/status
- suspend tenant
- open tenant support view

Jangan dulu:

- billing automation
- plan enforcement kompleks
- analytics terlalu detail

Validasi:

- Platform admin bisa melihat semua tenant.
- Tenant user tidak bisa membuka platform dashboard.
- Suspend tenant memblokir login/operation tenant tersebut.

### Phase 8: Queue Worker Dengan Redis/BullMQ

Tujuan: message processing tidak membebani API process dan burst satu tenant tidak mengganggu tenant lain.

Kerjakan setelah tenant boundary stabil.

Queue awal:

- `incoming-message`
- `outgoing-message`
- `media-upload`
- `audit-log`
- `session-health`

Job payload wajib punya:

- `tenantId`
- `sessionId`
- `jid` jika relevan
- `messageId` jika relevan
- retry count
- idempotency key

Service awal:

- API server tetap menerima HTTP/socket.
- WA/session process bisa tetap satu process dulu.
- Worker process menjalankan job async.
- Redis menjadi queue backend.

Validasi:

- Job Tenant A tidak memproses data Tenant B.
- Retry tidak menciptakan duplicate message.
- Jika worker mati, API tetap hidup.
- Jika Redis down, behavior gagal dengan error yang jelas.

### Phase 9: Dockerization

Tujuan: deployment lebih konsisten setelah service mulai lebih dari satu.

Docker services awal:

- `api`
- `worker`
- `redis`

External managed:

- Supabase/Postgres
- Supabase Storage
- Clerk

Validasi:

- `docker compose up` bisa menjalankan API dan worker lokal.
- Env dipisah untuk local/staging/production.
- Healthcheck API dan worker tersedia.

### Phase 10: Deployment Model

Tujuan: produksi bisa dioperasikan dengan aman.

Pilihan bertahap:

1. Railway service untuk API.
2. Railway service untuk worker.
3. Railway Redis atau managed Redis.
4. Vercel untuk frontend.
5. Supabase untuk database/storage.

Validasi produksi:

- API health check.
- Worker health check.
- Redis connectivity.
- Supabase connectivity.
- Clerk webhook/origin config.
- Tenant smoke test.

## Database Migration Strategy

Jangan langsung membuat `tenantId` required.

Urutan aman:

1. Add nullable `tenantId`.
2. Create default tenant.
3. Backfill existing data.
4. Add indexes.
5. Update code to always write `tenantId`.
6. Update code to always filter by `tenantId`.
7. Verify no null `tenantId`.
8. Make `tenantId` required.
9. Tighten tenant-scoped unique constraints.

Current implementation status:

- Steps 1-5 are implemented for the internal default tenant path.
- Default tenant ID is `00000000-0000-0000-0000-000000000001`.
- Startup includes an idempotent backfill for transitional rows with `tenantId = null`.
- Step 6 is implemented for HTTP tenant-owned reads and aggregate endpoints, including sessions, contacts, messages, media, notes, ticket search, users, canned responses, audit logs, monitoring, dashboard export/summary, and settings.
- It remains Migration 4 until socket event path isolation and real cross-tenant integration tests are complete.
- Do not onboard external tenants until read-path and socket-event isolation tests pass.

## Index Strategy

Index yang kemungkinan dibutuhkan:

- `Session(tenantId, status)`
- `Contact(tenantId, sessionId, ticketStatus, lastTimestamp)`
- `Contact(tenantId, assignedTo, ticketStatus)`
- `Message(tenantId, sessionId, remoteJid, timestamp)`
- `AuditLog(tenantId, createdAt)`
- `AuditLog(tenantId, action, createdAt)`
- `CannedResponse(tenantId, shortcut)`
- `SystemSetting(tenantId, key)`
- `TicketHistory(tenantId, closedAt)`
- `AgentStateLog(tenantId, userId, changedAt)`
- `AuthKey(tenantId, sessionId, type)`

Global constraints still to revisit before external tenants:

- `CannedResponse.shortcut` should become tenant-scoped.
- `Contact.ticketNumber` should become tenant-scoped or tenant-prefixed.

## Role Migration Strategy

Current roles perlu dipisahkan.

Mapping awal:

- existing `super_admin` menjadi `tenant_owner` untuk default tenant
- existing `supervisor` menjadi `tenant_supervisor`
- existing `agent` menjadi `tenant_agent`
- existing `unset` menjadi `tenant_unset`

Platform admin dibuat terpisah.

Jangan gunakan `super_admin` sebagai platform admin lagi.

## Testing Strategy

### Unit

- tenant context resolver
- role permission checker
- scoped query helper
- ticket numbering helper
- queue payload validation

### Integration

- Tenant A create session, Tenant B cannot read it.
- Tenant A receive message, Tenant B socket receives nothing.
- Tenant A media upload, Tenant B media proxy denied.
- Tenant owner can invite agent only into own tenant.
- Platform admin can list tenants through platform endpoint only.

### Manual Smoke

- Create Tenant A.
- Create Tenant B.
- Login owner A.
- Login owner B.
- Connect WA session A.
- Confirm B cannot see session A.
- Send message to A.
- Confirm B receives no realtime event.
- Assign ticket to agent A.
- Confirm agent B sees nothing.

## Work Split Untuk Multi-Agent

Supaya tidak konflik, pecah berdasarkan ownership.

### Codex

Primary ownership:

- schema plan
- tenant middleware
- backend route scoping
- socket scoping
- migration validation

Avoid:

- frontend platform dashboard polish sebelum API stabil
- marketing copy

### GLM

Primary ownership:

- backend audit matrix
- route-by-route tenant risk review
- Prisma unique/index review
- security test cases

Avoid:

- editing same route files while Codex is implementing

### Gemini

Primary ownership:

- frontend UX impact review
- platform dashboard wireframe/spec
- tenant switcher UX for platform admin
- manual smoke checklist

Avoid:

- backend schema edits
- Prisma migration edits

## First Concrete Task

Status: completed and partially implemented.

Completed:

1. Model ownership matrix.
2. Route ownership matrix.
3. Socket/WA ownership matrix.
4. Nullable tenant skeleton migration.
5. Default tenant backfill migration.
6. Write-path tenant-aware runtime changes.

Next smallest safe task:

1. Do not add new product features.
2. Review and commit the tenant skeleton/write-path milestone.
3. Plan Migration 4 read isolation tests before changing read queries.

Output from the first task:

- dokumen tambahan atau section baru berisi:
  - model
  - current ownership
  - target ownership
  - tenantId required?
  - migration risk
  - route impacted

## Go/No-Go Rule

CS-HUB belum boleh dijual sebagai self-serve atau multi-customer sampai minimal ini selesai:

- tenant model exists
- all core data scoped by tenant
- WA session scoped by tenant
- socket events scoped by tenant
- platform admin separated from tenant admin
- internal ops dashboard minimal exists
- smoke test Tenant A vs Tenant B pass

Sebelum itu, CS-HUB hanya boleh dijual sebagai:

- controlled demo
- internal pilot
- managed single-customer pilot dengan database/session terpisah
