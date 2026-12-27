import { createSupabaseAdmin } from "@/lib/supabase/admin";
import type { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Akun demo untuk demo publik (PRD tahap 7).
 *
 * Tiga akun bawaan (Owner, Admin, Staff) dibuat oleh seed dan dipakai untuk
 * login demo publik. Email bisa dioverride lewat env supaya demo tidak memakai
 * alamat yang sama antar deploy.
 */

const EMAIL_DEFAULT = {
  OWNER: "owner@gmail.com",
  ADMIN: "admin@gmail.com",
  STAFF: "staff@gmail.com",
} as const;

const NAMA_DEFAULT = {
  OWNER: "Pemilik Toko",
  ADMIN: "Admin Gudang",
  STAFF: "Staff Gudang",
} as const;

export type DemoRole = keyof typeof EMAIL_DEFAULT;

/** Email akun demo untuk satu role (dari env, atau alamat bawaan). */
export function demoEmail(role: DemoRole): string {
  const dariEnv = process.env[`DEMO_${role}_EMAIL`];
  return (dariEnv ?? EMAIL_DEFAULT[role]).trim().toLowerCase();
}

/** Semua email akun demo. */
export function demoEmails(): string[] {
  return (Object.keys(EMAIL_DEFAULT) as DemoRole[]).map(demoEmail);
}

/** True kalau email tersebut salah satu akun demo. */
export function isDemoEmail(email: string): boolean {
  return demoEmails().includes(email.trim().toLowerCase());
}

/**
 * Mode demo aktif? Mengaktifkan reset data demo berkala dan mengunci akun demo
 * supaya tidak bisa diubah role, status, atau passwordnya.
 */
export function demoModeAktif(): boolean {
  return process.env.DEMO_MODE === "true";
}

type KlienDb = Pick<PrismaClient, "user" | "transaction" | "transactionItem" | "auditLog" | "loginAttempt">;

/**
 * Buat atau sinkronkan 3 akun demo (Supabase Auth + tabel users).
 *
 * Dilewati tanpa error kalau DEMO_PASSWORD atau kredensial Supabase belum ada,
 * supaya `prisma db seed` di CI (yang tidak punya Supabase) tetap jalan.
 */
export async function ensureDemoAccounts(
  db: KlienDb,
): Promise<{ status: "dilewati" | "siap"; akun: { email: string; role: DemoRole }[] }> {
  const password = process.env.DEMO_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!password || !url || !key) {
    return { status: "dilewati", akun: [] };
  }

  const admin = createSupabaseAdmin();
  const akun: { email: string; role: DemoRole }[] = [];

  const { data: daftar, error: errorList } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (errorList) throw new Error(`Gagal membaca daftar user Supabase: ${errorList.message}`);

  for (const role of Object.keys(EMAIL_DEFAULT) as DemoRole[]) {
    const email = demoEmail(role);
    const nama = NAMA_DEFAULT[role];

    const authUser = daftar.users.find((user) => user.email?.toLowerCase() === email) ?? null;
    let authId: string;

    if (authUser) {
      const { error } = await admin.auth.admin.updateUserById(authUser.id, { password });
      if (error) throw new Error(`Gagal mengatur password ${email}: ${error.message}`);
      authId = authUser.id;
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error(`Gagal membuat akun ${email}: ${error?.message ?? "tidak diketahui"}`);
      authId = data.user.id;
    }

    const lama = await db.user.findUnique({ where: { email } });
    if (lama && lama.id !== authId) {
      // Baris lama punya id berbeda dari akun Auth. Mengganti id-nya bisa
      // memutus riwayat transaksi, jadi akun dibiarkan apa adanya.
      throw new Error(
        `Akun ${email} punya id berbeda di tabel users (${lama.id}) dan Supabase Auth (${authId}). Perbaiki manual.`,
      );
    }

    await db.user.upsert({
      where: { email },
      update: { name: nama, role, isActive: true, mustChangePassword: false, passwordChangedAt: new Date() },
      create: {
        id: authId,
        email,
        name: nama,
        role,
        isActive: true,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });

    akun.push({ email, role });
  }

  return { status: "siap", akun };
}

/**
 * Hapus akun buatan pengunjung (semua akun selain akun demo), baik di tabel
 * users maupun di Supabase Auth (PRD bagian 8).
 */
export async function hapusAkunPengunjung(db: KlienDb): Promise<{ email: string[] }> {
  const demo = demoEmails();
  const pengunjung = await db.user.findMany({
    where: { email: { notIn: demo } },
    select: { id: true, email: true },
  });

  if (pengunjung.length === 0) return { email: [] };

  const id = pengunjung.map((user) => user.id);

  await db.transactionItem.deleteMany({ where: { transaction: { createdById: { in: id } } } });
  await db.transaction.deleteMany({ where: { createdById: { in: id } } });
  await db.auditLog.deleteMany({ where: { userId: { in: id } } });
  await db.user.deleteMany({ where: { id: { in: id } } });
  await db.loginAttempt.deleteMany({ where: { email: { in: pengunjung.map((user) => user.email) } } });

  try {
    const admin = createSupabaseAdmin();
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (!error && data.users) {
      for (const user of data.users) {
        const email = user.email?.toLowerCase();
        if (!email || demo.includes(email)) continue;
        await admin.auth.admin.deleteUser(user.id);
      }
    }
  } catch {
    // Supabase Auth tidak terjangkau: akun di tabel users tetap terhapus.
  }

  return { email: pengunjung.map((user) => user.email) };
}
