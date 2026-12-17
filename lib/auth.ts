import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSessionStale, readTokenIssuedAt } from "@/lib/session";
import type { Role } from "@/lib/generated/prisma/enums";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
};

/**
 * User yang sedang login, atau null.
 * Sesi dibuat sebelum password di-reset dianggap tidak berlaku lagi (F02).
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const row = await db.user.findUnique({ where: { id: data.user.id } });
  if (!row || !row.isActive) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const issuedAt = readTokenIssuedAt(sessionData.session?.access_token);

  if (isSessionStale(issuedAt, row.passwordChangedAt)) return null;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
  };
}

/**
 * Penjaga akses untuk Route Handler.
 * - belum login -> 401
 * - password sementara belum diganti -> 403 (kecuali endpoint yang diizinkan)
 * - role tidak cocok -> 403
 */
export async function requireUser(options?: { roles?: Role[]; allowPasswordChange?: boolean }) {
  const user = await getSessionUser();

  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "Anda harus masuk terlebih dahulu.");
  }

  if (!options?.allowPasswordChange && user.mustChangePassword) {
    throw new ApiError(403, "PASSWORD_CHANGE_REQUIRED", "Ganti password sementara sebelum melanjutkan.");
  }

  if (options?.roles && !options.roles.includes(user.role)) {
    throw new ApiError(403, "FORBIDDEN", "Anda tidak punya hak akses untuk tindakan ini.");
  }

  return user;
}
