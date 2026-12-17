/** Aturan session yang bisa diuji tanpa server. */

/** Waktu token sesi dibuat (detik epoch) dari klaim `iat` pada access token. */
export function readTokenIssuedAt(accessToken: string | undefined): number | null {
  if (!accessToken) return null;
  const payload = accessToken.split(".")[1];
  if (!payload) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof claims.iat === "number" ? claims.iat : null;
  } catch {
    return null;
  }
}

/**
 * Sesi yang dibuat sebelum password terakhir diganti/di-reset tidak berlaku lagi (F02).
 * `issuedAt` dibandingkan dengan detik yang sama, jadi sesi baru pada detik yang sama
 * dengan reset tetap dianggap sah.
 */
export function isSessionStale(issuedAt: number | null, passwordChangedAt: Date | null): boolean {
  if (issuedAt === null || !passwordChangedAt) return false;
  return issuedAt < Math.floor(passwordChangedAt.getTime() / 1000);
}
