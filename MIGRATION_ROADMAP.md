# 🚀 Enterprise Migration Roadmap (WA Dashboard)

Dokumen ini berisi urutan langkah perbaikan (refactoring) dari fase Development Lokal (MVP) menuju skala Production (Enterprise-ready).

> **STATUS:** Diskusi Perencanaan
> **ATURAN EKSEKUSI:** Kerjakan satu per satu secara berurutan. Jangan lompat fase.

---

## Fase 1: Perbaikan Fondasi (Mencegah Kehilangan Data)
*Prioritas Tertinggi: Menghindari limitasi SQLite (Ram/File) agar web bisa di-deploy ke Serverless (Vercel).*

- [ ] **Langkah 1.1: Migrasi Database Utama ke Supabase (PostgreSQL)**
  - Daftar dan siapkan project di Supabase.
  - Buat ulang skema tabel (`users, contacts, messages, sessions, audit_logs`, dll) di dalam Supabase via SQL Editor.
  - Ubah pustaka `sql.js` (SQLite) di `server/db.js` agar menggunakan `@supabase/supabase-js`.
  - Pastikan semua _query_ CRUD (Create, Read, Update, Delete) berubah menjadi sintaks asinkronus Supabase.

- [ ] **Langkah 1.2: Memindah Sistem Penyimpanan "Kunci" WhatsApp Baileys**
  - Buat script _Custom Auth State_ untuk pustaka Baileys.
  - Alihkan penyimpanan kredensial `useMultiFileAuthState` dari folder fisik (`/sessions`) menuju ke tabel Supabase.
  - Uji kemudi: Coba matikan/restart server Node lokal, dan pastikan sesi QR tidak putus/reset.

---

## Fase 2: Robustisasi Kode (Anti Server Crash)
*Memastikan jika Meta/WhatsApp ngirim Payload yang korup, server Node.js tidak mati mendadak.*

- [ ] **Langkah 2.1: Migrasi ke TypeScript (Tipe Statis)**
  - Konversi semua `*.js` di folder `server/` ke `*.ts`.
  - Ekspor/impor _Interface_ ketat atas semua variabel dari Supabase dan event `baileys`.
  - Pasang TypeScript Compiler (`tsc`) pada build script.
- [ ] **Langkah 2.2: Pasang ESLint dan Global Error Handler**
  - Tangkap dan amankan seluruh `unhandledRejection` (Error Asinkronus) di file Express & Socket.io.
  - Pastikan setiap blok `try/catch` mengembalikan response JSON yang rapi, bukan malah menghentikan _event loop_.

---

## Fase 3: Skalabilitas (Sistem Antrean Beban Berat)
*Berfungsi sebagai rem dan pengatur lalu lintas saat ratusan/ribuan chat membludak di waktu yang sama.*

- [ ] **Langkah 3.1: Pasang Redis dan BullMQ**
  - Install Redis lokal (lewat WSL / Docker) untuk keperluan _development_.
  - Integrasikan `BullMQ` (Pustaka antrean memori).
- [ ] **Langkah 3.2: Arsitektur _Worker_ Antrean**
  - Hapus logika _langsung tulis ke Database_ di dalam fungsi perantara Baileys (`messages.upsert`).
  - Ganti dengan `Queue.add('incoming-chat', data)`.
  - Buat **Worker Node.js** tersendiri yang tugasnya narik data dari `Queue` sedikit demi sedikit untuk dimasukkan ke Supabase secara aman.

---

## Fase 4: Pemisahan Jeroan (Microservices)
*Memisahkan Otak dan Tangan aplikasi agar performa UI tidak terganggu kerja sistem Bot.*

- [ ] **Langkah 4.1: Dekopling Repo**
  - Pisahkan / Buat 3 Server Logis:
    1. **Dashboard Frontend:** Hanya berisi React / UI Vite.
    2. **WhatsApp Bot Worker:** Hanya menjalankan proses Baileys + Antrean Redis.
    3. **Dashboard WebSockets API:** Mengelola Socket.io, login manajer, dan Auth.

---

## Fase 5: Go Live (Deployment Eksekusi Akhir)
*Meluncurkan layanan ke internet untuk bisa diakses oleh Klien / Agen secara umum.*

- [ ] **Langkah 5.1: Konfigurasi Deployment**
  - Bersihkan semua `.env`. Pisahkan struktur antara `Development`, `Staging`, dan `Production`.
  - Deploy **Dashboard Frontend** (Repo 1) menuju akun **Vercel** gratis.
  - Deploy **WhatsApp Bot Worker & API Server** (Repo 2 & 3) menuju penyedia Docker/PaaS yang tahan lama seperti **Railway / Render / VPS Server Hostinger**.
- [ ] **Langkah 5.2: Monitoring (Opsional)**
  - Sambungkan sistem *error tracking* seperti Sentry agar ketika sistem ada yang _crash_, laporan error langsung masuk ke Email tim Developer.
