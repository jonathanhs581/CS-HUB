# CS-HUB Productization Audit Matrix

Status: Phase 0A

Scope dokumen ini sengaja kecil: hanya audit ownership Prisma model. Belum ada migration, belum ada perubahan code, belum ada perubahan route, dan belum ada perubahan runtime.

Tujuan Phase 0A:

1. Menentukan model mana yang harus menjadi tenant-owned.
2. Menentukan model mana yang boleh platform-global.
3. Menandai risiko migration paling awal.
4. Menjaga security dan performance dengan tidak mengubah behavior sebelum boundary jelas.

## Safety Rules

1. Jangan ubah schema sebelum matrix ini disetujui.
2. Jangan tambah `tenantId` required langsung.
3. Jangan ubah unique constraint sebelum impact route dicek.
4. Jangan ubah auth atau role behavior di phase ini.
5. Jangan ubah query production path di phase ini.
6. Semua perubahan berikutnya harus punya rollback plan.

## Ownership Categories

| Category | Meaning |
|---|---|
| Tenant-owned | Data milik satu bisnis/customer tertentu dan wajib dibatasi `tenantId`. |
| Platform-owned | Data milik CS-HUB sebagai operator platform. Tenant user tidak boleh akses langsung. |
| Transitional | Saat ini global, tapi nanti perlu dipisah secara hati-hati karena dipakai banyak route. |

## Model Ownership Matrix

| Model | Current Ownership | Target Ownership | Needs `tenantId` | Migration Risk | Notes |
|---|---|---|---|---|---|
| `Session` | Global | Tenant-owned | Yes | High | Ini adalah WhatsApp channel. Wajib dimiliki tenant agar customer tidak bisa melihat atau mengontrol session bisnis lain. |
| `Contact` | Global via `sessionId` | Tenant-owned | Yes | High | Secara konsep bisa diturunkan dari `Session`, tapi `tenantId` langsung tetap berguna untuk query cepat dan guard eksplisit. |
| `Message` | Global via `sessionId` | Tenant-owned | Yes | High | Data paling sensitif. Query history, monitoring, dashboard, dan media harus tenant-scoped. |
| `User` | Global | Tenant-owned plus platform users | Yes | High | Perlu pisah role customer dan role platform. Email uniqueness harus diputuskan: global atau per tenant. |
| `InternalNote` | Global via `sessionId` | Tenant-owned | Yes | Medium | Note bisa berisi konteks customer. Wajib tenant-scoped dan tetap audit-aware. |
| `AuditLog` | Global | Tenant-owned plus platform audit | Yes | Medium | Audit tenant harus terpisah dari audit platform. Platform audit mungkin butuh `tenantId` nullable untuk aksi global. |
| `CannedResponse` | Global-ish, optional `sessionId` | Tenant-owned | Yes | Medium | `shortcut` sekarang unique global. Targetnya unique per tenant agar tiap bisnis bisa punya shortcut sama. |
| `SystemSetting` | Global | Tenant-owned plus platform defaults | Yes | High | SLA, auto-assign, dan max ticket harus per tenant. Perlu strategi default setting tenant baru. |
| `TicketHistory` | Global via `sessionId` | Tenant-owned | Yes | Medium | History dipakai reporting. `ticketNumber` unique/global perlu ditinjau agar tidak tabrakan antar tenant. |
| `AgentStateLog` | Global via `userId` | Tenant-owned | Yes | Medium | Agent status dan availability harus scoped ke tenant. Platform user status sebaiknya terpisah atau nullable tenant. |
| `AuthCreds` | Global by `sessionId` | Tenant-owned | Yes | Critical | Ini credential WhatsApp. Wajib tenant-scoped dan tidak boleh ambiguous. |
| `AuthKey` | Global by `sessionId` | Tenant-owned | Yes | Critical | Key WhatsApp harus mengikuti ownership session. Unique key tetap perlu memasukkan tenant/session. |

## Proposed New Models

| Model | Owner | Purpose | Initial Risk |
|---|---|---|---|
| `Tenant` | Platform | Representasi bisnis/customer. Menjadi root ownership untuk data operasional. | Medium |
| `TenantMembership` | Platform/Tenant | Jika satu user nanti bisa berada di lebih dari satu tenant. | Medium |
| `PlatformUser` or role split on `User` | Platform | Memisahkan admin CS-HUB dari admin customer. | High |

## Smallest Safe Schema Direction

Belum diterapkan. Ini hanya arah:

1. Tambah `Tenant`.
2. Tambah `tenantId` nullable ke model tenant-owned.
3. Buat default tenant untuk data saat ini.
4. Backfill semua data existing ke default tenant.
5. Tambah index tenant-scoped.
6. Update write path agar selalu menulis `tenantId`.
7. Update read path agar selalu filter `tenantId`.
8. Setelah verified, baru `tenantId` dibuat required.

## Unique Constraint Review

| Current Constraint | Current Risk | Target Direction |
|---|---|---|
| `Contact(sessionId, jid)` | Aman selama `sessionId` benar-benar tenant-owned. | Tetap, plus index tenant-aware untuk query. |
| `Contact.ticketNumber @unique` | Ticket number bisa tabrakan atau bocor pattern antar tenant. | Pertimbangkan unique per tenant atau tenant-prefixed ticket number. |
| `User.email @unique` | Tidak bisa satu email join beberapa tenant. Ini bisa baik atau buruk tergantung model bisnis. | Putuskan sebelum schema final. Untuk awal, global email lebih sederhana dan aman. |
| `CannedResponse.shortcut @unique` | Shortcut bisnis A menghalangi bisnis B memakai shortcut sama. | Ubah menjadi unique per tenant. |
| `AuthCreds.sessionId @id` | Aman hanya jika `sessionId` global unique dan tidak bisa ditebak. | Tambahkan `tenantId` untuk guard eksplisit. |
| `AuthKey(sessionId, type, keyId)` | Aman hanya jika session ownership benar. | Pertimbangkan `tenantId, sessionId, type, keyId`. |

## Performance Notes

Tenant scoping akan menambah filter di hampir semua query. Agar tidak menurunkan performance, index harus ditambah sebelum route besar dipindah.

Index awal yang paling penting:

1. `Session(tenantId, status)`
2. `Contact(tenantId, sessionId, ticketStatus, lastTimestamp)`
3. `Contact(tenantId, assignedTo, ticketStatus)`
4. `Message(tenantId, sessionId, remoteJid, timestamp)`
5. `AuditLog(tenantId, createdAt)`
6. `CannedResponse(tenantId, shortcut)`
7. `SystemSetting(tenantId, key)`
8. `AuthKey(tenantId, sessionId, type)`

## Security Notes

Data paling sensitif:

1. `AuthCreds`
2. `AuthKey`
3. `Message`
4. `Contact`
5. `InternalNote`
6. `Media metadata in Message`
7. `AuditLog`

Security rule:

Jika sebuah model berisi customer data, WhatsApp data, atau operational decision, model tersebut harus tenant-owned.

## Phase 0A Verdict

Tidak ada code yang perlu diubah dulu.

## Phase 0B Route Ownership Matrix

Scope Phase 0B juga masih audit-only. Tidak ada route yang diubah. Matrix ini hanya memetakan endpoint mana yang nanti harus menjadi tenant endpoint, platform endpoint, atau public endpoint.

### Route Categories

| Category | Meaning |
|---|---|
| Tenant endpoint | Endpoint dipakai customer tenant dan wajib memakai tenant context. |
| Platform endpoint | Endpoint khusus tim internal CS-HUB. Tidak boleh dipakai tenant user. |
| Public endpoint | Endpoint tanpa auth, biasanya health/readiness. |
| Transitional endpoint | Endpoint sekarang tenant-like, tapi nanti perlu dipindah atau dipisah karena role/ownership berubah. |

### High-Risk Route Summary

| Route File | Current Role Model | Target Ownership | Risk | Reason |
|---|---|---|---|---|
| `sessions.routes.ts` | `super_admin`, `supervisor`, `agent` | Tenant endpoint | Critical | Mengontrol WhatsApp session, contact, message, media send, notes, assignment, dan ticket lifecycle. |
| `media.routes.ts` | approved tenant roles | Tenant endpoint | Critical | Mengambil media customer. Wajib cek tenant, session, contact, dan assignment. |
| `auth.routes.ts` | authenticated user | Tenant endpoint plus platform identity | High | `/me` dan `/status` harus mengembalikan tenant context dan role yang benar. |
| `users.routes.ts` | `super_admin` manages all users | Tenant endpoint plus platform endpoint | High | Invite/update/delete user sekarang global. Nanti tenant owner hanya boleh manage user tenant sendiri. |
| `monitoring.routes.ts` | `super_admin`, `supervisor` | Tenant endpoint | High | Semua aggregate sekarang global: agents, queue, activity, unread reset. |
| `dashboard.routes.ts` | `super_admin`, `supervisor` | Tenant endpoint | High | Metrics, CSV export, raw SQL, dan leaderboard sekarang global. |
| `settings.routes.ts` | `super_admin`, `supervisor`, `agent` | Tenant endpoint | High | SLA, auto-assign, max ticket sekarang global. Harus per tenant. |
| `canned.routes.ts` | approved tenant roles | Tenant endpoint | Medium | Shortcut sekarang unique global dan rows tidak tenant-scoped. |
| `audit.routes.ts` | `super_admin` | Tenant endpoint plus platform audit endpoint | Medium | Tenant owner boleh lihat audit tenant sendiri, platform admin butuh audit platform terpisah. |

### Detailed Route Matrix

| Endpoint | Current Behavior | Target Ownership | Tenant Scope Needed | Risk | Notes |
|---|---|---|---|---|---|
| `GET /api/sessions` | Lists all sessions. | Tenant endpoint | Yes | Critical | Must list only sessions owned by active tenant. Platform listing should be separate. |
| `GET /api/sessions/assigned` | Lists contacts assigned/open across sessions. | Tenant endpoint | Yes | Critical | Must filter contacts by tenant and preserve agent assignment guard. |
| `POST /api/sessions` | Creates WhatsApp session as `super_admin`. | Tenant endpoint | Yes | Critical | Must create session under tenant. Platform admin may create on behalf of tenant through platform route. |
| `DELETE /api/sessions/:id` | Deletes any session by id. | Tenant endpoint | Yes | Critical | Must verify session belongs to tenant before deleting WA auth state. |
| `POST /api/sessions/:id/reconnect` | Restores any session by id. | Tenant endpoint | Yes | Critical | Must verify tenant ownership before touching active WA socket. |
| `POST /api/sessions/:id/new-qr` | Requests new QR for any session. | Tenant endpoint | Yes | Critical | QR must only go to authorized tenant admins or platform support. |
| `POST /api/sessions/:id/send-media` | Sends media for contact if assigned access passes. | Tenant endpoint | Yes | Critical | Must verify session tenant, contact tenant, media path tenant, and active socket tenant. |
| `PATCH /api/sessions/:id/rename` | Renames any session by id. | Tenant endpoint | Yes | High | Must verify session tenant. |
| `GET /api/sessions/:id/contacts` | Lists contacts in session. | Tenant endpoint | Yes | Critical | Supervisor/owner only, filtered by tenant and session ownership. |
| `GET /api/sessions/:id/contacts/:jid` | Reads contact if assigned for agent. | Tenant endpoint | Yes | Critical | `requireContactAccess` must include tenant. |
| `PATCH /api/sessions/:sessionId/contacts/:jid/assign` | Assigns contact to user. | Tenant endpoint | Yes | Critical | Target user must belong to same tenant. |
| `POST /api/sessions/:sessionId/contacts/:jid/transfer` | Transfers chat to online agent. | Tenant endpoint | Yes | Critical | Source contact and target agent must share tenant. |
| `GET /api/sessions/:id/messages/:jid` | Reads message history and marks unread zero async. | Tenant endpoint | Yes | Critical | Message query and async unread update must both be tenant-scoped. |
| `POST /api/sessions/:id/contacts/:jid/read` | Marks unread zero. | Tenant endpoint | Yes | High | Must update only tenant contact. |
| `GET /api/sessions/:sessionId/contacts/:jid/notes` | Lists internal notes. | Tenant endpoint | Yes | High | Notes contain customer context and must be tenant-scoped. |
| `POST /api/sessions/:sessionId/contacts/:jid/notes` | Creates internal note. | Tenant endpoint | Yes | High | Must write tenantId and audit tenantId. |
| `DELETE /api/sessions/:sessionId/contacts/:jid/notes/:noteId` | Deletes note by id after contact check. | Tenant endpoint | Yes | High | Note lookup by id must include tenantId. |
| `PATCH /api/sessions/:sessionId/contacts/:jid/tag` | Updates contact tag. | Tenant endpoint | Yes | High | Contact update and emitted event must stay inside tenant. |
| `POST /api/sessions/:sessionId/contacts/:jid/close` | Closes ticket, creates history and system message. | Tenant endpoint | Yes | Critical | Contact, ticket history, system message, audit, and auto-assign must be tenant-scoped. |
| `GET /api/sessions/tickets/search` | Searches active and archived tickets globally. | Tenant endpoint | Yes | Critical | Must never return tickets from other tenants. |
| `GET /api/auth/me` | Returns current user and latest state log. | Tenant endpoint | Yes | High | Response should include tenant context and platform/tenant role separation. |
| `PATCH /api/auth/status` | Updates user status and emits status event. | Tenant endpoint | Yes | High | Status, state log, auto-assign, and socket event must be tenant-scoped. |
| `GET /api/users` | `super_admin` lists all users. | Transitional endpoint | Yes | High | Tenant owner should list only tenant users. Platform admin list belongs elsewhere. |
| `GET /api/users/agents` | Lists all agents. | Tenant endpoint | Yes | High | Must list agents in active tenant only. |
| `POST /api/users` | Invites supervisor/agent globally. | Tenant endpoint | Yes | High | Invitation must attach tenant membership metadata. |
| `PATCH /api/users/:id` | Updates any user by id. | Tenant endpoint | Yes | High | Must verify target user belongs to same tenant unless platform route. |
| `DELETE /api/users/:id` | Deletes any user by id with last super admin guard. | Tenant endpoint | Yes | High | Last owner guard should be per tenant, not global super admin. |
| `GET /api/monitoring/overview` | Global aggregate over users, messages, contacts, sessions. | Tenant endpoint | Yes | High | All counts must be filtered by tenant. |
| `GET /api/monitoring/agents` | Global agent workload. | Tenant endpoint | Yes | High | Users, contacts, audit logs, settings must be tenant-scoped. |
| `GET /api/monitoring/queue` | Global unassigned queue. | Tenant endpoint | Yes | High | Queue must be tenant-scoped. |
| `GET /api/monitoring/activity` | Global activity feed over audit and messages. | Tenant endpoint | Yes | High | High data leak risk if not scoped. |
| `POST /api/monitoring/reset-unread` | Resets all unread counts globally. | Tenant endpoint | Yes | Critical | Must never update all tenants. Consider removing or platform-only support action. |
| `GET /api/dashboard/summary` | Global executive metrics and raw SQL messages query. | Tenant endpoint | Yes | High | Raw SQL must include tenant condition after schema supports it. |
| `GET /api/dashboard/export` | Global CSV export of tickets. | Tenant endpoint | Yes | High | Export must include only tenant data. |
| `GET /api/settings` | Reads global settings. | Tenant endpoint | Yes | High | Settings should be per tenant, with platform defaults. |
| `GET /api/settings/sla` | Reads global SLA settings. | Tenant endpoint | Yes | High | SLA must be per tenant because queues differ per business. |
| `PATCH /api/settings` | Updates global settings. | Tenant endpoint | Yes | High | Tenant owner should update own settings only. |
| `GET /api/settings/agents/workload` | Reads global workload and settings. | Tenant endpoint | Yes | High | Agents and unassigned count must be tenant-scoped. |
| `GET /api/canned` | Reads global/session canned responses. | Tenant endpoint | Yes | Medium | Must include tenant templates plus optional session templates inside tenant. |
| `POST /api/canned` | Creates canned response globally. | Tenant endpoint | Yes | Medium | `shortcut` uniqueness should be per tenant. |
| `PATCH /api/canned/:id` | Updates canned response by id. | Tenant endpoint | Yes | Medium | Lookup must include tenantId. |
| `DELETE /api/canned/:id` | Deletes canned response by id. | Tenant endpoint | Yes | Medium | Lookup/delete must include tenantId. |
| `GET /api/audit` | Lists global audit logs. | Tenant endpoint | Yes | Medium | Tenant owner sees tenant audit only. Platform audit should use separate route. |
| `GET /api/audit/actions` | Lists global audit action types. | Tenant endpoint | Yes | Low | Could be static or tenant-scoped distinct. |
| `GET /api/media/:fileName` | Reads media by matching `mediaUrl`. | Tenant endpoint | Yes | Critical | Must include tenantId in message lookup and storage path. |

### Public and Platform Candidate Routes

| Endpoint | Target Ownership | Notes |
|---|---|---|
| `GET /api/health` | Public endpoint | Keep public, no tenant context. Do not expose sensitive deployment data. |
| `GET /api/ready` | Public or protected operational endpoint | Public is acceptable for uptime checks, but response should stay minimal. |
| Future `/api/platform/tenants` | Platform endpoint | Create/list/update/suspend tenants. Not for tenant users. |
| Future `/api/platform/tenants/:tenantId/support` | Platform endpoint | Support view with explicit platform audit. |
| Future `/api/platform/health/tenants` | Platform endpoint | Cross-tenant operational health for CS-HUB team only. |

### Route Refactor Order

Do not refactor everything at once. The safest order:

1. Add tenant context middleware without changing route behavior.
2. Update `requireContactAccess` to accept and check `tenantId`.
3. Scope `GET /api/sessions` and `GET /api/sessions/assigned`.
4. Scope session lifecycle routes: create, delete, reconnect, QR.
5. Scope message and media routes.
6. Scope assignment and ticket lifecycle.
7. Scope users/invites.
8. Scope settings.
9. Scope monitoring/dashboard aggregates.
10. Scope audit and canned responses.

### Route Validation Checklist

Before any route-scoping code is accepted:

1. Tenant A cannot list Tenant B sessions.
2. Tenant A cannot read Tenant B contact by guessing `sessionId` and `jid`.
3. Tenant A cannot fetch Tenant B messages.
4. Tenant A cannot download Tenant B media.
5. Tenant A cannot assign a ticket to Tenant B agent.
6. Tenant A cannot update Tenant B settings.
7. Tenant A cannot see Tenant B audit logs.
8. Platform admin endpoint is separate from tenant endpoint.
9. Existing single-tenant behavior still works for default tenant.
10. Query plans for message/contact list still use tenant-aware indexes.

## Phase 0B Verdict

Tidak ada code yang perlu diubah dulu.

Next smallest task:

1. Buat route ownership matrix.
2. Buat socket event ownership matrix.
3. Mulai dari `socketRoomManager.ts`, socket auth di `index.ts`, dan emit calls di `sessionManager.ts` / `sessions.routes.ts`.
4. Jangan implement socket scoping sampai matrix socket disetujui.
