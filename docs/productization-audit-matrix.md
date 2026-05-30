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
| `TenantMembership` | Future-only | Tidak dibuat di tahap awal. Baru relevan jika satu user perlu join banyak tenant. | Low |
| `platformRole` on `User` | Platform | Pilihan lean untuk memisahkan operator CS-HUB dari admin customer tanpa model baru dulu. | Medium |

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

## Phase 0C Socket Event Ownership Matrix

Scope Phase 0C masih audit-only. Tidak ada socket helper yang diubah, tidak ada room baru yang dibuat, dan tidak ada event behavior yang berubah.

### Current Socket Room Model

| Room | Current Meaning | Multi-Tenant Risk |
|---|---|---|
| `superadmin` | Semua user dengan role `super_admin`. | Role ini saat ini tenant-admin, tetapi room ini bersifat global. Dalam multi-tenant, ini bisa mengirim event lintas tenant. |
| `agent_{userId}` | Room personal untuk agent assignment events. | Aman hanya jika `userId` tenant-scoped dan emit tidak mengikutsertakan admin global tenant lain. |
| `user_{userId}` | Room personal untuk role change dan user-level events. | Relatif aman, tetapi role change harus membawa tenant/platform context. |
| global `io.emit` | Semua socket connected. | Tidak aman untuk multi-tenant kecuali event benar-benar public/system-wide dan tidak membawa tenant data. |

Target room model:

| Target Room | Meaning |
|---|---|
| `tenant_{tenantId}` | Semua user aktif dalam tenant tersebut. |
| `tenant_{tenantId}_admins` | Tenant owner/supervisor dalam tenant tersebut. |
| `tenant_{tenantId}_agent_{userId}` | Agent room yang tetap terikat tenant. |
| `user_{userId}` | Personal user room untuk event account-level. |
| `platform_admins` | Tim internal CS-HUB, bukan tenant owner. |

### Socket Auth Matrix

| Area | Current Behavior | Target Behavior | Risk |
|---|---|---|---|
| Token verification | Clerk token verified with allowed origins. | Keep. Add tenant membership lookup after user lookup. | Low |
| Pending user block | `unset` rejected from socket. | Keep, but role should become `tenant_unset` or platform pending equivalent. | Medium |
| Socket user payload | `{ userId, role, name, tenantId }`. | Add tenant role split and `platformRole` once role model changes. | Medium |
| Room join | `superadmin` or `agent_{userId}`, plus `user_{userId}`. | Join tenant rooms based on tenant membership and platform room only for platform admins. | Critical |
| Online tracking | `onlineUsers` keyed by `userId`. | Track by `tenantId:userId` or include tenant in state queries. | High |

### Event Ownership Matrix

| Event | Current Emitter | Current Target | Target Ownership | Risk | Notes |
|---|---|---|---|---|---|
| `connection-status` | `sessionManager.ts` | global `io.emit` | Tenant admins plus relevant tenant users | Critical | Contains WA session status. Must never broadcast cross-tenant. |
| `qr` | `sessionManager.ts` | `superadmin` | Tenant owners/supervisors for that session, plus platform support if explicitly attached | Critical | QR can link WhatsApp. This is one of the most sensitive events. |
| `session-error` | `sessionManager.ts` | `superadmin` | Tenant admins plus platform ops | High | Error may reveal session status and customer operation state. |
| `session-deleted` | `sessions.routes.ts` | global `io.emit` | Tenant room | Critical | Deleting Tenant A session should not affect Tenant B UI. |
| `history-sync` | `historySync.ts` | global `io.emit` | Tenant room | High | Signals session/contact updates after WhatsApp sync. |
| `ticket-new` | `messageProcessor.ts` | global `io.emit` | Tenant room or tenant admins/queue viewers | Critical | Contains contact and ticket data. |
| `new-message` | `messageProcessor.ts`, `sessions.routes.ts` | assigned agent plus `superadmin`, sometimes global | Tenant assigned agent plus tenant admins | Critical | Contains customer message content/media metadata. |
| `unread-update` | `messageProcessor.ts`, `sessions.routes.ts`, `monitoring.routes.ts` | assigned agent plus `superadmin`, sometimes global null | Tenant assigned agent plus tenant admins | High | Global reset event must become tenant-scoped. |
| `contact-assigned` | `sessions.routes.ts`, `autoAssign.ts` | target agent plus `superadmin` | Target tenant agent plus tenant admins | Critical | Assignment payload contains contact state. |
| `contact-tagged` | `sessions.routes.ts` | assigned agent plus `superadmin` | Tenant assigned agent plus tenant admins | High | Contact metadata leak if cross-tenant. |
| `ticket-closed` | `sessions.routes.ts` | assigned agent plus `superadmin` | Tenant assigned agent plus tenant admins | High | Ticket lifecycle event must be tenant-scoped. |
| `user-status-update` | `auth.routes.ts`, `socketRoomManager.ts` | user plus `superadmin` | Tenant room or tenant admins, scoped by tenant | High | Agent online/offline should not appear across tenants. |
| `role-changed` | `users.routes.ts` | personal `user_{userId}` | Personal user room plus tenant context | Medium | Payload needs tenant/platform role context after role split. |
| `message-sent` | `index.ts` | sending socket only | Sending socket plus cache update path | Medium | Sender-only is okay, but send authorization must verify tenant/session/contact. |
| `message-error` | `index.ts` | sending socket only | Sending socket only | Low | Keep personal. Error should not reveal other tenant state. |
| `unassigned-ticket` | `autoAssign.ts` | `superadmin` | Tenant admins | High | Unassigned ticket belongs to a tenant queue. |

### Helper Refactor Targets

| Current Helper | Issue | Target Helper Direction |
|---|---|---|
| `emitGlobal` | Unsafe by default for tenant data. | Deprecate for tenant events. Keep only for true platform-wide operational events. |
| `emitToSuperAdmins` | Uses global `superadmin` room. | Replace with `emitToTenantAdmins(io, tenantId, event, data)` and `emitToPlatformAdmins(...)`. |
| `emitToUser` | Uses `agent_{userId}` only. | Replace with tenant-aware user room or validate user belongs to tenant before emit. |
| `emitToUserAndAdmins` | Sends to user plus global superadmins. | Replace with `emitToTenantUserAndAdmins(io, tenantId, userId, event, data)`. |
| `emitToAssignedAndAdmins` | Sends to assigned user plus global superadmins. | Replace with `emitToTenantAssignedAndAdmins(io, tenantId, assignedTo, event, data)`. |
| `getOnlineAgentIds` | Returns online agents globally. | Add tenant parameter and return online agents for that tenant only. |
| `markUserOnline` / `markUserOffline` | Updates status and emits globally to superadmins. | Update status in tenant context and emit only to tenant room/admins. |

### Socket Refactor Order

Do not refactor socket events before route and schema ownership are clear. Safest order:

1. Add tenant fields to socket user payload after tenant context exists.
2. Add tenant rooms without removing old rooms.
3. Add tenant-aware emit helpers.
4. Convert low-risk user status events first.
5. Convert session lifecycle events.
6. Convert message/contact/ticket events.
7. Remove or restrict `emitGlobal` usages.
8. Split `superadmin` into tenant admins and platform admins.
9. Add Tenant A vs Tenant B socket smoke tests.

### Socket Validation Checklist

Before any socket scoping code is accepted:

1. Tenant A QR event never reaches Tenant B.
2. Tenant A `new-message` never reaches Tenant B.
3. Tenant A `connection-status` never reaches Tenant B.
4. Tenant A unassigned ticket alert never reaches Tenant B.
5. Tenant B agent cannot receive assignment for Tenant A contact.
6. Platform admin can observe tenant health only through platform-approved room/event.
7. Personal `message-error` stays private to sender socket.
8. Disconnect/reconnect does not mark the same user offline in the wrong tenant.
9. Auto-assign only considers online agents from the same tenant.
10. No remaining `emitGlobal` is used for tenant-owned data.

## Phase 0C Verdict

Initial audit is complete. Migration 3 has now added tenant context to the socket auth payload and the socket `send-message` write path. Full socket event isolation is still not implemented and remains part of Migration 4.

## Phase 0D WA Session Ownership Matrix

Scope Phase 0D masih audit-only. Tidak ada perubahan pada Baileys connection, auth storage, reconnect logic, atau database schema.

WA session adalah boundary paling sensitif dalam productization karena session ini menentukan nomor WhatsApp siapa yang sedang dipakai. Dalam produk multi-customer, tidak cukup hanya mengandalkan `sessionId`; setiap operasi WA harus tahu tenant pemilik session tersebut.

### Current WA Ownership Model

| Area | Current Key | Current Behavior | Multi-Tenant Risk |
|---|---|---|---|
| Active socket | `sessionId` | `activeSessions` menyimpan `Map<string, WASocket>`. | Jika request tenant lain mengetahui `sessionId`, operasi socket bisa salah tenant jika route guard belum lengkap. |
| Reconnect attempts | `sessionId` | `reconnectAttempts`, `reconnectingSessions`, `exhaustedSessions`, `forceDeletedSessions` keyed by session only. | Health/reconnect state tidak punya tenant context untuk audit, alert, atau isolation. |
| Participant name cache | `sessionId` | `sessionParticipantNames` keyed by session only. | Data cache contact/group participant tidak eksplisit tenant-owned. |
| Auth creds | `sessionId` | `AuthCreds.sessionId` adalah primary key. | Credential WA tidak menyimpan tenant owner. Ini critical untuk multi-customer. |
| Auth keys | `sessionId + type + keyId` | Signal keys unique by session only. | Key storage tidak bisa divalidasi terhadap tenant secara eksplisit. |
| Session restore | all DB sessions | `restoreAllSessions()` restore semua session dari DB. | Nanti perlu restore semua tenant, tapi logs/alerts/limits harus tenant-aware. |
| Health check | all DB sessions | Health check scan semua session dan revive dead socket. | Nanti harus report per tenant dan tidak revive suspended tenant. |
| Send message | `sessionId + jid` | `sendMessage()` mengambil socket dari `activeSessions` by `sessionId`. | Function tidak menerima tenant context. Authorization hanya terjadi di caller. |
| Delete session | `sessionId` | Deletes socket, auth keys, auth creds, DB session. | Function tidak menerima tenant context. Salah caller bisa menghapus session tenant lain. |

### Target WA Ownership Model

| Area | Target Key | Target Behavior |
|---|---|---|
| Session DB row | `tenantId + sessionId` | `Session` wajib punya `tenantId`, dan semua lookup session harus mengecek tenant. |
| Active socket | `sessionId` plus owner metadata | Map boleh tetap keyed by globally unique `sessionId`, tetapi value/metadata harus menyimpan `tenantId`. |
| Auth creds | `tenantId + sessionId` | `AuthCreds` menyimpan tenant owner dan lookup auth wajib tenant-aware. |
| Auth keys | `tenantId + sessionId + type + keyId` | `AuthKey` menyimpan tenant owner dan unique constraint memasukkan tenant/session. |
| Restore | per tenant-aware session row | Restore skip suspended tenant dan log `tenantId/sessionId`. |
| Health check | tenant-aware session scan | Health check bisa aggregate per tenant dan tidak revive tenant suspended. |
| Send message | `tenantId + sessionId + jid` | `sendMessage` menerima tenant context atau memakai validated session object. |
| Delete session | `tenantId + sessionId` | Delete hanya menghapus socket/auth/session milik tenant tersebut. |

### WA Function Ownership Matrix

| Function | Current Inputs | Target Inputs | Risk | Notes |
|---|---|---|---|---|
| `useDBAuthState(sessionId)` | `sessionId` | `tenantId, sessionId` | Critical | Reads and writes WhatsApp credentials. Must never silently use another tenant's keys. |
| `hasDBAuth(sessionId)` | `sessionId` | `tenantId, sessionId` | Critical | Used by restore and create flow. Must be tenant-aware before multi-customer go-live. |
| `deleteDBAuth(sessionId)` | `sessionId` | `tenantId, sessionId` | Critical | Deletes credentials. Wrong tenant would be catastrophic. |
| `createSession(sessionId, sessionName, io, tenantId)` | `tenantId, sessionId, sessionName` | Require tenant ownership checks for all callers. | High | Migration 3 now threads tenantId into writes, but route/read authorization still needs Migration 4. |
| `restoreAllSessions(io)` | none | platform/system restore with tenant-aware query | High | Should restore active tenants only and log per tenant. |
| `restoreSession(sessionId, io)` | `sessionId` | `tenantId, sessionId, io` | Critical | Must verify tenant owns session before reconnect. |
| `newQRSession(sessionId, io)` | `sessionId` | `tenantId, sessionId, io` | Critical | QR must go only to tenant-authorized users. |
| `sendMessage(sessionId, jid, text, tenantId)` | `tenantId, sessionId, jid, text` | Require session ownership verification inside or before the function. | High | Migration 3 now threads tenantId into writes. Migration 4 must enforce tenant-scoped reads/authorization. |
| `getSession(sessionId)` | `sessionId` | `tenantId, sessionId` or internal-only with metadata validation | High | Direct socket access should not bypass tenant guard. |
| `deleteSession(sessionId)` | `sessionId` | `tenantId, sessionId` | Critical | Deletes active socket, auth state, DB row. |
| `startHealthCheck(io)` | all sessions | active tenant sessions only | High | Must skip suspended tenant and emit tenant-scoped alerts. |
| `processMessage(msg, sessionId, ..., tenantId)` | `tenantId, sessionId` | Keep, plus tenant-scoped event emits. | High | Incoming writes are tenant-aware after Migration 3. Socket isolation remains Migration 4. |
| `updateExistingChatsFromHistory(sessionId, chats, tenantId)` | `tenantId, sessionId` | Keep, plus tenant-scoped lookup filters. | High | History writes are tenant-aware after Migration 3. |
| `updateExistingContactNames(sessionId, contacts, tenantId)` | `tenantId, sessionId` | Keep, plus tenant-scoped lookup filters. | High | Contact name writes are tenant-aware after Migration 3. |
| `emitHistorySyncSoon(io, sessionId)` | `sessionId` | `tenantId, sessionId` | High | Event should go to tenant room only. |

### Auth Storage Migration Notes

Current schema:

| Model | Current Key | Target Direction |
|---|---|---|
| `AuthCreds` | `sessionId @id` | Add `tenantId`, keep `sessionId` unique if session IDs remain globally random, but always query by both. |
| `AuthKey` | unique `sessionId, type, keyId` | Add `tenantId`, target unique `tenantId, sessionId, type, keyId`. |

Safe migration direction:

1. Add nullable `tenantId` to `Session`, `AuthCreds`, and `AuthKey`.
2. Backfill from default tenant for existing rows.
3. Update auth helper write path to include tenantId.
4. Update auth helper read/delete path to require tenantId.
5. Add tenant-aware indexes.
6. Verify no null `tenantId`.
7. Make `tenantId` required.

Do not:

- delete existing auth rows during migration
- regenerate WA credentials automatically
- change session ID format and auth key format in the same step
- run cleanup scripts without a backup

### Session ID Strategy

Current session IDs are random strings like `wa_<hex>`.

Recommended direction:

1. Keep session IDs globally random.
2. Do not expose sequential tenant/session IDs.
3. Still require tenant ownership checks.
4. Consider tenant-prefixed storage path for media, not necessarily tenant-prefixed session ID.

Reason:

Globally random IDs reduce guessing risk, but random IDs are not an authorization boundary. Tenant checks are still required.

### Suspended Tenant Behavior

When platform later supports tenant suspension:

| Operation | Expected Behavior |
|---|---|
| Restore all sessions | Skip suspended tenant sessions. |
| Existing active socket | Disconnect or prevent message processing based on suspension policy. |
| Incoming WA message | Either stop processing or save only minimal operational error, depending on policy. |
| Outgoing message | Block. |
| QR request | Block. |
| Reconnect health check | Block. |

### WA Security Validation Checklist

Before WA tenant scoping is accepted:

1. Tenant A cannot call reconnect for Tenant B session.
2. Tenant A cannot request QR for Tenant B session.
3. Tenant A cannot delete Tenant B session or auth state.
4. Tenant A cannot send message through Tenant B active socket.
5. Incoming message for Tenant A writes `tenantId` to contact, message, ticket, note/audit side effects.
6. `AuthCreds` lookup always includes tenant context.
7. `AuthKey` lookup/upsert/delete always includes tenant context.
8. `restoreAllSessions` logs tenant/session and skips suspended tenants.
9. Health check does not revive suspended tenant sessions.
10. Fatal disconnect alerts only tenant admins and platform ops.
11. Manual backup exists before auth credential migration.
12. Rollback plan preserves existing auth credentials.

### WA Refactor Order

Do not start with `AuthCreds` deletion or required tenant fields. Safest order:

1. Add tenant ownership to `Session` plan.
2. Add nullable tenant ownership to auth storage plan.
3. Introduce tenant-aware function signatures in a compatibility layer.
4. Update route callers to pass tenant context.
5. Update socket send-message path to pass tenant context.
6. Update `processMessage` write path to include tenantId.
7. Update restore/health check to be tenant-aware.
8. Update auth helpers to require tenantId.
9. Only then make auth `tenantId` required.

## Phase 0D Verdict

Initial audit is complete. Migration 3 has now introduced tenant-aware function signatures for `createSession`, `sendMessage`, `processMessage`, history sync, and auto-assign. Auth storage reads/deletes and tenant-scoped socket emits remain future Migration 4 work.

## Phase 0E Prisma Tenant Schema Diff

Status: implemented as nullable tenant skeleton in Migration 1. The schema remains transitional: tenant-owned fields are nullable, read paths are not fully tenant-scoped yet, and global unique constraints are intentionally left untouched until a later migration.

Tujuan proposal ini adalah memberi bentuk schema yang akan kita review sebelum migration dibuat. Semua `tenantId` di fase migration pertama sebaiknya nullable dulu untuk menjaga data existing dan menghindari downtime.

### Lean Assumption

Kondisi aktual: belum ada customer aktif, belum ada tester eksternal, dan user aktif praktis hanya founder/operator.

Karena itu, proposal schema harus dipakai secara lean:

1. Buat `Tenant` root.
2. Buat satu default tenant untuk data internal/demo saat ini.
3. Untuk tahap awal, satu user hanya perlu berada di satu tenant.
4. Jangan buat `TenantMembership` dulu.
5. Jangan buat model `PlatformUser` terpisah dulu.
6. Gunakan `platformRole` nullable di `User` sebagai pemisahan internal paling kecil.
7. Jangan implement billing, plan enforcement, atau self-serve signup.
8. Jangan setup Redis/BullMQ atau microservices sebelum tenant boundary dasar terbukti.

### Proposed New Models

```prisma
model Tenant {
  id        String  @id @default(uuid())
  name      String
  slug      String  @unique
  status    String  @default("active")
  plan      String? @default("pilot")
  createdAt Int     @map("created_at")
  updatedAt Int?    @map("updated_at")

  sessions        Session[]
  users           User[]
  contacts        Contact[]
  messages        Message[]
  internalNotes   InternalNote[]
  auditLogs       AuditLog[]
  cannedResponses CannedResponse[]
  systemSettings  SystemSetting[]
  ticketHistory   TicketHistory[]
  agentStateLogs  AgentStateLog[]
  authCreds       AuthCreds[]
  authKeys        AuthKey[]

  @@index([status])
  @@map("tenants")
}
```

Open decision:

- `Tenant.slug` boleh dipakai untuk internal admin/search, tetapi jangan dipakai sebagai security boundary.
- `status` awal cukup `active`, `onboarding`, `suspended`.
- `plan` awal hanya metadata. Jangan enforce billing dulu.

### Proposed Field Additions

Ini arah diff konseptual, bukan patch langsung.

```prisma
model Session {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, status])
}
```

```prisma
model Contact {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, sessionId, ticketStatus, lastTimestamp])
  @@index([tenantId, assignedTo, ticketStatus])
  @@index([tenantId, ticketNumber])
}
```

```prisma
model Message {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, sessionId, remoteJid, timestamp])
  @@index([tenantId, timestamp])
}
```

```prisma
model User {
  tenantId     String? @map("tenant_id")
  tenant       Tenant? @relation(fields: [tenantId], references: [id], onDelete: SetNull)
  platformRole String? @map("platform_role")

  @@index([tenantId, role, status])
  @@index([platformRole])
}
```

```prisma
model InternalNote {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, sessionId, contactJid])
}
```

```prisma
model AuditLog {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: SetNull)

  @@index([tenantId, createdAt])
  @@index([tenantId, action, createdAt])
}
```

```prisma
model CannedResponse {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, category])
  // Replace global shortcut unique later:
  // @@unique([tenantId, shortcut])
}
```

```prisma
model SystemSetting {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  // Replace key primary-key later:
  // @@unique([tenantId, key])
}
```

```prisma
model TicketHistory {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, closedAt])
  @@index([tenantId, sessionId, jid])
  @@index([tenantId, ticketNumber])
}
```

```prisma
model AgentStateLog {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, userId, changedAt])
}
```

```prisma
model AuthCreds {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, sessionId])
}
```

```prisma
model AuthKey {
  tenantId String? @map("tenant_id")
  tenant   Tenant? @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@index([tenantId, sessionId, type])
  // Replace unique later:
  // @@unique([tenantId, sessionId, type, keyId])
}
```

### Constraints That Need Two-Step Migration

Do not change these constraints in the same step as adding `tenantId`.

| Current Constraint | Proposed End State | Reason To Delay |
|---|---|---|
| `Contact.ticketNumber @unique` | `@@unique([tenantId, ticketNumber])` or tenant-prefixed ticket number | Existing ticket numbers must be audited first. |
| `CannedResponse.shortcut @unique` | `@@unique([tenantId, shortcut])` | Existing data may have no tenantId during transition. |
| `SystemSetting.key @id` | composite key or surrogate id plus `@@unique([tenantId, key])` | This is invasive because many routes use `findUnique({ key })`. |
| `AuthCreds.sessionId @id` | keep sessionId id or move to composite after review | Credential migration must be extra conservative. |
| `AuthKey(sessionId, type, keyId)` | `tenantId, sessionId, type, keyId` | Must update auth helper code before enforcing. |

### Migration Phase Proposal

#### Migration 1: Add Tenant Skeleton

DB changes:

1. Create `Tenant`.
2. Add nullable `tenantId` columns to tenant-owned models.
3. Add non-unique tenant-aware indexes only.
4. Do not change existing unique constraints yet.

Code changes:

1. None, or only generated Prisma client if needed.
2. No runtime behavior change.

Validation:

1. Migration applies cleanly.
2. Existing app still runs.
3. Existing tests/typecheck pass.

#### Migration 2: Backfill Default Tenant

DB/data changes:

1. Create default tenant row.
2. Backfill every existing row to default tenant.
3. Verify no null `tenantId` remains for tenant-owned data.

Validation SQL:

```sql
SELECT COUNT(*) FROM sessions WHERE tenant_id IS NULL;
SELECT COUNT(*) FROM contacts WHERE tenant_id IS NULL;
SELECT COUNT(*) FROM messages WHERE tenant_id IS NULL;
SELECT COUNT(*) FROM auth_creds WHERE tenant_id IS NULL;
SELECT COUNT(*) FROM auth_keys WHERE tenant_id IS NULL;
```

#### Migration 3: Write Path Tenant-Aware

Code changes:

1. New request-driven writes include `req.user.tenantId`.
2. Socket auth carries `tenantId`, and socket `send-message` passes tenant context.
3. WA/session functions accept tenant context where writes happen.
4. System/background writes use the internal default tenant compatibility path.
5. Startup includes a small idempotent backfill for any transitional `tenantId = null` rows.

Validation:

1. Create session writes tenantId.
2. Incoming message writes tenantId.
3. Outgoing message writes tenantId.
4. AuthCreds/AuthKey writes tenantId.
5. User invites, canned responses, settings, notes, audit logs, and ticket history write tenantId.

Implemented default tenant:

- `00000000-0000-0000-0000-000000000001`
- slug: `default`

Still intentionally not solved after tenant write-path migration:

1. Socket event rooms are not yet tenant-isolated.
2. `CannedResponse.shortcut` is still globally unique.
3. `Contact.ticketNumber` is still globally unique.
4. Auth storage lookup/delete helpers are not yet tenant-required.
5. Real integration tests for cross-tenant isolation are still required before external onboarding.

Migration 4 HTTP read-path status:

1. Core `sessions.routes.ts` reads and direct contact/message/note/ticket search access are tenant-scoped.
2. `media.routes.ts` media lookup is tenant-scoped.
3. `monitoring.routes.ts` activity feed and reset-unread write are tenant-scoped.
4. `dashboard.routes.ts` CSV export is tenant-scoped.
5. `users.routes.ts`, `canned.routes.ts`, and `audit.routes.ts` are tenant-scoped for reads and ownership-sensitive mutations.
6. `monitoring.routes.ts` overview/agents/queue and `dashboard.routes.ts` summary aggregates are tenant-scoped.
7. `settings.routes.ts` and runtime setting consumers now use per-tenant `SystemSetting` rows keyed by `(tenantId, key)`.
8. Remaining Migration 4 work is socket event delivery isolation and real integration tests.

#### Migration 4: Read Path Tenant-Scoped

Code changes:

1. HTTP reads filter by `tenantId`.
2. Route ownership matrix checklist passes.
3. Socket event ownership matrix checklist remains pending.

Validation:

1. Tenant A cannot read Tenant B data.
2. Tenant A cannot receive Tenant B socket events.

Hard gate:

Migration 4 must not be considered complete without automated integration tests that explicitly assert cross-tenant isolation. Manual smoke testing is not enough here because tenant data bleed is a security failure, not a UI bug.

Required integration tests before go-live:

1. Tenant A cannot list Tenant B sessions.
2. Tenant A cannot fetch Tenant B contact by guessed `sessionId` and `jid`.
3. Tenant A cannot fetch Tenant B messages.
4. Tenant A cannot download Tenant B media.
5. Tenant A cannot assign Tenant B contact.
6. Tenant A cannot transfer Tenant B contact.
7. Tenant A cannot close Tenant B ticket.
8. Tenant A cannot read Tenant B internal notes.
9. Tenant A cannot read Tenant B canned responses.
10. Tenant A cannot read Tenant B audit logs.
11. Tenant A dashboard summary excludes Tenant B messages, contacts, tickets, agents, and ticket history.
12. Tenant A monitoring queue/activity excludes Tenant B data.
13. Tenant A settings reads/writes do not affect Tenant B settings.
14. Tenant A socket client does not receive Tenant B `new-message`, `connection-status`, `qr`, `contact-assigned`, or `ticket-closed` events.
15. Platform admin access uses platform routes only and is audited separately from tenant user actions.

Test fixture requirements:

1. Seed at least two tenants: `tenant_a` and `tenant_b`.
2. Seed at least one owner/supervisor/agent per tenant.
3. Seed one WhatsApp session per tenant.
4. Seed contacts with similar or deliberately confusing identifiers across tenants.
5. Seed messages, media metadata, notes, settings, canned responses, audit logs, and ticket history for both tenants.
6. Use authenticated requests for Tenant A against Tenant B identifiers and assert `403` or `404`, never data.
7. Assert aggregate endpoints return exact counts for Tenant A only.
8. Assert socket events are only received by the expected tenant room/user.

Go-live rule:

If any cross-tenant isolation test is missing, flaky, or skipped, the product is not ready for multi-customer go-live.

#### Migration 5: Tighten Constraints

DB changes:

1. Make required tenantId fields non-null.
2. Replace global unique constraints with tenant-aware constraints where needed.
3. Keep platform/global nullable fields only where explicitly required.

Validation:

1. No null tenant-owned rows.
2. Unique constraint changes do not break existing data.
3. Performance indexes are used on high-volume queries.

### Open Decisions Before Real Migration

Lean decisions for first implementation:

1. One email belongs to one tenant only for now.
2. Platform admins stay in `User` with nullable `platformRole`.
3. Do not create `TenantMembership` yet.
4. Do not create separate `PlatformUser` yet.
5. Keep `sessionId` globally random and unique.
6. Use a default tenant for current internal/demo data.

Open decisions that can wait:

1. Whether one email can join multiple tenants later.
2. Whether `SystemSetting` should get a surrogate `id`, or use composite unique through Prisma.
3. Whether `ticketNumber` should become tenant-prefixed, or only unique per tenant.
4. Whether suspended tenant sessions should be disconnected immediately or only blocked on next operation.

### Schema Diff Verdict

This proposal is lean enough to become the basis for Migration 1, but it still should not be applied blindly.

It is ready for review against:

- model ownership matrix
- route ownership matrix
- socket event matrix
- WA session ownership matrix
- operational rollback requirements

Next smallest task:

1. Draft Migration 1 only: `Tenant` model plus nullable `tenantId` fields and safe indexes.
2. Do not add `TenantMembership`.
3. Do not split microservices.
4. Do not tighten constraints yet.
5. Do not change runtime query behavior yet.
