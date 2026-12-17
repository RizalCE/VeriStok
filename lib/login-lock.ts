import { db } from "@/lib/db";

export const MAX_LOGIN_FAILURES = 5;
export const LOCK_MINUTES = 15;

const lockUntil = () => new Date(Date.now() + LOCK_MINUTES * 60 * 1000);

/**
 * Lock dihitung per email (agregat semua IP), jadi mengganti IP tidak
 * membuka kuncian. PRD F01: 5 kali gagal -> percobaan berikutnya 429 selama 15 menit.
 */
export async function checkLoginLock(email: string) {
  const now = new Date();
  const rows = await db.loginAttempt.findMany({ where: { email } });

  const active = rows.find((row) => row.lockedUntil && row.lockedUntil > now);
  if (active?.lockedUntil) {
    return { locked: true as const, until: active.lockedUntil, failedCount: MAX_LOGIN_FAILURES };
  }

  // Kuncian yang sudah lewat: mulai hitung kegagalan dari nol.
  if (rows.some((row) => row.lockedUntil)) {
    await db.loginAttempt.updateMany({
      where: { email, lockedUntil: { not: null } },
      data: { failedCount: 0, lockedUntil: null },
    });
  }

  const failedCount = rows
    .filter((row) => !row.lockedUntil)
    .reduce((total, row) => total + row.failedCount, 0);

  return { locked: false as const, until: null, failedCount };
}

/** Catat satu kegagalan login; mengunci akun setelah 5 kegagalan. */
export async function recordLoginFailure(email: string, ip: string) {
  const row = await db.loginAttempt.upsert({
    where: { email_ip: { email, ip } },
    create: { email, ip, failedCount: 1 },
    update: { failedCount: { increment: 1 } },
  });

  const total = await db.loginAttempt.aggregate({
    where: { email },
    _sum: { failedCount: true },
  });
  const failedCount = total._sum.failedCount ?? 0;

  if (failedCount >= MAX_LOGIN_FAILURES) {
    const until = lockUntil();
    await db.loginAttempt.update({ where: { id: row.id }, data: { lockedUntil: until } });
    return { locked: true as const, until, failedCount };
  }

  return { locked: false as const, until: null, failedCount };
}

/** Login berhasil: semua catatan kegagalan dibersihkan. */
export async function clearLoginFailures(email: string) {
  await db.loginAttempt.deleteMany({ where: { email } });
}
