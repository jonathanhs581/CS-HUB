# CS-HUB Pilot Smoke Test

Gunakan checklist ini sebelum membuka akses pilot berbayar untuk UMKM. Jalankan di staging terlebih dahulu, lalu ulangi di production setelah deploy.

## Test Record

- Environment:
- Tester:
- Date:
- Backend URL:
- Client URL:
- Commit:
- Result: Pass / Fail
- Blockers:

## Preconditions

- [ ] Backend sudah deploy dengan env staging/production yang benar.
- [ ] Client sudah deploy dan `VITE_API_URL` mengarah ke backend `/api`.
- [ ] Database migration sudah dijalankan dengan `npm run migrate:deploy`.
- [ ] Clerk app sudah punya allowed origins dan redirect URL yang sesuai.
- [ ] Supabase storage bucket `whatsapp-media` tersedia dan private.
- [ ] Minimal ada satu nomor WhatsApp test yang aman dipakai.
- [ ] Minimal ada dua akun test: super admin dan agent.

## 1. Platform Health

- [ ] `GET /api/health` return 200.
- [ ] `GET /api/ready` return 200 setelah server selesai startup.
- [ ] Backend log tidak mencetak token, cookie, request body, raw query string, database URL, atau service-role key.
- [ ] Refresh client tidak menampilkan blank page.
- [ ] Hard refresh route internal, misalnya `/dashboard` atau `/users`, tetap membuka app.

Expected result:

- App reachable, backend ready, dan tidak ada error startup fatal.

## 2. Auth And Roles

- [ ] Super admin bisa login.
- [ ] Super admin bisa membuka Dashboard, Users, Settings, Monitoring, Executive dashboard, Canned responses, dan Audit logs.
- [ ] Super admin invite user baru dari Users page.
- [ ] User baru menerima invitation Clerk dan bisa sign up.
- [ ] Role user bisa diubah menjadi `agent`.
- [ ] Agent bisa login dan hanya melihat area yang diizinkan.
- [ ] User dengan role `unset` tidak bisa masuk ke app utama.
- [ ] Logout lalu login ulang tidak kehilangan role/session app.

Expected result:

- Role enforcement sesuai akses, tanpa error 500 atau loop login.

## 3. WhatsApp Session Lifecycle

- [ ] Super admin membuat WhatsApp session baru.
- [ ] QR muncul.
- [ ] QR bisa discan dari WhatsApp Linked Devices.
- [ ] Status session berubah menjadi connected.
- [ ] Restart backend.
- [ ] Setelah backend hidup, session restore otomatis atau status menjadi disconnected/scanning dengan alasan yang bisa ditindaklanjuti.
- [ ] Delete session membersihkan session dari dashboard.

Expected result:

- Session bisa dibuat, connect, dan restart backend tidak membuat app tidak usable.

## 4. Core Customer Service Workflow

- [ ] Kirim pesan dari nomor customer test ke nomor WhatsApp yang sudah connected.
- [ ] Pesan masuk muncul di dashboard.
- [ ] Contact/ticket baru punya status open.
- [ ] Auto-assign berjalan jika setting aktif dan agent online.
- [ ] Agent yang assigned bisa membuka conversation.
- [ ] Agent yang assigned bisa mengirim balasan text.
- [ ] Customer menerima balasan di WhatsApp.
- [ ] Pesan dari agent tampil realtime di thread.
- [ ] Agent bisa menambahkan internal note.
- [ ] Note muncul di thread/action panel.
- [ ] Agent bisa menutup ticket.
- [ ] Ticket berpindah ke closed/archive state.
- [ ] Customer mengirim pesan baru setelah ticket ditutup.
- [ ] Ticket baru terbuka lagi sesuai behavior strict SLA.

Expected result:

- Flow pesan masuk, assignment, reply, note, close, dan reopen berjalan tanpa refresh manual wajib.

## 5. Assignment And Access Control

- [ ] Super admin bisa assign ticket ke agent.
- [ ] Super admin bisa transfer ticket ke agent lain.
- [ ] Super admin bisa unassign ticket.
- [ ] Agent tidak bisa membalas contact yang bukan assigned kepadanya.
- [ ] Monitoring queue bisa assign unassigned ticket ke agent.
- [ ] Ticket count agent berubah setelah assign/close.

Expected result:

- Assignment konsisten di dashboard, monitoring, dan backend authorization.

## 6. Admin Features

- [ ] Settings page load.
- [ ] Ubah `auto_assign_enabled`, simpan, lalu refresh halaman.
- [ ] Ubah SLA threshold, simpan, lalu refresh halaman.
- [ ] Canned response bisa dibuat.
- [ ] Canned response bisa diedit.
- [ ] Canned response bisa dipakai di composer.
- [ ] Canned response bisa dihapus.
- [ ] Monitoring page load dengan overview, agents, queue, dan activity.
- [ ] Executive dashboard load dengan KPI dan chart.
- [ ] Audit logs load.
- [ ] Audit logs mencatat invite/update user, assignment, message sent, settings update, canned response update, dan ticket close.

Expected result:

- Fitur admin utama berfungsi dan audit trail menangkap aksi penting.

## 7. Media Smoke Test

- [ ] Agent mengirim media kecil ke customer.
- [ ] Customer menerima media.
- [ ] Customer mengirim media kecil ke nomor WhatsApp connected.
- [ ] Media tampil di conversation atau fallback error aman.
- [ ] File di atas limit ditolak atau dilewati tanpa crash.

Expected result:

- Media path aman, tidak membuka akses public ke service-role key, dan error terlihat wajar.

## 8. Realtime And Restart

- [ ] Buka app di dua browser dengan role berbeda.
- [ ] Pesan masuk di satu browser muncul di browser lain.
- [ ] Assignment dari super admin terlihat di agent tanpa logout.
- [ ] Close ticket terlihat di monitoring/dashboard.
- [ ] Restart backend saat client terbuka.
- [ ] Client reconnect setelah backend hidup kembali.

Expected result:

- Socket reconnect tidak membuat state stuck secara permanen.

## 9. Production Sanity

- [ ] GitHub Actions CI hijau.
- [ ] `npm audit --audit-level=moderate` server hijau.
- [ ] `npm audit --audit-level=moderate` client-next hijau.
- [ ] Vite build sukses.
- [ ] Jika muncul Vite large chunk warning, catat sebagai non-blocker kecuali load time terasa mengganggu.
- [ ] Backup/PITR database production sudah dikonfirmasi sebelum pilot.

Expected result:

- Tidak ada blocker teknis sebelum user pilot masuk.

## Sign-Off

- [ ] Semua critical path pass.
- [ ] Semua blocker punya owner dan keputusan go/no-go.
- [ ] Akun test, nomor test, dan data dummy dibersihkan jika tidak diperlukan.
- [ ] Pilot owner menyetujui release.

Notes:

- Jangan lanjut pilot jika auth, message receive/send, assignment, close ticket, atau readiness gagal.
- Bug visual minor boleh masuk backlog jika tidak menghambat operator menjalankan CS workflow.
- Catat screenshot/log hanya jika tidak mengandung token, customer PII sensitif, atau isi pesan yang tidak perlu dibagikan.

