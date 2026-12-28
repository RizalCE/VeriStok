import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { demoEmail, demoEmails, demoModeAktif, ensureDemoAccounts, hapusAkunPengunjung, isDemoEmail } from "@/lib/demo";
import { seedUnits, hapusBarangSeed } from "@/lib/seed-demo";
import { assertBolehDiubah } from "@/lib/users";
import { GET as resetDemo } from "@/app/api/v1/cron/reset-demo/route";

const dibuat: string[] = [];

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: dibuat } } });
});

function withEnv<T>(variabel: string, nilai: string | undefined, aksi: () => T): T {
  const sebelumnya = process.env[variabel];
  if (nilai === undefined) delete process.env[variabel];
  else process.env[variabel] = nilai;
  try {
    return aksi();
  } finally {
    if (sebelumnya === undefined) delete process.env[variabel];
    else process.env[variabel] = sebelumnya;
  }
}

/** Sama seperti withEnv, tapi menunggu aksi async selesai sebelum env dipulihkan. */
async function withEnvAsync<T>(variabel: string, nilai: string | undefined, aksi: () => Promise<T>): Promise<T> {
  const sebelumnya = process.env[variabel];
  if (nilai === undefined) delete process.env[variabel];
  else process.env[variabel] = nilai;
  try {
    return await aksi();
  } finally {
    if (sebelumnya === undefined) delete process.env[variabel];
    else process.env[variabel] = sebelumnya;
  }
}

describe("akun demo (PRD tahap 7)", () => {
  it("menyediakan tiga email akun demo", () => {
    expect(demoEmails()).toHaveLength(3);
    expect(demoEmails()).toContain(demoEmail("OWNER"));
    expect(isDemoEmail(demoEmail("OWNER"))).toBe(true);
    expect(isDemoEmail("pengunjung@example.com")).toBe(false);
  });

  it("DEMO_MODE menentukan mode demo", () => {
    expect(withEnv("DEMO_MODE", "true", demoModeAktif)).toBe(true);
    expect(withEnv("DEMO_MODE", "false", demoModeAktif)).toBe(false);
    expect(withEnv("DEMO_MODE", undefined, demoModeAktif)).toBe(false);
  });

  it("mengunci akun demo saat mode demo aktif", () => {
    withEnv("DEMO_MODE", "true", () => {
      expect(() => assertBolehDiubah(demoEmail("OWNER"))).toThrow(ApiError);
      try {
        assertBolehDiubah(demoEmail("STAFF"));
      } catch (error) {
        expect((error as ApiError).status).toBe(403);
      }
      // Akun biasa tetap boleh diubah.
      expect(() => assertBolehDiubah("pengunjung@example.com")).not.toThrow();
    });
  });

  it("tidak mengunci akun demo saat mode demo mati", () => {
    withEnv("DEMO_MODE", undefined, () => {
      expect(() => assertBolehDiubah(demoEmail("OWNER"))).not.toThrow();
    });
  });

  it("hapus akun pengunjung dan menyisakan akun demo", async () => {
    const email = `pengunjung-${crypto.randomUUID()}@example.com`;
    const user = await db.user.create({
      data: { id: crypto.randomUUID(), name: "Pengunjung", email, role: "STAFF" },
    });
    dibuat.push(user.id);

    await db.auditLog.create({
      data: { userId: user.id, action: "uji", entity: "user", entityId: user.id },
    });

    const hasil = await hapusAkunPengunjung(db);

    expect(hasil.email).toContain(email);
    expect(await db.user.findUnique({ where: { id: user.id } })).toBeNull();
    for (const emailDemo of demoEmails()) {
      const sisa = await db.user.findUnique({ where: { email: emailDemo } });
      if (sisa) expect(sisa.email).toBe(emailDemo);
    }
  });
});

describe("seed akun demo", () => {
  it("dilewati tanpa DEMO_PASSWORD", async () => {
    const hasil = await withEnvAsync("DEMO_PASSWORD", undefined, () => ensureDemoAccounts(db));
    expect(hasil.status).toBe("dilewati");
    expect(hasil.akun).toEqual([]);
  });

  it("satuan dasar idempoten", async () => {
    await seedUnits(db);
    const jumlah = await db.unit.count();
    await seedUnits(db);
    expect(await db.unit.count()).toBe(jumlah);
    expect(jumlah).toBeGreaterThanOrEqual(9);
  });

  it("hapus transaksi yang menyentuh barang seed walau key-nya bukan demo", async () => {
    // Regresi: transaksi yang dibuat lewat aplikasi memakai idempotency key
    // acak. Kalau tidak ikut dihapus, barang seed tidak bisa dihapus karena
    // foreign key dan reset data demo gagal dengan error 500.
    const prefix = "UJISEED-";
    const email = `uji-seed-${crypto.randomUUID()}@example.com`;
    const user = await db.user.create({
      data: { id: crypto.randomUUID(), name: "Penguji Seed", email, role: "STAFF" },
    });
    dibuat.push(user.id);

    const kategori = await db.category.create({
      data: { id: crypto.randomUUID(), name: `Kategori ${crypto.randomUUID()}` },
    });
    const unit = await db.unit.findFirst();
    if (!unit) throw new Error("Satuan belum ada; jalankan seed dulu.");

    const produk = await db.product.create({
      data: {
        id: crypto.randomUUID(),
        sku: `${prefix}${crypto.randomUUID().slice(0, 8)}`,
        name: "Barang Uji Seed",
        categoryId: kategori.id,
        unitId: unit.id,
      },
    });
    const batch = await db.stockBatch.create({
      data: { productId: produk.id, batchCode: "BATCH-UJI", quantity: 10 },
    });
    const transaksi = await db.transaction.create({
      data: {
        type: "OUT",
        status: "PENDING",
        createdById: user.id,
        idempotencyKey: crypto.randomUUID(),
        requestHash: crypto.randomUUID(),
        items: {
          create: {
            productId: produk.id,
            batchId: batch.id,
            batchCode: batch.batchCode,
            quantity: 1,
            direction: "DECREASE",
          },
        },
      },
    });

    await hapusBarangSeed(db, prefix);

    expect(await db.product.findUnique({ where: { id: produk.id } })).toBeNull();
    expect(await db.transaction.findUnique({ where: { id: transaksi.id } })).toBeNull();
  });
});

describe("endpoint reset data demo", () => {
  it("menolak request tanpa token cron", async () => {
    const response = await resetDemo(new Request("http://localhost/api/v1/cron/reset-demo"));
    expect(response.status).toBe(401);
  });

  it("menolak request dengan token salah", async () => {
    const response = await withEnvAsync("CRON_SECRET", "token-uji", () =>
      resetDemo(
        new Request("http://localhost/api/v1/cron/reset-demo", {
          headers: { authorization: "Bearer token-salah" },
        }),
      ),
    );
    expect(response.status).toBe(401);
  });

  it("menolak jalan saat DEMO_MODE bukan true", async () => {
    const response = await withEnvAsync("DEMO_MODE", "false", () =>
      withEnvAsync("CRON_SECRET", "token-uji", () =>
        resetDemo(
          new Request("http://localhost/api/v1/cron/reset-demo", {
            headers: { authorization: "Bearer token-uji" },
          }),
        ),
      ),
    );
    expect(response.status).toBe(403);
  });
});
