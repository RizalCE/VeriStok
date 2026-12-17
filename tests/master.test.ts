import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import {
  archiveProduct,
  assertCanManageMaster,
  createCategory,
  createProduct,
  createSupplier,
  listBatches,
  listProducts,
  updateCategory,
  updateProduct,
} from "@/lib/master";
import type { SessionUser } from "@/lib/auth";

const createdUsers: string[] = [];
const createdProducts: string[] = [];
const createdCategories: string[] = [];
const createdSuppliers: string[] = [];

let owner: SessionUser;
let admin: SessionUser;
let staff: SessionUser;
let categoryId: string;
let unitId: string;

async function makeUser(role: "OWNER" | "ADMIN" | "STAFF"): Promise<SessionUser> {
  const row = await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: `Uji ${role}`,
      email: `uji-master-${crypto.randomUUID()}@example.com`,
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

async function makeProduct(overrides: { minStock?: number } = {}) {
  const product = await createProduct(owner, {
    sku: `SKU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    name: "Barang Uji",
    categoryId,
    unitId,
    minStock: overrides.minStock ?? 0,
    expiryWarningDays: 30,
  });
  createdProducts.push(product.id);
  return product;
}

beforeAll(async () => {
  owner = await makeUser("OWNER");
  admin = await makeUser("ADMIN");
  staff = await makeUser("STAFF");

  const category = await createCategory(owner, `Kategori Uji ${crypto.randomUUID().slice(0, 6)}`);
  createdCategories.push(category.id);
  categoryId = category.id;

  const unit = await db.unit.findUniqueOrThrow({ where: { code: "pcs" } });
  unitId = unit.id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { userId: { in: createdUsers } } });
  await db.transactionItem.deleteMany({ where: { productId: { in: createdProducts } } });
  await db.transaction.deleteMany({ where: { createdById: { in: createdUsers } } });
  await db.stockBatch.deleteMany({ where: { productId: { in: createdProducts } } });
  await db.product.deleteMany({ where: { id: { in: createdProducts } } });
  await db.category.deleteMany({ where: { id: { in: createdCategories } } });
  await db.supplier.deleteMany({ where: { name: { startsWith: "Supplier Uji" } } });
  await db.user.deleteMany({ where: { id: { in: createdUsers } } });
  await db.$disconnect();
});

describe("hak akses master data (PRD F03, F04)", () => {
  it("Staff tidak boleh mengelola master data", () => {
    expect(() => assertCanManageMaster(staff)).toThrowError(ApiError);
    try {
      assertCanManageMaster(staff);
    } catch (error) {
      expect((error as ApiError).status).toBe(403);
    }
  });

  it("Owner dan Admin boleh mengelola master data", () => {
    expect(() => assertCanManageMaster(owner)).not.toThrow();
    expect(() => assertCanManageMaster(admin)).not.toThrow();
  });
});

describe("barang (PRD F03)", () => {
  it("menolak SKU duplikat dengan 409", async () => {
    const product = await makeProduct();

    await expect(
      createProduct(owner, {
        sku: product.sku,
        name: "Barang kembar",
        categoryId,
        unitId,
        minStock: 0,
        expiryWarningDays: 30,
      }),
    ).rejects.toMatchObject({ status: 409, code: "SKU_TAKEN" });
  });

  it("menolak barang yang belum ada saat diubah", async () => {
    await expect(
      updateProduct(owner, crypto.randomUUID(), { name: "Tidak ada" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("menolak perubahan SKU ke SKU yang sudah dipakai", async () => {
    const first = await makeProduct();
    const second = await makeProduct();

    await expect(updateProduct(owner, second.id, { sku: first.sku })).rejects.toMatchObject({
      status: 409,
      code: "SKU_TAKEN",
    });
  });

  it("menolak arsip barang yang masih punya stok", async () => {
    const product = await makeProduct();
    await db.stockBatch.create({
      data: { productId: product.id, batchCode: "B1", quantity: "5", reservedQuantity: "0" },
    });

    await expect(archiveProduct(admin, product.id)).rejects.toMatchObject({
      status: 409,
      code: "STOCK_NOT_EMPTY",
    });
  });

  it("menolak arsip barang yang ada pengajuan PENDING", async () => {
    const product = await makeProduct();
    const transaction = await db.transaction.create({
      data: {
        type: "OUT",
        createdById: staff.id,
        idempotencyKey: `uji-${crypto.randomUUID()}`,
        requestHash: "hash",
      },
    });
    await db.transactionItem.create({
      data: {
        transactionId: transaction.id,
        productId: product.id,
        batchCode: "B1",
        quantity: "1",
        direction: "DECREASE",
      },
    });

    await expect(archiveProduct(owner, product.id)).rejects.toMatchObject({
      status: 409,
      code: "PENDING_TRANSACTION",
    });

    await db.transactionItem.deleteMany({ where: { transactionId: transaction.id } });
    await db.transaction.delete({ where: { id: transaction.id } });
  });

  it("mengarsipkan barang yang stoknya 0 dan tidak ada pengajuan", async () => {
    const product = await makeProduct();

    const archived = await archiveProduct(owner, product.id);
    expect(archived.isArchived).toBe(true);
  });

  it("menandai batch kedaluwarsa dan menghitung stok tersedia", async () => {
    const product = await makeProduct();
    await db.stockBatch.create({
      data: {
        productId: product.id,
        batchCode: "LAMA",
        expiryDate: new Date("2020-01-01"),
        quantity: "3",
        reservedQuantity: "1",
      },
    });
    await db.stockBatch.create({
      data: { productId: product.id, batchCode: "BARU", quantity: "4", reservedQuantity: "0" },
    });

    const batches = await listBatches(product.id);
    const lama = batches.find((batch) => batch.batchCode === "LAMA");
    const baru = batches.find((batch) => batch.batchCode === "BARU");

    expect(lama?.isExpired).toBe(true);
    expect(lama?.availableQuantity).toBe(2);
    expect(baru?.isExpired).toBe(false);

    const list = await listProducts({ page: 1, pageSize: 20 });
    const found = list.data.find((item) => item.id === product.id);
    // Batch kedaluwarsa tidak dihitung sebagai stok tersedia.
    expect(found?.availableStock).toBe(4);
  });

  it("mengembalikan pagination dengan meta yang benar", async () => {
    const result = await listProducts({ page: 1, pageSize: 2 });
    expect(result.data.length).toBeLessThanOrEqual(2);
    expect(result.meta.page).toBe(1);
    expect(result.meta.pageSize).toBe(2);
    expect(result.meta.total).toBeGreaterThanOrEqual(result.data.length);
  });

  it("mencari barang berdasarkan nama atau SKU", async () => {
    const product = await makeProduct();

    const bySku = await listProducts({ page: 1, pageSize: 20, search: product.sku });
    expect(bySku.data.some((item) => item.id === product.id)).toBe(true);

    const byName = await listProducts({ page: 1, pageSize: 20, search: "Barang Uji" });
    expect(byName.data.some((item) => item.id === product.id)).toBe(true);
  });
});

describe("kategori dan supplier (PRD F03, F04)", () => {
  it("menolak kategori dengan nama yang sama", async () => {
    const category = await createCategory(owner, `Kategori Kembar ${crypto.randomUUID().slice(0, 6)}`);
    createdCategories.push(category.id);

    await expect(createCategory(owner, category.name)).rejects.toMatchObject({ status: 409 });
  });

  it("mengarsipkan kategori lewat PATCH isArchived", async () => {
    const category = await createCategory(owner, `Kategori Arsip ${crypto.randomUUID().slice(0, 6)}`);
    createdCategories.push(category.id);

    const updated = await updateCategory(owner, category.id, { isArchived: true });
    expect(updated.isArchived).toBe(true);
  });

  it("menolak supplier dengan nama yang sama", async () => {
    const supplier = await createSupplier(owner, { name: "Supplier Uji Kembar" });
    createdSuppliers.push(supplier.id);

    await expect(createSupplier(owner, { name: supplier.name })).rejects.toMatchObject({ status: 409 });
  });
});
