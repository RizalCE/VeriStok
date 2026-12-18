import { db } from "@/lib/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let productId: string;
let transactionId: string;
let userId: string;

beforeAll(async () => {
  const category = await db.category.create({ data: { name: "Kategori Test" } });
  const unit = await db.unit.findUniqueOrThrow({ where: { code: "pcs" } });
  const user = await db.user.create({
    data: { id: crypto.randomUUID(), name: "Test", email: `test-${Date.now()}@example.com`, role: "OWNER" },
  });
  const product = await db.product.create({
    data: {
      sku: `TEST-${Date.now()}`,
      name: "Barang Test",
      categoryId: category.id,
      unitId: unit.id,
    },
  });
  productId = product.id;
  userId = user.id;

  const transaction = await db.transaction.create({
    data: {
      type: "IN",
      createdById: user.id,
      idempotencyKey: `test-${Date.now()}`,
      requestHash: "hash",
    },
  });
  transactionId = transaction.id;
});

afterAll(async () => {
  await db.transactionItem.deleteMany({ where: { transactionId } });
  await db.transaction.deleteMany({ where: { id: transactionId } });
  await db.stockBatch.deleteMany({ where: { productId } });
  await db.product.deleteMany({ where: { id: productId } });
  // Hanya user milik test ini, bukan semua user dengan email "@example.com"
  // (user test lain dibuat oleh file test lain dan masih dirujuk transaksinya).
  await db.user.deleteMany({ where: { id: userId } });
  await db.category.deleteMany({ where: { name: "Kategori Test" } });
});

describe("batasan database (dicek terhadap PostgreSQL asli)", () => {
  it("menolak batch dengan quantity negatif", async () => {
    await expect(
      db.stockBatch.create({
        data: { productId, batchCode: "NEGATIF", quantity: "-5", reservedQuantity: "0" },
      }),
    ).rejects.toThrow();
  });

  it("menolak reservedQuantity yang melebihi quantity", async () => {
    await expect(
      db.stockBatch.create({
        data: { productId, batchCode: "OVERBOOK", quantity: "10", reservedQuantity: "20" },
      }),
    ).rejects.toThrow();
  });

  it("menolak reservedQuantity negatif", async () => {
    await expect(
      db.stockBatch.create({
        data: { productId, batchCode: "NEGATIF-BOOKING", quantity: "10", reservedQuantity: "-1" },
      }),
    ).rejects.toThrow();
  });

  it("menolak item transaksi dengan quantity nol", async () => {
    await expect(
      db.transactionItem.create({
        data: {
          transactionId,
          productId,
          batchCode: "NOL",
          quantity: "0",
          direction: "INCREASE",
        },
      }),
    ).rejects.toThrow();
  });

  it("menolak batch dengan kode dan tanggal kedaluwarsa yang sama", async () => {
    await db.stockBatch.create({
      data: { productId, batchCode: "DUPLIKAT", quantity: "10", reservedQuantity: "0" },
    });

    await expect(
      db.stockBatch.create({
        data: { productId, batchCode: "DUPLIKAT", quantity: "10", reservedQuantity: "0" },
      }),
    ).rejects.toThrow();
  });

  it("menolak batch dengan tanggal kedaluwarsa yang sama", async () => {
    const expiryDate = new Date("2030-01-01");
    await db.stockBatch.create({
      data: { productId, batchCode: "DUPLIKAT-2", expiryDate, quantity: "5", reservedQuantity: "0" },
    });

    await expect(
      db.stockBatch.create({
        data: { productId, batchCode: "DUPLIKAT-2", expiryDate, quantity: "5", reservedQuantity: "0" },
      }),
    ).rejects.toThrow();
  });
});

describe("seed unit", () => {
  it("memuat 9 satuan dari daftar tetap PRD", async () => {
    const units = await db.unit.findMany();
    expect(units).toHaveLength(9);
    expect(units.map((u) => u.code).sort()).toEqual([
      "botol",
      "bungkus",
      "dus",
      "g",
      "karung",
      "kg",
      "liter",
      "ml",
      "pcs",
    ]);  });

  it("hanya satuan timbangan dan volume yang boleh desimal", async () => {
    const decimals = await db.unit.findMany({ where: { allowDecimal: true } });
    expect(decimals.map((u) => u.code).sort()).toEqual(["g", "kg", "liter", "ml"]);
  });
});
