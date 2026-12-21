import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { db } from "@/lib/db";
import {
  approveTransaction,
  cancelTransaction,
  createOpening,
  createTransaction,
  expirePendingTransactions,
  getTransaction,
  listTransactions,
  rejectTransaction,
  suggestBatches,
} from "@/lib/transactions";
import { createCategory, createProduct, createSupplier } from "@/lib/master";
import type { SessionUser } from "@/lib/auth";

const createdUsers: string[] = [];
const createdProducts: string[] = [];
const createdCategories: string[] = [];
const createdSuppliers: string[] = [];
const createdTransactions: string[] = [];

let owner: SessionUser;
let admin: SessionUser;
let staff: SessionUser;
let categoryId: string;
let pcsUnitId: string;
let kgUnitId: string;
let supplierId: string;

async function makeUser(role: "OWNER" | "ADMIN" | "STAFF"): Promise<SessionUser> {
  const row = await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: `Uji ${role}`,
      email: `uji-transaksi-${crypto.randomUUID()}@example.com`,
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

async function makeProduct(unitId = pcsUnitId) {
  const product = await createProduct(owner, {
    sku: `SKU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    name: "Barang Uji Transaksi",
    categoryId,
    unitId,
    minStock: 0,
    expiryWarningDays: 30,
  });
  createdProducts.push(product.id);
  return product;
}

type ItemInput = {
  productId: string;
  quantity: number;
  batchCode: string;
  expiryDate?: string | null;
  purchasePrice?: number;
};

async function makeIn(
  actor: SessionUser,
  options: { product?: { id: string }; items?: ItemInput[] } = {},
) {
  const product = options.product ?? (await makeProduct());
  const input = {
    type: "IN" as const,
    supplierId,
    items: options.items ?? [
      {
        productId: product.id,
        quantity: 5,
        batchCode: "B1",
        expiryDate: null,
        purchasePrice: 10000,
      },
    ],
  };

  const result = await createTransaction(actor, input, `uji-${crypto.randomUUID()}`);
  createdTransactions.push(result.transaction.id);
  return { product, result };
}

beforeAll(async () => {
  owner = await makeUser("OWNER");
  admin = await makeUser("ADMIN");
  staff = await makeUser("STAFF");

  const category = await createCategory(owner, `Kategori Transaksi ${crypto.randomUUID().slice(0, 6)}`);
  createdCategories.push(category.id);
  categoryId = category.id;

  const supplier = await createSupplier(owner, { name: `Supplier Transaksi ${crypto.randomUUID().slice(0, 6)}` });
  createdSuppliers.push(supplier.id);
  supplierId = supplier.id;

  pcsUnitId = (await db.unit.findUniqueOrThrow({ where: { code: "pcs" } })).id;
  kgUnitId = (await db.unit.findUniqueOrThrow({ where: { code: "kg" } })).id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { userId: { in: createdUsers } } });
  await db.transactionItem.deleteMany({ where: { transactionId: { in: createdTransactions } } });
  await db.transaction.deleteMany({ where: { id: { in: createdTransactions } } });
  await db.stockBatch.deleteMany({ where: { productId: { in: createdProducts } } });
  await db.product.deleteMany({ where: { id: { in: createdProducts } } });
  await db.category.deleteMany({ where: { id: { in: createdCategories } } });
  await db.supplier.deleteMany({ where: { id: { in: createdSuppliers } } });
  await db.user.deleteMany({ where: { id: { in: createdUsers } } });
});

describe("barang masuk (PRD F05)", () => {
  it("stok tidak berubah selama pengajuan masih PENDING", async () => {
    const { product, result } = await makeIn(staff);

    expect(result.transaction.status).toBe("PENDING");

    const batches = await db.stockBatch.findMany({ where: { productId: product.id } });
    expect(batches).toHaveLength(0);
  });

  it("membuat batch baru saat disetujui", async () => {
    const { product, result } = await makeIn(staff);

    await approveTransaction(admin, result.transaction.id);

    const batches = await db.stockBatch.findMany({ where: { productId: product.id } });
    expect(batches).toHaveLength(1);
    expect(batches[0].batchCode).toBe("B1");
    expect(batches[0].quantity.toNumber()).toBe(5);
    expect(batches[0].reservedQuantity.toNumber()).toBe(0);
  });

  it("menambah batch yang sudah ada saat disetujui", async () => {
    const { product, result } = await makeIn(staff);

    await approveTransaction(admin, result.transaction.id);

    const kedua = await makeIn(staff, {
      product,
      items: [{ productId: product.id, quantity: 3, batchCode: "B1", expiryDate: null, purchasePrice: 10000 }],
    });
    await approveTransaction(admin, kedua.result.transaction.id);

    const batches = await db.stockBatch.findMany({ where: { productId: product.id } });
    expect(batches).toHaveLength(1);
    expect(batches[0].quantity.toNumber()).toBe(8);
  });

  it("menolak persetujuan kedua dengan 409", async () => {
    const { result } = await makeIn(staff);

    await approveTransaction(admin, result.transaction.id);

    await expect(approveTransaction(admin, result.transaction.id)).rejects.toMatchObject({
      status: 409,
      code: "NOT_PENDING",
    });
  });

  it("menolak jumlah desimal untuk barang bersatuan pcs", async () => {
    const product = await makeProduct(pcsUnitId);

    await expect(
      createTransaction(
        staff,
        {
          type: "IN",
          supplierId,
          items: [{ productId: product.id, quantity: 2.5, batchCode: "B1" }],
        },
        `uji-${crypto.randomUUID()}`,
      ),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_QUANTITY" });
  });

  it("menerima jumlah desimal untuk barang bersatuan kg", async () => {
    const product = await makeProduct(kgUnitId);

    const result = await createTransaction(
      staff,
      {
        type: "IN",
        supplierId,
        items: [{ productId: product.id, quantity: 2.5, batchCode: "B1" }],
      },
      `uji-${crypto.randomUUID()}`,
    );
    createdTransactions.push(result.transaction.id);

    expect(result.transaction.items[0].quantity).toBe(2.5);
  });

  it("menolak barang yang tidak ada", async () => {
    await expect(
      createTransaction(
        staff,
        { type: "IN", supplierId, items: [{ productId: crypto.randomUUID(), quantity: 1, batchCode: "B1" }] },
        `uji-${crypto.randomUUID()}`,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("menolak jumlah nol dan negatif", async () => {
    const product = await makeProduct();

    for (const quantity of [0, -1]) {
      await expect(
        createTransaction(
          staff,
          { type: "IN", supplierId, items: [{ productId: product.id, quantity, batchCode: "B1" }] },
          `uji-${crypto.randomUUID()}`,
        ),
      ).rejects.toBeInstanceOf(ZodError);
    }
  });

  it("menolak field status yang dikirim klien", async () => {
    const product = await makeProduct();

    await expect(
      createTransaction(
        staff,
        {
          type: "IN",
          supplierId,
          status: "APPROVED",
          items: [{ productId: product.id, quantity: 1, batchCode: "B1" }],
        } as never,
        `uji-${crypto.randomUUID()}`,
      ),
    ).rejects.toBeInstanceOf(ZodError);
  });
});

describe("idempotency (PRD bagian 7)", () => {
  it("kunci sama dengan isi sama mengembalikan transaksi yang sama", async () => {
    const product = await makeProduct();
    const key = `uji-${crypto.randomUUID()}`;
    const body = {
      type: "IN" as const,
      supplierId,
      items: [{ productId: product.id, quantity: 2, batchCode: "B1", expiryDate: null, purchasePrice: 1000 }],
    };

    const first = await createTransaction(staff, body, key);
    createdTransactions.push(first.transaction.id);
    const second = await createTransaction(staff, body, key);

    expect(second.transaction.id).toBe(first.transaction.id);
    expect(second.existed).toBe(true);
  });

  it("kunci sama dengan isi berbeda ditolak 409", async () => {
    const product = await makeProduct();
    const key = `uji-${crypto.randomUUID()}`;

    const first = await createTransaction(
      staff,
      { type: "IN", supplierId, items: [{ productId: product.id, quantity: 2, batchCode: "B1" }] },
      key,
    );
    createdTransactions.push(first.transaction.id);

    await expect(
      createTransaction(
        staff,
        { type: "IN", supplierId, items: [{ productId: product.id, quantity: 9, batchCode: "B1" }] },
        key,
      ),
    ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_KEY_REUSED" });
  });

  it("kunci kosong ditolak 400", async () => {
    const product = await makeProduct();

    await expect(
      createTransaction(
        staff,
        { type: "IN", supplierId, items: [{ productId: product.id, quantity: 1, batchCode: "B1" }] },
        null,
      ),
    ).rejects.toMatchObject({ status: 400, code: "IDEMPOTENCY_KEY_REQUIRED" });
  });
});

describe("hak_access keputusan (PRD bagian 3)", () => {
  it("Staff tidak boleh menyetujui", async () => {
    const { result } = await makeIn(staff);

    await expect(approveTransaction(staff, result.transaction.id)).rejects.toMatchObject({ status: 403 });
  });

  it("Admin boleh menyetujui pengajuan Staff", async () => {
    const { result } = await makeIn(staff);

    const approved = await approveTransaction(admin, result.transaction.id);
    expect(approved.status).toBe("APPROVED");
    expect(approved.approvedBy?.id).toBe(admin.id);
  });

  it("Admin tidak boleh menyetujui pengajuan Admin sendiri", async () => {
    const { result } = await makeIn(admin);

    await expect(approveTransaction(admin, result.transaction.id)).rejects.toMatchObject({ status: 403 });
  });

  it("Owner boleh menyetujui pengajuan Admin", async () => {
    const { result } = await makeIn(admin);

    const approved = await approveTransaction(owner, result.transaction.id);
    expect(approved.status).toBe("APPROVED");
  });

  it("Owner boleh menyetujui pengajuannya sendiri", async () => {
    const { result } = await makeIn(owner);

    const approved = await approveTransaction(owner, result.transaction.id);
    expect(approved.status).toBe("APPROVED");
  });
});

describe("penolakan dan pembatalan (PRD bagian 5)", () => {
  it("menolak pengajuan dan mencatat alasannya", async () => {
    const { result } = await makeIn(staff);

    const rejected = await rejectTransaction(admin, result.transaction.id, { reason: "Barang salah jumlah" });
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBe("Barang salah jumlah");
  });

  it("mencatat satu baris audit untuk approve dan reject", async () => {
    const { result } = await makeIn(staff);

    await approveTransaction(admin, result.transaction.id);
    await expect(
      db.auditLog.findFirst({ where: { action: "transaction.approve", entityId: result.transaction.id } }),
    ).resolves.not.toBeNull();

    const kedua = await makeIn(staff);
    await rejectTransaction(admin, kedua.result.transaction.id, { reason: "Tidak jadi" });
    await expect(
      db.auditLog.findFirst({ where: { action: "transaction.reject", entityId: kedua.result.transaction.id } }),
    ).resolves.not.toBeNull();
  });

  it("pembuat boleh membatalkan pengajuannya sendiri", async () => {
    const { result } = await makeIn(staff);

    const cancelled = await cancelTransaction(staff, result.transaction.id, {});
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("pembatalan paksa oleh Owner wajib ada alasan", async () => {
    const { result } = await makeIn(staff);

    await expect(cancelTransaction(owner, result.transaction.id, {})).rejects.toMatchObject({ status: 400 });

    const cancelled = await cancelTransaction(owner, result.transaction.id, { reason: "Stok salah kirim" });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.cancelReason).toBe("Stok salah kirim");
  });

  it("user lain tidak boleh membatalkan pengajuan", async () => {
    const { result } = await makeIn(staff);

    await expect(cancelTransaction(admin, result.transaction.id, { reason: "batal" })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("stok awal (PRD F06)", () => {
  it("Admin dan Staff tidak boleh membuat stok awal", async () => {
    const product = await makeProduct();
    const body = {
      items: [{ productId: product.id, quantity: 4, batchCode: "O1", expiryDate: null, purchasePrice: 9000 }],
    };

    await expect(createOpening(admin, body)).rejects.toMatchObject({ status: 403 });
    await expect(createOpening(staff, body)).rejects.toMatchObject({ status: 403 });
  });

  it("Owner membuat stok awal langsung APPROVED dan stoknya bertambah", async () => {
    const product = await makeProduct();

    const opening = await createOpening(owner, {
      items: [{ productId: product.id, quantity: 4, batchCode: "O1", expiryDate: null, purchasePrice: 9000 }],
    });
    createdTransactions.push(opening.id);

    expect(opening.status).toBe("APPROVED");
    expect(opening.approvedBy?.id).toBe(owner.id);

    const batches = await db.stockBatch.findMany({ where: { productId: product.id } });
    expect(batches).toHaveLength(1);
    expect(batches[0].quantity.toNumber()).toBe(4);
  });

  it("menolak stok awal untuk barang yang sudah punya transaksi APPROVED", async () => {
    const { product, result } = await makeIn(staff);
    await approveTransaction(admin, result.transaction.id);

    await expect(
      createOpening(owner, {
        items: [{ productId: product.id, quantity: 4, batchCode: "O1", expiryDate: null }],
      }),
    ).rejects.toMatchObject({ status: 409, code: "PRODUCT_HAS_TRANSACTION" });
  });

  it("menolak stok awal kedua untuk barang yang sama", async () => {
    const product = await makeProduct();

    const opening = await createOpening(owner, {
      items: [{ productId: product.id, quantity: 4, batchCode: "O1", expiryDate: null }],
    });
    createdTransactions.push(opening.id);

    await expect(
      createOpening(owner, {
        items: [{ productId: product.id, quantity: 4, batchCode: "O2", expiryDate: null }],
      }),
    ).rejects.toMatchObject({ status: 409, code: "PRODUCT_HAS_TRANSACTION" });
  });
});

describe("daftar dan detail transaksi", () => {
  it("Staff hanya melihat pengajuannya sendiri", async () => {
    const { result } = await makeIn(staff);
    const milikAdmin = await makeIn(admin);

    const list = await listTransactions(staff, { page: 1, pageSize: 100 });
    const ids = list.data.map((item) => item.id);

    expect(ids).toContain(result.transaction.id);
    expect(ids).not.toContain(milikAdmin.result.transaction.id);
  });

  it("Staff tidak boleh membuka detail pengajuan orang lain", async () => {
    const milikAdmin = await makeIn(admin);

    await expect(getTransaction(staff, milikAdmin.result.transaction.id)).rejects.toMatchObject({ status: 403 });
  });

  it("Owner melihat semua pengajuan", async () => {
    const milikStaff = await makeIn(staff);
    const milikAdmin = await makeIn(admin);

    const list = await listTransactions(owner, { page: 1, pageSize: 100 });
    const ids = list.data.map((item) => item.id);

    expect(ids).toContain(milikStaff.result.transaction.id);
    expect(ids).toContain(milikAdmin.result.transaction.id);
  });

  it("filter status dan jenis bekerja", async () => {
    const { result } = await makeIn(staff);

    const list = await listTransactions(owner, { page: 1, pageSize: 100, type: "IN", status: "PENDING" });
    expect(list.data.some((item) => item.id === result.transaction.id)).toBe(true);
  });
});

/* --------------------------- Barang keluar (F07) --------------------------- */

/** Tanggal YYYY-MM-DD beberapa hari dari hari ini, supaya test tidak usang. */
function hariPartition(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function makeStocked(
  quantity: number,
  options: { batchCode?: string; expiryDate?: string | null } = {},
) {
  const product = await makeProduct();
  const { result } = await makeIn(owner, {
    product,
    items: [
      {
        productId: product.id,
        quantity,
        batchCode: options.batchCode ?? "S1",
        expiryDate: options.expiryDate ?? null,
      },
    ],
  });
  await approveTransaction(owner, result.transaction.id);

  return product;
}

async function makeOut(actor: SessionUser, productId: string, quantity: number, reason = "TO_STORE") {
  const result = await createTransaction(
    actor,
    { type: "OUT", reason, items: [{ productId, quantity }] },
    `uji-${crypto.randomUUID()}`,
  );
  createdTransactions.push(result.transaction.id);

  return result;
}

describe("barang keluar (PRD F07)", () => {
  it("stok tidak berubah dan booking naik saat pengajuan", async () => {
    const product = await makeStocked(30);

    const { transaction } = await makeOut(staff, product.id, 5);
    expect(transaction.status).toBe("PENDING");

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(30);
    expect(batch.reservedQuantity.toNumber()).toBe(5);
  });

  it("menolak pengajuan yang melebihi stok", async () => {
    const product = await makeStocked(30);

    await expect(makeOut(staff, product.id, 31)).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
    });
  });

  it("menolak pengajuan ketika stok sudah dibooking", async () => {
    const product = await makeStocked(30);
    await makeOut(staff, product.id, 25);

    await expect(makeOut(staff, product.id, 20)).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
    });
  });

  it("menyetujui barang keluar menurunkan stok dan booking", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeOut(staff, product.id, 5);

    await approveTransaction(admin, transaction.id);

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(25);
    expect(batch.reservedQuantity.toNumber()).toBe(0);
  });

  it("menolak barang keluar melepas booking tanpa mengubah stok", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeOut(staff, product.id, 5);

    await rejectTransaction(admin, transaction.id, { reason: "Tidak jadi dikirim" });

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(30);
    expect(batch.reservedQuantity.toNumber()).toBe(0);
  });

  it("membatalkan barang keluar melepas booking tanpa mengubah stok", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeOut(staff, product.id, 5);

    await cancelTransaction(staff, transaction.id, {});

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(30);
    expect(batch.reservedQuantity.toNumber()).toBe(0);
  });

  it("FEFO mengambil batch yang paling cepat kedaluwarsa lebih dulu", async () => {
    const product = await makeProduct();
    const lambat = await makeIn(owner, {
      product,
      items: [{ productId: product.id, quantity: 10, batchCode: "LAMBAT", expiryDate: hariPartition(90) }],
    });
    await approveTransaction(owner, lambat.result.transaction.id);

    const cepat = await makeIn(owner, {
      product,
      items: [{ productId: product.id, quantity: 10, batchCode: "CEPAT", expiryDate: hariPartition(30) }],
    });
    await approveTransaction(owner, cepat.result.transaction.id);

    const { transaction } = await makeOut(staff, product.id, 15);
    expect(transaction.items[0].batchCode).toBe("CEPAT");
    expect(transaction.items[0].quantity).toBe(10);
    expect(transaction.items[1].batchCode).toBe("LAMBAT");
    expect(transaction.items[1].quantity).toBe(5);
  });

  it("batch kedaluwarsa hanya boleh keluar dengan alasan kedaluwarsa atau retur", async () => {
    const product = await makeStocked(5, { batchCode: "LAMA", expiryDate: "2020-01-01" });

    await expect(makeOut(staff, product.id, 5, "TO_STORE")).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
    });

    const boleh = await makeOut(staff, product.id, 5, "EXPIRED");
    expect(boleh.transaction.status).toBe("PENDING");
  });

  it("saran batch FEFO mengikuti urutan kedaluwarsa", async () => {
    const product = await makeStocked(10, { batchCode: "LAMBAT", expiryDate: hariPartition(90) });
    const cepat = await makeIn(owner, {
      product,
      items: [{ productId: product.id, quantity: 10, batchCode: "CEPAT", expiryDate: hariPartition(30) }],
    });
    await approveTransaction(owner, cepat.result.transaction.id);

    const saran = await suggestBatches({ productId: product.id, quantity: 15, reason: "TO_STORE" });

    expect(saran.sufficient).toBe(true);
    expect(saran.totalAvailable).toBe(20);
    expect(saran.batches[0].batchCode).toBe("CEPAT");
    expect(saran.batches[0].quantity).toBe(10);
    expect(saran.batches[1].batchCode).toBe("LAMBAT");
    expect(saran.batches[1].quantity).toBe(5);
  });
});

/* ---------------------------- Koreksi stok (F08) ---------------------------- */

async function makeAdjustment(
  actor: SessionUser,
  productId: string,
  quantity: number,
  direction: "INCREASE" | "DECREASE",
  reason = "Hitung ulang gudang",
) {
  const batch = await db.stockBatch.findFirstOrThrow({ where: { productId } });
  const result = await createTransaction(
    actor,
    { type: "ADJUSTMENT", reason, items: [{ productId, batchId: batch.id, quantity, direction }] },
    `uji-${crypto.randomUUID()}`,
  );
  createdTransactions.push(result.transaction.id);

  return result;
}

describe("koreksi stok (PRD F08)", () => {
  it("tanpa alasan ditolak", async () => {
    const product = await makeStocked(30);
    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });

    await expect(
      createTransaction(
        admin,
        { type: "ADJUSTMENT", reason: "  ", items: [{ productId: product.id, batchId: batch.id, quantity: 1, direction: "DECREASE" }] },
        `uji-${crypto.randomUUID()}`,
      ),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("Staff tidak boleh mengajukan koreksi", async () => {
    const product = await makeStocked(30);

    await expect(makeAdjustment(staff, product.id, 1, "DECREASE")).rejects.toMatchObject({ status: 403 });
  });

  it("koreksi kurang membooking stok dan memotongnya saat disetujui", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeAdjustment(admin, product.id, 5, "DECREASE");

    const sebelum = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(sebelum.quantity.toNumber()).toBe(30);
    expect(sebelum.reservedQuantity.toNumber()).toBe(5);

    await approveTransaction(owner, transaction.id);

    const sesudah = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(sesudah.quantity.toNumber()).toBe(25);
    expect(sesudah.reservedQuantity.toNumber()).toBe(0);
  });

  it("koreksi tambah menambah stok saat disetujui", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeAdjustment(admin, product.id, 5, "INCREASE");

    await approveTransaction(owner, transaction.id);

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(35);
    expect(batch.reservedQuantity.toNumber()).toBe(0);
  });

  it("koreksi kurang melebihi stok ditolak", async () => {
    const product = await makeStocked(30);

    await expect(makeAdjustment(admin, product.id, 40, "DECREASE")).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
    });
  });

  it("koreksi oleh Admin hanya boleh disetujui Owner", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeAdjustment(admin, product.id, 5, "DECREASE");

    await expect(approveTransaction(admin, transaction.id)).rejects.toMatchObject({ status: 403 });

    const approved = await approveTransaction(owner, transaction.id);
    expect(approved.status).toBe("APPROVED");
  });
});

describe("pembatalan otomatis setelah 7 hari (PRD bagian 5)", () => {
  it("membatalkan pengajuan lama dan melepas bookingnya", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeOut(staff, product.id, 5);

    await db.transaction.update({
      where: { id: transaction.id },
      data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });

    await expirePendingTransactions();

    const sesudah = await db.transaction.findUniqueOrThrow({ where: { id: transaction.id } });
    expect(sesudah.status).toBe("CANCELLED");

    const batch = await db.stockBatch.findFirstOrThrow({ where: { productId: product.id } });
    expect(batch.quantity.toNumber()).toBe(30);
    expect(batch.reservedQuantity.toNumber()).toBe(0);
  });

  it("tidak membatalkan pengajuan yang masih baru", async () => {
    const product = await makeStocked(30);
    const { transaction } = await makeOut(staff, product.id, 5);

    await expirePendingTransactions();

    const sesudah = await db.transaction.findUniqueOrThrow({ where: { id: transaction.id } });
    expect(sesudah.status).toBe("PENDING");
  });
});
