# VeriStok

Sistem manajemen inventaris gudang: barang masuk dan keluar, pengajuan yang
butuh persetujuan, stok batch dengan kedaluwarsa (FEFO), dashboard operasional,
dan audit log. Dibuat sebagai proyek portofolio dengan Next.js, Prisma, dan
Supabase.

Spesifikasi lengkap ada di `.docs/PRD.md`.

## Fitur

| Kode | Fitur |
| --- | --- |
| F01 | Autentikasi (Supabase Auth), login, logout, ganti password sementara, rate limit 5 kali gagal |
| F02 | Tiga role: Owner, Admin, Staff. Owner mengelola user, role, dan status aktif |
| F03 | Master barang: kategori, satuan, supplier, stok minimum, arsip (tidak dihapus) |
| F04 | Batch barang dengan tanggal kedaluwarsa dan peringatan kedaluwarsa |
| F05 | Barang masuk: pengajuan barang masuk + stok awal Opening Stock |
| F06 | Persetujuan: hanya bisa disetujui kalau status masih PENDING, dalam satu database transaction |
| F07 | Barang keluar: saran batch FEFO, booking stok, pembatalan otomatis setelah 7 hari |
| F08 | Koreksi stok: pengajuan koreksi masuk/keluar dengan pengarán alasan |
| F09 | Dashboard: stok menipis, hampir kedaluwarsa, antrean persetujuan, kesehatan stok, pergerakan 7 hari |
| F10 | Audit log (khusus Owner): siapa mengubah apa, tidak bisa diubah atau dihapus |

## Demo publik

- Tautan: **https://veristok.vercel.app**
- Akun demo: `DEMO_OWNER_EMAIL`, `DEMO_ADMIN_EMAIL`, `DEMO_STAFF_EMAIL`
  (bawaan: `owner@gmail.com`, `admin@gmail.com`, `staff@gmail.com`)
- Password: bersama untuk ketiganya, diambil dari env `DEMO_PASSWORD`

Data demo direset otomatis setiap Minggu (lihat bagian "Endpoint cron"), jadi
kondisi gudang selalu kembali ke kondisi awal.

> Tangkapan layar belum disertakan. UI masih dalam tahap perbaikan, jadi
> screenshot akan ditambahkan setelah tampilan selesai dirapikan.

## Deploy ke Vercel

Target deploy adalah Vercel + Supabase. Yang perlu disiapkan:

1. **Link project.** `npx vercel link` lalu `npx vercel env pull .env.production.local`.
2. **Isi env production** (dashboard Vercel > Settings > Environment Variables):

   | Nama | Nilai |
   | --- | --- |
   | `DATABASE_URL` | Transaction pooler Supabase, port **6543**, `?sslmode=require&uselibpqcompat=true&pgbouncer=true` |
   | `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Kunci publishable/anon |
   | `SUPABASE_SERVICE_ROLE_KEY` | Kunci service_role (server only) |
   | `CRON_SECRET` | Token acak panjang; Vercel mengirimnya sebagai `Authorization: Bearer ...` ke endpoint cron |
   | `DEMO_MODE` | `true` untuk environment demo |
   | `DEMO_PASSWORD` | Password bersama untuk 3 akun demo |
   | `DEMO_OWNER_EMAIL` / `DEMO_ADMIN_EMAIL` / `DEMO_STAFF_EMAIL` | Email akun demo |

   `DATABASE_URL` wajib memakai port 6543: session pooler (5432) menahan
   koneksi dan akan habis dipakai oleh fungsi serverless.
3. **Migrasi dan seed**, dijalankan satu kali dari mesin lokal dengan
   `DATABASE_URL` produksi (backup database dulu):

   ```bash
   npx prisma migrate deploy
   npx prisma db seed
   ```

   Seed tidak ikut build script, jadi tiap deploy tidak mengulang data demo.
4. **Deploy**: `npx vercel --prod`, lalu verifikasi `GET /api/v1/health`
   mengembalikan `200` dan ketiga akun demo bisa login.

Environment non-demo (produksi nyata) sebaiknya memakai `DEMO_MODE=false`:
`reset-demo` akan menolak diri sendiri dan data tidak bisa terhapus.

## Menjalankan secara lokal

Prasyarat: Node.js 22+, database PostgreSQL (Supabase atau lokal), dan project
Supabase untuk autentikasi.

```bash
npm ci                       # pasang dependensi
cp .env.example .env         # isi kredensial database dan Supabase
npm run db:deploy            # terapkan migrasi (atau npm run db:migrate untuk membuat migrasi baru)
npm run db:seed              # isi satuan + akun demo + data demo
npm run dev                  # jalankan di http://localhost:3000
```

Kalau tidak punya `DEMO_PASSWORD`, seed hanya mengisi satuan dan melewati akun
demo. Untuk membuat satu user Owner secara manual:

```bash
npm run user:create -- --email owner@contoh.com --name "Budi" --role OWNER
```

Perintah tersebut membuat password sementara acak yang hanya ditampilkan sekali.

### Data demo

`npm run db:seed` mengisi: 9 satuan, 3 akun demo, 9 kategori, 8 supplier,
90 barang dengan 163 batch, 98 transaksi (9 menunggu keputusan), dan audit log.
Tanggal kedaluwarsa dihitung relatif terhadap hari seed, jadi selalu ada contoh
stok menipis, hampir kedaluwarsa, dan kedaluwarsa.

Seed bersifat idempoten: ia hanya menghapus baris miliknya sendiri (transaksi
ber-key `demo-`, barang ber-SKU `BRG-`) lalu membuat ulang.

## Diagram alur

```mermaid
flowchart TD
    A[Staff mengajukan barang masuk] --> B{Staf validasi?}
    B -- tidak --> C[Ajukan koreksi stok]
    C --> B
    B -- ya --> D[Simpan ke tabel stock_batches]
    D --> E[Dashboard & audit log terupdate]

    F[Staff mengajukan barang keluar] --> G[Server saran batch FEFO]
    G --> H[Stok tersedia cukup?]
    H -- tidak --> I[Ditolak, ajukan lain]
    H -- ya --> J[Booking stok naik, status PENDING]
    J --> K{Admin/Owner menyetujui?}
    K -- tolak --> L[Booking dilepas]
    K -- batal --> L
    K -- setujui --> M[Stok berkurang, batch FEFO dipakai]
    M --> N[Audit log]

    O[Pengajuan lewat 7 hari] --> P[Cron expire-pending membatalkan otomatis]
```

## Keputusan teknis

| Area | Keputusan | Alasan |
| --- | --- | --- |
| Framework | Next.js (App Router) + React + TypeScript | Server Component untuk halaman, Route Handler untuk REST API sesuai PRD bagian 7 |
| Database | PostgreSQL (Supabase) + Prisma ORM | Schema dan migrasi SQL eksplisit, transaksi database untuk integritas stok |
| Autentikasi | Supabase Auth + `users` tabel sendiri | Password dan sesi dikelola Supabase; role dicek di server pada setiap request, tidak mengandalkan RLS saja |
| Integritas stok | Database transaction + row locking (`SELECT ... FOR UPDATE`) | Pengecekan stok dan booking harus atomik, diuji dengan dua pengajuan serentak |
| Batch keluar | FEFO (batch paling cepat kedaluwarsa) | Batch kedaluwarsa tidak boleh dipakai untuk stok tersedia; item bisa dibagi ke beberapa batch |
| Tanggal | Seluruh perhitungan tanggal memakai WIB (Asia/Jakarta) | Satu zona waktu untuk seluruh perhitungan tanggal dan tampilan |
| Styling | Tailwind CSS + komponen shadcn/ui, token warna/ukuran di `app/globals.css` | Mengikuti desain Stitch, token dipakai lewat kelas utility |
| Validasi | Zod di setiap Route Handler | Server hanya menerima field yang diizinkan; `status` dan `approved_by` diisi server |
| Pengujian | Vitest (logika dan API, PostgreSQL asli) + Playwright (alur browser) | Skenario booking dan persetujuan serentak diuji terhadap database nyata |
| Cron | Vercel Cron untuk pembatalan 7 hari dan reset data demo | Menjalankan tugas terjadwal tanpa server sendiri |

## Endpoint cron

| Endpoint | Jadwal (UTC) | Fungsi |
| --- | --- | --- |
| `GET /api/v1/cron/expire-pending` | harian 03:00 | Membatalkan pengajuan PENDING yang lewat 7 hari |
| `GET /api/v1/cron/reset-demo` | Minggu 04:00 | Menghapus akun buatan pengunjung lalu membuat ulang data demo |
| `GET /api/v1/health` | harian 08:00 | Keep-alive: mengecek koneksi database agar project Supabase tidak di-pause |

Semua endpoint cron memakai header `Authorization: Bearer <CRON_SECRET>`.
`reset-demo` menolak jalan kalau `DEMO_MODE` bukan `true`, jadi data di
environment yang bukan demo tidak pernah terhapus.

> Jadwal di atas memakai UTC. Pada paket Hobby Vercel, cron dijalankan paling
> cepat sekali sehari dan bisa menyala kapan saja di dalam jam tersebut
> (mis. 04:00 UTC bisa jadi 04:37 UTC). Setelah deploy, cek log cron di
> dashboard Vercel untuk melihat waktu Pastinya.

## Perintah yang tersedia

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan |
| `npm run build` | Build produksi (termasuk `prisma generate`) |
| `npm run lint` / `npm run typecheck` | ESLint dan TypeScript |
| `npm test` | Vitest (butuh database; jalankan tanpa dev server aktif) |
| `npm run test:e2e` | Playwright (butuh akun demo ter-seed; dev server dinyalakan otomatis) |
| `npm run db:migrate` / `db:deploy` | Migrasi database pengembangan / produksi |
| `npm run db:seed` | Seed satuan + akun demo + data demo |
| `npm run db:seed:dummy` | Hanya data demo |
| `npm run db:seed:perf` | Seed performa 10.000 SKU + mengukur query daftar barang |
| `npm run db:studio` | Prisma Studio |
| `npm run user:create` | Membuat satu user Owner dari terminal |

## Struktur folder

```text
app/                 Halaman dan Route Handler (App Router)
  (app)/             Halaman setelah login (dashboard, barang, transaksi, ...)
  api/v1/            REST API sesuai PRD bagian 7
components/          Komponen UI bersama (shadcn/ui) dan shell aplikasi
lib/                 Logika domain (stok, transaksi, dashboard, auth, demo)
prisma/              Schema, migrasi, dan seed
scripts/             Skrip operasional (seed, buat user, screenshot)
tests/               Uji Vitest
e2e/                 Uji E2E Playwright
design/              Referensi desain lokal (tidak ikut commit)
```

## Uji E2E

`npm run test:e2e` menjalankan Playwright terhadap aplikasi yang sedang
berjalan (dev server dinyalakan otomatis bila belum ada). Dua skenario:

- halaman yang dilindungi mengarahkan pengunjung ke halaman masuk;
- alur utama: Staff mengajukan barang keluar, Admin menyetujui, dan stok
  barang berkurang satu.

Syarat: database sudah di-seed (`npm run db:seed`) dan `DEMO_PASSWORD` terisi.
Password akun demo dibaca dari env `DEMO_PASSWORD` (atau `E2E_PASSWORD`).

Di CI, job `e2e` berjalan hanya kalau secret GitHub `DEMO_PASSWORD`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan
`SUPABASE_SERVICE_ROLE_KEY` sudah diisi. Tanpa secret, job itu **dilewati**,
bukan dianggap lolos.

## Checklist rilis v1

Status di bawah diverifikasi dari isi repo, kecuali baris "Perlu tindakan
manual" yang harus dicek di dashboard Supabase, GitHub, atau Vercel.

| Item | Status | Bukti |
| --- | --- | --- |
| RLS aktif di tabel internal | Terpenuhi | migrasi `20261216185748_add_rls_prisma_migrations`, tanpa policy |
| Otorisasi per role di server | Terpenuhi | `lib/auth.ts`, dicek di setiap Route Handler |
| Sesi diverifikasi dengan `getUser()` | Terpenuhi | `lib/auth.ts` |
| `must_change_password` dipaksa | Terpenuhi | `requireUser()` |
| `status` dan `approved_by` diisi server | Terpenuhi | validasi Zod di Route Handler |
| Anti-CSRF (cek `Origin`) | Terpenuhi | `assertSameOrigin` di `lib/api.ts` |
| Endpoint cron wajib token | Terpenuhi | 401 tanpa header `Authorization` |
| Akun demo terkunci saat `DEMO_MODE=true` | Terpenuhi | 403 `DEMO_ACCOUNT_PROTECTED` |
| Rate limit login | Terpenuhi | `lib/login-lock.ts` (5 gagal / 15 menit) |
| Audit log hanya bisa dibaca | Terpenuhi | hanya ada `GET /api/v1/audit-logs` |
| Header keamanan | Terpenuhi | `next.config.ts` (CSP, HSTS, nosniff) |
| Pagination dan batas Zod | Terpenuhi | `pageSize` maksimal 100, quantity positif, alasan 500 karakter |
| Sesi dicabut setelah ganti password | Terpenuhi | `passwordChangedAt` + `isSessionStale` |
| CI: lint, typecheck, Vitest, build | Terpenuhi | `.github/workflows/ci.yml` |
| Uji E2E alur utama | Terpenuhi | `e2e/alur-utama.spec.ts` |
| CI: Playwright | Tertunda | job `e2e` butuh secret Supabase; tanpa secret dilewati |
| Dependabot | Sengaja dimatikan | commit `2afa6d8`; pembaruan keamanan tetap otomatis di GitHub |
| Seed performa 10.000 SKU (< 2 detik) | Terpenuhi | `npm run db:seed:perf`: 10.000 SKU, query daftar barang 1.535 ms |
| Backup database dan uji restore | Perlu tindakan manual | dashboard Supabase |
| Project Supabase dev dan prod terpisah | Sengaja dipakai bersama | Satu project Supabase dipakai dev dan demo; cron reset-demo Minggu juga menyapu data dev. Pisahkan kalau nanti ada data nyata yang harus dilindungi |
| Signup publik dimatikan | Perlu tindakan manual | dashboard Supabase > Authentication |
| Branch protection `main` | Perlu tindakan manual | pengaturan repository GitHub |
| Secret scanning GitHub | Perlu tindakan manual | pengaturan repository GitHub |
| Migrasi produksi (`migrate deploy`) didahului backup | Terpenuhi | `prisma migrate deploy` dijalankan manual ke database demo sebelum deploy pertama |

Catatan performa: `listProducts` masih memuat seluruh barang ke memori sebelum
di-paginasi. Pada 10.000 SKU, query daftar barang sudah 1,5 detik, jadi
pushing pagination ke database perlu jadi prioritas kalau jumlah SKU terus
bertambah. Bersihkan data uji dengan `npm run db:seed:perf -- --bersihkan`.

## Status implementasi

Tahap 1 sampai 7 dari PRD selesai. Tahap 8 (review checklist syarat rilis v1)
sudah dikerjakan sampai batas yang bisa diverifikasi dari repo: ada uji E2E
Playwright yang benar-benar berjalan, checklist rilis tercatat di README, dan
butuh hanya tersisa butir operasional yang hanya bisa dicek di dashboard
Supabase, GitHub, dan Vercel (lihat tabel "Checklist rilis v1").
