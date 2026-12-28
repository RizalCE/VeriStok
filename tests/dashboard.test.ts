import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { getDashboard, anchorHariIniWib } from "@/lib/dashboard";
import { assertCanReadAuditLog, listAuditLogs } from "@/lib/audit-log";
import { createCategory, createProduct } from "@/lib/master";
import { todayWib } from "@/lib/stock";
import type { SessionUser } from "@/lib/auth";

const createdUsers: string[] = [];
const createdProducts: string[] = [];
const createdCategories: string[] = [];
const createdTransactions: string[] = [];

let owner: SessionUser;
let admin: SessionUser;
let staff: SessionUser;
let categoryId: string;
let unitId: string;

const HARI = 24 * 60 * 60 * 1000;

function tanggal(offsetHari: number): Date {
  // Base hari ini WIB (bukan UTC), supaya "sisa hari" sama dengan hitungan server.
  const date = new Date(todayWib().getTime() + offsetHari * HARI);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

async function makeUser(role: "OWNER" | "ADMIN" | "STAFF"): Promise<SessionUser> {
  const row = await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: `Uji Dashboard ${role}`,
      email: `uji-dashboard-${crypto.randomUUID()}@example.com`,
      role,
    },
  });
  createdUsers.push(row.id);

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
  };
}

async function makeProduct(minStock: number, expiryWarningDays = 30) {
  const product = await createProduct(owner, {
    sku: `SKU-DASH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    name: "Barang Uji Dashboard",
    categoryId,
    unitId,
    minStock,
    expiryWarningDays,
  });
  createdProducts.push(product.id);
  return product;
}

async function makeBatch(productId: string, options: { batchCode: string; quantity: number; expiryDate?: Date }) {
  const batch = await db.stockBatch.create({
    data: {
      productId,
      batchCode: options.batchCode,
      quantity: new Prisma.Decimal(options.quantity),
      expiryDate: options.expiryDate ?? null,
    },
  });
  return batch;
}

async function makePending(actor: SessionUser, productId: string, quantity: number, createdAt?: Date) {
  const transaction = await db.transaction.create({
    data: {
      type: "IN",
      createdById: actor.id,
      createdAt: createdAt ?? new Date(),
      idempotencyKey: `uji-${crypto.randomUUID()}`,
      requestHash: "hash",
      items: {
        create: [
          {
            productId,
            batchCode: "P1",
            quantity: new Prisma.Decimal(quantity),
            direction: "INCREASE",
          },
        ],
      },
    },
  });
  createdTransactions.push(transaction.id);
  return transaction;
}

async function makeApproved(
  actor: SessionUser,
  options: { type: "IN" | "OUT"; productId: string; quantity: number; direction: "INCREASE" | "DECREASE" },
  decidedAt?: Date,
) {
  const transaction = await db.transaction.create({
    data: {
      type: options.type,
      status: "APPROVED",
      createdById: actor.id,
      approvedById: owner.id,
      idempotencyKey: `uji-${crypto.randomUUID()}`,
      requestHash: "hash",
      decidedAt: decidedAt ?? new Date(),
      items: {
        create: [
          {
            productId: options.productId,
            batchCode: "A1",
            quantity: new Prisma.Decimal(options.quantity),
            direction: options.direction,
          },
        ],
      },
    },
  });
  createdTransactions.push(transaction.id);
  return transaction;
}

beforeAll(async () => {
  owner = await makeUser("OWNER");
  admin = await makeUser("ADMIN");
  staff = await makeUser("STAFF");

  const category = await createCategory(owner, `Kategori Dashboard ${crypto.randomUUID().slice(0, 6)}`);
  createdCategories.push(category.id);
  categoryId = category.id;

  unitId = (await db.unit.findUniqueOrThrow({ where: { code: "pcs" } })).id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { userId: { in: createdUsers } } });
  await db.transactionItem.deleteMany({ where: { transactionId: { in: createdTransactions } } });
  await db.transaction.deleteMany({ where: { id: { in: createdTransactions } } });
  await db.stockBatch.deleteMany({ where: { productId: { in: createdProducts } } });
  await db.product.deleteMany({ where: { id: { in: createdProducts } } });
  await db.category.deleteMany({ where: { id: { in: createdCategories } } });
  await db.user.deleteMany({ where: { id: { in: createdUsers } } });
});

describe("dashboard (PRD F09)", () => {
  it("menampilkan barang dengan stok di bawah minimum sebagai stok menipis", async () => {
    const product = await makeProduct(20);
    await makeBatch(product.id, { batchCode: "B1", quantity: 5 });

    const data = await getDashboard(owner);
    const item = data.stokMenipis.find((entry) => entry.productId === product.id);

    expect(item).toBeDefined();
    expect(item?.availableStock).toBe(5);
    expect(item?.minStock).toBe(20);
    expect(item?.level).toBe("MENIPIS");
  });

  it("menandai barang tanpa stok sebagai kritis", async () => {
    const product = await makeProduct(20);
    await makeBatch(product.id, { batchCode: "B1", quantity: 0 });

    const data = await getDashboard(owner);
    const item = data.stokMenipis.find((entry) => entry.productId === product.id);

    expect(item?.level).toBe("KRITIS");
    expect(data.kesehatan.kritis).toBeGreaterThanOrEqual(1);
  });

  it("menampilkan batch yang hampir kedaluwarsa beserta sisa hari", async () => {
    const product = await makeProduct(0, 30);
    await makeBatch(product.id, { batchCode: "B1", quantity: 4, expiryDate: tanggal(5) });
    await makeBatch(product.id, { batchCode: "B2", quantity: 4, expiryDate: tanggal(200) });

    const data = await getDashboard(owner);
    const items = data.hampirKedaluwarsa.filter((entry) => entry.productName === "Barang Uji Dashboard");

    expect(items.some((entry) => entry.batchCode === "B1" && entry.daysLeft === 5)).toBe(true);
    expect(items.some((entry) => entry.batchCode === "B2")).toBe(false);
  });

  it("staff hanya melihat pengajuan miliknya sendiri", async () => {
    const product = await makeProduct(0);
    const milikStaff = await makePending(staff, product.id, 1);
    const milikAdmin = await makePending(admin, product.id, 2);

    const data = await getDashboard(staff);
    const ids = data.menunggu.map((entry) => entry.id);

    expect(ids).toContain(milikStaff.id);
    expect(ids).not.toContain(milikAdmin.id);
  });

  it("owner dan admin melihat semua pengajuan yang menunggu", async () => {
    const product = await makeProduct(0);
    const milikStaff = await makePending(staff, product.id, 1);

    const data = await getDashboard(admin);

    expect(data.menunggu.map((entry) => entry.id)).toContain(milikStaff.id);
    expect(data.kpi.menunggu).toBeGreaterThanOrEqual(1);
  });

  it("menghitung pergerakan barang masuk dan keluar 30 hari", async () => {
    const product = await makeProduct(0);
    const sebelum = await getDashboard(owner);
    const hariIniSebelum = sebelum.pergerakan[sebelum.pergerakan.length - 1];

    await makeApproved(staff, { type: "IN", productId: product.id, quantity: 10, direction: "INCREASE" });
    await makeApproved(staff, { type: "OUT", productId: product.id, quantity: 4, direction: "DECREASE" });

    const data = await getDashboard(owner);
    const hariIni = data.pergerakan[data.pergerakan.length - 1];

    expect(hariIni.masuk - hariIniSebelum.masuk).toBe(10);
    expect(hariIni.keluar - hariIniSebelum.keluar).toBe(4);
    expect(data.pergerakan).toHaveLength(30);
  });

  it("membandingkan jumlah stok menipis dengan kemarin", async () => {
    const product = await makeProduct(20);
    const batch = await makeBatch(product.id, { batchCode: "B1", quantity: 5 });
    const sebelum = await getDashboard(owner);

    // Stok masuk hari ini: kemarin masih di bawah minimum, hari ini sudah aman.
    await makeApproved(staff, { type: "IN", productId: product.id, quantity: 20, direction: "INCREASE" });
    await db.stockBatch.update({
      where: { id: batch.id },
      data: { quantity: new Prisma.Decimal(25) },
    });

    const sesudah = await getDashboard(owner);

    expect(sesudah.deltaKpi.stokMenipis).toBe(sebelum.deltaKpi.stokMenipis - 1);
  });

  it("membandingkan batch hampir kedaluwarsa dengan kemarin", async () => {
    const product = await makeProduct(0, 30);
    const sebelum = await getDashboard(owner);

    // Batch tepat 30 hari lagi: kemarin di luar jendela peringatan, hari ini masuk.
    await makeBatch(product.id, { batchCode: "B1", quantity: 1, expiryDate: tanggal(30) });

    const sesudah = await getDashboard(owner);

    expect(sesudah.deltaKpi.hampirKedaluwarsa).toBe(sebelum.deltaKpi.hampirKedaluwarsa + 1);
  });

  it("membedakan pengajuan sebelum dan sesudah tengah malam WIB", async () => {
    // 25 Desember 2026 16:00 WIB.
    const now = new Date("2026-12-25T09:00:00.000Z");
    const anchor = anchorHariIniWib(now);
    const pengaju = await makeUser("STAFF");
    const product = await makeProduct(0);

    // 23:59 WIB kemarin: masih antrean kemarin. 00:01 WIB hari ini: pengajuan baru.
    await makePending(pengaju, product.id, 1, new Date(anchor.getTime() - 60_000));
    await makePending(pengaju, product.id, 1, new Date(anchor.getTime() + 60_000));

    const data = await getDashboard(pengaju, now);

    expect(data.kpi.menunggu).toBe(2);
    expect(data.deltaKpi.menunggu).toBe(1);
  });

  it("menghitung mutasi stok sesuai hari WIB", async () => {
    // 25 Desember 2026 16:00 WIB.
    const now = new Date("2026-12-25T09:00:00.000Z");
    const anchor = anchorHariIniWib(now);
    const product = await makeProduct(20);
    const batch = await makeBatch(product.id, { batchCode: "B1", quantity: 5 });
    const sebelum = await getDashboard(owner, now);

    // Mutasi pukul 03:00 WIB: masih "hari ini" menurut WIB, jadi kemarin stoknya 5.
    await makeApproved(
      staff,
      { type: "IN", productId: product.id, quantity: 20, direction: "INCREASE" },
      new Date(anchor.getTime() + 3 * 60 * 60 * 1000),
    );
    await db.stockBatch.update({
      where: { id: batch.id },
      data: { quantity: new Prisma.Decimal(25) },
    });

    const sesudah = await getDashboard(owner, now);

    expect(sesudah.deltaKpi.stokMenipis).toBe(sebelum.deltaKpi.stokMenipis - 1);
  });
});

describe("audit log (PRD F10)", () => {
  it("hanya owner yang boleh membaca audit log", () => {
    expect(() => assertCanReadAuditLog(owner)).not.toThrow();
    expect(() => assertCanReadAuditLog(admin)).toThrowError(
      expect.objectContaining({ status: 403, code: "FORBIDDEN" }),
    );
    expect(() => assertCanReadAuditLog(staff)).toThrowError(
      expect.objectContaining({ status: 403, code: "FORBIDDEN" }),
    );
  });

  it("menyimpan nilai sebelum dan sesudah serta bisa disaring", async () => {
    await db.auditLog.create({
      data: {
        userId: owner.id,
        action: "product.update",
        entity: "product",
        entityId: null,
        before: { name: "Sebelum" },
        after: { name: "Sesudah" },
      },
    });

    const semua = await listAuditLogs({ page: 1, pageSize: 50 });
    const baris = semua.data.find((entry) => entry.action === "product.update");

    expect(baris?.before).toEqual({ name: "Sebelum" });
    expect(baris?.after).toEqual({ name: "Sesudah" });
    expect(baris?.user.email).toBe(owner.email);

    const disaring = await listAuditLogs({ page: 1, pageSize: 50, entity: "product" });
    expect(disaring.data.every((entry) => entry.entity === "product")).toBe(true);
  });
});
