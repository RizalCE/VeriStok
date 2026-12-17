-- RLS untuk tabel internal Prisma (PRD bagian 9: RLS aktif di semua tabel Supabase).
-- Tanpa ini, PostgREST/Data API Supabase bisa membaca isi tabel migrasi lewat anon key.
-- Role postgres (pemilik tabel) yang dipakai Prisma tetap lolos RLS.
--
-- Dipakai DO block karena tabel _prisma_migrations tidak ada saat migrasi ini dijalankan
-- di shadow database Prisma (tabel itu dibuat Prisma sendiri setelah migrasi diterapkan).
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

-- Catatan: Prisma membuat indeks unik di bawah dengan NULLS NOT DISTINCT (lihat migrasi init).
-- Prisma tidak mendukung NULLS NOT DISTINCT di schema, jadi saat membuat migrasi baru
-- diff Prisma selalu proposes DROP INDEX untuk indeks ini. Jangan dihapus dari file migrasi:
-- indeks wajib dipertahankan agar batch tanpa kedaluwarsa dianggap sama.
