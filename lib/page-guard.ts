import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import type { Role } from "@/lib/generated/prisma/enums";

/**
 * Penjaga akses untuk halaman (bukan API).
 * Tanpa sesi -> ke /login; password sementara belum diganti -> ke /ganti-password;
 * role tidak cocok -> ke beranda.
 */
export async function requirePageUser(options?: { roles?: Role[] }) {
  const user = await getSessionUser().catch(() => null);

  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/ganti-password");
  if (options?.roles && !options.roles.includes(user.role)) redirect("/");

  return user;
}
