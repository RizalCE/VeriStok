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

- Tautan: `https://veristok.vercel.app` (ganti dengan URL deploy Anda)
- Akun demo: `DEMO_OWNER_EMAIL`, `DEMO_ADMIN_EMAIL`, `DEMO_STAFF_EMAIL`
  (bawaan: `owner@gmail.com`, `admin@gmail.com`, `staff@gmail.com`)
- Password: bersama untuk ketiganya, diambil dari env `DEMO_PASSWORD`

> Tangkapan layar belum disertakan. UI masih dalam tahap perbaikan, jadi
> screenshot akan ditambahkan setelah tampilan selesai dirapikan.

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

| Endpoint | Jadwal | Fungsi |
| --- | --- | --- |
| `GET /api/v1/cron/expire-pending` | harian 03:00 | Membatalkan pengajuan PENDING yang lewat 7 hari |
| `GET /api/v1/cron/reset-demo` | Minggu 04:00 | Menghapus akun buatan pengunjung lalu membuat ulang data demo |
| `GET /api/v1/health` | harian 08:00 | Keep-alive: mengecek koneksi database agar project Supabase tidak di-pause |

Semua endpoint cron memakai header `Authorization: Bearer <CRON_SECRET>`.
`reset-demo` menolak jalan kalau `DEMO_MODE` bukan `true`, jadi data di
environment yang bukan demo tidak pernah terhapus.

## Perintah yang tersedia

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan |
| `npm run build` | Build produksi (termasuk `prisma generate`) |
| `npm run lint` / `npm run typecheck` | ESLint dan TypeScript |
| `npm test` | Vitest (butuh database; jalankan tanpa dev server aktif) |
| `npm run db:migrate` / `db:deploy` | Migrasi database pengembangan / produksi |
| `npm run db:seed` | Seed satuan + akun demo + data demo |
| `npm run db:seed:dummy` | Hanya data demo |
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
design/              Referensi desain lokal (tidak ikut commit)
```

## Status implementasi

Tahap 1 sampai 7 dari PRD selesai. Tahap 8 (review checklist syarat rilis v1)
sedang dikerjakan: Playwright belum dijalankan di CI, dan beberapa poin
operasional (backup, branch protection, project Supabase terpisah) belum
diverifikasi.
