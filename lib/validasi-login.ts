/**
 * Penandaan field yang tidak valid pada form login dan ganti password.
 *
 * Server sudah mengembalikan kode error seragam (PRD bagian 7), jadi klien
 * hanya perlu memetakan kode itu ke field yang harus disorot merah.
 */
import type { ApiClientError } from "@/lib/api-client";

export type FieldLogin = "email" | "password" | "both" | null;
export type FieldSandi = "baru" | "konfirmasi" | null;

/** Semua path field yang ditolak pada detail error validasi dari server. */
function pathValidasi(caught: unknown): string[] {
  const details = (caught as ApiClientError | undefined)?.details;
  if (!Array.isArray(details)) return [];
  return details.map((item) => (item as { path?: string } | undefined)?.path ?? "");
}

/**
 * Kredensial salah menyorot email dan password sekaligus, error validasi
 * hanya menyorot field yang ditolak, sedangkan masalah akun (nonaktif,
 * terkunci, tidak terdaftar) cukup lewat banner.
 */
export function fieldInvalidLogin(caught: unknown): FieldLogin {
  const code = (caught as ApiClientError | undefined)?.code;
  if (code === "INVALID_CREDENTIALS") return "both";
  if (code === "VALIDATION_ERROR") {
    const paths = pathValidasi(caught);
    const email = paths.includes("email");
    const password = paths.includes("password");
    if (email && password) return "both";
    if (email) return "email";
    if (password) return "password";
    return "both";
  }
  return null;
}

/** Konfirmasi yang tidak cocok menyorot field konfirmasi saja. */
export function fieldInvalidSandi(caught: unknown): FieldSandi {
  const code = (caught as ApiClientError | undefined)?.code;
  if (code === "PASSWORD_MISMATCH") return "konfirmasi";
  if (code === "VALIDATION_ERROR") {
    const paths = pathValidasi(caught);
    if (paths.includes("confirmPassword")) return "konfirmasi";
    if (paths.includes("newPassword")) return "baru";
  }
  return null;
}

/** Kelas input: state merah mengikuti desain 01a_login_gagal_validasi. */
export function kelasInputValidasi(invalid: boolean, paddingKanan = "pr-4"): string {
  return [
    "min-h-[48px] w-full rounded-md bg-surface py-3 pl-10 font-body text-body-md text-on-surface outline-none placeholder:text-secondary-text",
    paddingKanan,
    invalid
      ? "border-2 border-danger ring-2 ring-danger/30 focus:border-danger focus:ring-danger"
      : "border border-border focus:border-accent focus:ring-2 focus:ring-accent",
  ].join(" ");
}
