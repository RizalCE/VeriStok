import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { generateTemporaryPassword } from "@/lib/password";
import { demoModeAktif, isDemoEmail } from "@/lib/demo";
import type { Role } from "@/lib/generated/prisma/enums";

export type UserPatch = { role?: Role; isActive?: boolean };

/** Klien Prisma untuk reads; bisa diganti transaction client saat pengujian. */
type UserClient = Pick<typeof db, "user">;

/**
 * Akun demo tidak boleh diubah saat DEMO_MODE=true (PRD bagian 8): role,
 * status aktif, dan passwordnya dikunci supaya akun demo tetap bisa dipakai.
 */
export function assertBolehDiubah(email: string) {
  if (demoModeAktif() && isDemoEmail(email)) {
    throw new ApiError(
      403,
      "DEMO_ACCOUNT_PROTECTED",
      "Akun demo tidak boleh diubah (role, status aktif, atau password).",
    );
  }
}

/**
 * Aturan Owner terakhir (F02): Owner aktif terakhir tidak boleh dinonaktifkan
 * atau diturunkan role-nya, karena tidak akan ada yang bisa mengelola user lagi.
 */
export async function assertOwnerInvariant(
  targetId: string,
  patch: UserPatch,
  client: UserClient = db,
) {
  const target = await client.user.findUnique({ where: { id: targetId } });
  if (!target) {
    throw new ApiError(404, "NOT_FOUND", "User tidak ditemukan.");
  }

  assertBolehDiubah(target.email);

  const losesOwner =
    target.role === "OWNER" &&
    target.isActive &&
    ((patch.role !== undefined && patch.role !== "OWNER") || patch.isActive === false);

  if (!losesOwner) return target;

  const activeOwners = await client.user.count({ where: { role: "OWNER", isActive: true } });
  if (activeOwners <= 1) {
    throw new ApiError(
      409,
      "LAST_OWNER",
      "Tidak bisa menonaktifkan atau menurunkan role Owner aktif terakhir.",
    );
  }

  return target;
}

/** Buat user baru di Supabase Auth + tabel users, dengan password sementara. */
export async function createUserWithTemporaryPassword(input: { name: string; email: string; role: Role }) {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();

  const exists = await db.user.findUnique({ where: { email } });
  if (exists) {
    throw new ApiError(409, "EMAIL_TAKEN", "Email tersebut sudah dipakai user lain.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const admin = createSupabaseAdmin();

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: temporaryPassword,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new ApiError(409, "AUTH_ERROR", `Gagal membuat akun: ${error?.message ?? "tidak diketahui"}`);
  }

  const row = await db.user.create({
    data: {
      id: data.user.id,
      name,
      email,
      role: input.role,
      mustChangePassword: true,
      passwordChangedAt: new Date(),
    },
  });

  return { user: row, temporaryPassword };
}

/**
 * Waktu login terakhir tiap user, diambil dari Supabase Auth.
 * Dikembalikan sebagai Map id -> ISO string. Kalau Supabase tidak bisa dibaca,
 * map kosong; pemanggil tetap bisa menampilkan daftar user.
 */
export async function lastSignInByUserId(ids: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (ids.length === 0) return result;

  try {
    const admin = createSupabaseAdmin();
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error || !data.users) return result;

    for (const user of data.users) {
      if (ids.includes(user.id) && user.last_sign_in_at) {
        result.set(user.id, new Date(user.last_sign_in_at).toISOString());
      }
    }
  } catch {
    // Supabase Auth tidak terjangkau: daftar user tetap ditampilkan tanpa
    // keterangan login terakhir.
  }

  return result;
}

/** Reset password user: password acak baru, user wajib ganti saat login berikutnya. */
export async function resetUserPassword(targetId: string) {
  const target = await db.user.findUnique({ where: { id: targetId } });
  if (!target) {
    throw new ApiError(404, "NOT_FOUND", "User tidak ditemukan.");
  }

  assertBolehDiubah(target.email);

  const temporaryPassword = generateTemporaryPassword();
  const admin = createSupabaseAdmin();

  const { error } = await admin.auth.admin.updateUserById(targetId, { password: temporaryPassword });
  if (error) {
    throw new ApiError(500, "AUTH_ERROR", `Gagal me-reset password: ${error.message}`);
  }

  await db.user.update({
    where: { id: targetId },
    data: { mustChangePassword: true, passwordChangedAt: new Date() },
  });

  return { temporaryPassword };
}
