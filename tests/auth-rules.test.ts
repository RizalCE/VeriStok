import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ApiError, assertSameOrigin } from "@/lib/api";
import { checkLoginLock, clearLoginFailures, recordLoginFailure } from "@/lib/login-lock";
import { assertOwnerInvariant } from "@/lib/users";
import { isSessionStale, readTokenIssuedAt } from "@/lib/session";

const createdUserIds: string[] = [];

async function createUser(role: "OWNER" | "ADMIN" | "STAFF", isActive = true) {
  const user = await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: "Uji Aturan",
      email: `uji-${crypto.randomUUID()}@example.com`,
      role,
      isActive,
    },
  });
  createdUserIds.push(user.id);
  return user;
}

beforeEach(async () => {
  await db.loginAttempt.deleteMany({ where: { email: { endsWith: "@example.com" } } });
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.$disconnect();
});

describe("kunci login (PRD F01)", () => {
  it("mengunci akun setelah 5 kali gagal", async () => {
    const email = "kunci@example.com";

    for (let attempt = 1; attempt <= 4; attempt++) {
      const failure = await recordLoginFailure(email, "10.0.0.1");
      expect(failure.locked).toBe(false);
    }

    const fifth = await recordLoginFailure(email, "10.0.0.1");
    expect(fifth.locked).toBe(true);
    expect(fifth.until).toBeInstanceOf(Date);

    const lock = await checkLoginLock(email);
    expect(lock.locked).toBe(true);
  });

  it("menghitung kegagalan lintas IP dan mengunci per email", async () => {
    const email = " lintas-ip@example.com";
    await recordLoginFailure(email, "10.0.0.1");
    await recordLoginFailure(email, "10.0.0.2");
    await recordLoginFailure(email, "10.0.0.3");
    await recordLoginFailure(email, "10.0.0.4");

    const fifth = await recordLoginFailure(email, "10.0.0.5");
    expect(fifth.locked).toBe(true);
  });

  it("membersihkan kegagalan setelah login berhasil", async () => {
    const email = "sukses@example.com";
    await recordLoginFailure(email, "10.0.0.1");
    await recordLoginFailure(email, "10.0.0.1");

    await clearLoginFailures(email);

    const lock = await checkLoginLock(email);
    expect(lock.locked).toBe(false);
    expect(lock.failedCount).toBe(0);
  });
});

describe("Owner aktif terakhir (PRD F02)", () => {
  /**
   * Jalankan pengujian seolah-olah user uji adalah satu-satunya Owner aktif.
   * Semua Owner lain dinonaktifkan di dalam transaksi, lalu transaksi dibatalkan
   * (roll back) supaya data asli tidak berubah.
   */
  async function asOnlyOwner(ownerId: string, run: (tx: Prisma.TransactionClient) => Promise<void>) {
    let error: unknown;
    try {
      await db.$transaction(async (tx) => {
        await tx.user.updateMany({
          where: { role: "OWNER", isActive: true, id: { not: ownerId } },
          data: { isActive: false },
        });
        await run(tx);
        throw new Error("ROLLBACK");
      });
    } catch (caught) {
      error = caught;
    }
    expect((error as Error).message).toBe("ROLLBACK");
  }

  it("menolak menonaktifkan Owner aktif terakhir dengan 409", async () => {
    const owner = await createUser("OWNER");

    await asOnlyOwner(owner.id, async (tx) => {
      await expect(assertOwnerInvariant(owner.id, { isActive: false }, tx)).rejects.toMatchObject({
        status: 409,
        code: "LAST_OWNER",
      });
    });
  });

  it("menolak menurunkan role Owner aktif terakhir dengan 409", async () => {
    const owner = await createUser("OWNER");

    await asOnlyOwner(owner.id, async (tx) => {
      await expect(assertOwnerInvariant(owner.id, { role: "ADMIN" }, tx)).rejects.toBeInstanceOf(
        ApiError,
      );
    });
  });

  it("mengizinkan menonaktifkan Owner kalau masih ada Owner lain", async () => {
    await createUser("OWNER");
    const owner = await createUser("OWNER");

    await expect(assertOwnerInvariant(owner.id, { isActive: false })).resolves.toBeDefined();
  });

  it("mengizinkan mengubah role user biasa", async () => {
    const staff = await createUser("STAFF");

    await expect(assertOwnerInvariant(staff.id, { role: "ADMIN" })).resolves.toBeDefined();
  });
});

describe("cek Origin (CSRF)", () => {
  const url = "https://app.test/api/v1/auth/login";

  it("menerima Origin yang sama dengan host request", () => {
    expect(() => assertSameOrigin(new Request(url, { headers: { origin: "https://app.test" } }))).not.toThrow();
  });

  it("menolak Origin dari situs lain", () => {
    expect(() => assertSameOrigin(new Request(url, { headers: { origin: "https://evil.test" } }))).toThrowError(
      ApiError,
    );
  });

  it("menerima request tanpa Origin (klien non-browser)", () => {
    expect(() => assertSameOrigin(new Request(url))).not.toThrow();
  });
});

describe("sesi setelah password di-reset (PRD F02)", () => {
  it("menandai sesi lama sebagai kedaluwarsa", () => {
    expect(isSessionStale(1000, new Date(2000 * 1000))).toBe(true);
    expect(isSessionStale(3000, new Date(2000 * 1000))).toBe(false);
    expect(isSessionStale(2000, new Date(2000 * 1000))).toBe(false);
    expect(isSessionStale(1000, null)).toBe(false);
    expect(isSessionStale(null, new Date(2000 * 1000))).toBe(false);
  });

  it("membaca waktu issuance dari access token", () => {
    const payload = Buffer.from(JSON.stringify({ iat: 1700000000 })).toString("base64url");
    expect(readTokenIssuedAt(`header.${payload}.signature`)).toBe(1700000000);
    expect(readTokenIssuedAt("bukan-token")).toBeNull();
    expect(readTokenIssuedAt(undefined)).toBeNull();
  });
});
