import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { Prisma } from "@/lib/generated/prisma/client";
import type { SessionUser } from "@/lib/auth";

/**
 * Master barang, kategori, supplier, dan unit (PRD F03, F04).
 * Semua aturan di sini dipanggil dari Route Handler setelah `requireUser()`,
 * jadi bebas dari dependensi Supabase dan bisa diuji langsung terhadap database.
 */

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const productCreateSchema = z.object({
  sku: z.string().trim().min(1, "SKU wajib diisi.").max(60),
  name: z.string().trim().min(1, "Nama barang wajib diisi.").max(120),
  categoryId: z.string().uuid("Kategori tidak valid."),
  unitId: z.string().uuid("Satuan tidak valid."),
  minStock: z.number().min(0, "Stok minimum tidak boleh negatif.").max(999_999_999).default(0),
  expiryWarningDays: z.number().int().min(0, "Peringatan kedaluwarsa 0-365 hari.").max(365).default(30),
});

export const productPatchSchema = productCreateSchema.partial();

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, "Nama kategori wajib diisi.").max(80),
});

export const categoryPatchSchema = z.object({
  name: z.string().trim().min(1, "Nama kategori wajib diisi.").max(80).optional(),
  isArchived: z.boolean().optional(),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(1, "Nama supplier wajib diisi.").max(120),
  contact: z.string().trim().max(160).optional(),
});

export const supplierPatchSchema = z.object({
  name: z.string().trim().min(1, "Nama supplier wajib diisi.").max(120).optional(),
  contact: z.string().trim().max(160).nullable().optional(),
  isArchived: z.boolean().optional(),
});

const productSelect = {
  id: true,
  sku: true,
  name: true,
  categoryId: true,
  unitId: true,
  minStock: true,
  expiryWarningDays: true,
  isArchived: true,
  category: { select: { id: true, name: true } },
  unit: { select: { id: true, code: true, name: true, allowDecimal: true } },
} satisfies Prisma.ProductSelect;

/** Tanggal hari ini di WIB (Asia/Jakarta) sebagai midnight UTC. */
export function todayWib(): Date {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
}

/** Hanya Owner dan Admin yang boleh mengubah master data (matriks izin PRD bagian 3). */
export function assertCanManageMaster(user: SessionUser) {
  if (user.role !== "OWNER" && user.role !== "ADMIN") {
    throw new ApiError(403, "FORBIDDEN", "Anda tidak punya hak akses untuk tindakan ini.");
  }
}

/** Stok tersedia per produk: jumlah dikurangi booking, batch kedaluwarsa tidak dihitung. */
async function availableStockByProduct(productIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (productIds.length === 0) return result;

  const today = todayWib();
  const groups = await db.stockBatch.groupBy({
    by: ["productId"],
    where: {
      productId: { in: productIds },
      OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
    },
    _sum: { quantity: true, reservedQuantity: true },
  });

  for (const group of groups) {
    const quantity = group._sum.quantity?.toNumber() ?? 0;
    const reserved = group._sum.reservedQuantity?.toNumber() ?? 0;
    result.set(group.productId, quantity - reserved);
  }

  return result;
}

async function assertCategoryAndUnit(categoryId: string, unitId: string) {
  const category = await db.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new ApiError(400, "VALIDATION_ERROR", "Kategori tidak ditemukan.");
  if (category.isArchived) {
    throw new ApiError(409, "CATEGORY_ARCHIVED", "Kategori sudah diarsipkan.");
  }

  const unit = await db.unit.findUnique({ where: { id: unitId } });
  if (!unit) throw new ApiError(400, "VALIDATION_ERROR", "Satuan tidak ditemukan.");
}

async function writeAudit(
  actor: SessionUser,
  action: string,
  entity: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await db.auditLog.create({
    data: {
      userId: actor.id,
      action,
      entity,
      entityId,
      before: (before ?? Prisma.DbNull) as Prisma.InputJsonValue,
      after: (after ?? Prisma.DbNull) as Prisma.InputJsonValue,
    },
  });
}

/* ------------------------------ Produk ------------------------------ */

export async function listProducts(params: {
  page: number;
  pageSize: number;
  search?: string;
  categoryId?: string;
}) {
  const where: Prisma.ProductWhereInput = {};

  if (params.search) {
    where.OR = [
      { name: { contains: params.search, mode: "insensitive" } },
      { sku: { contains: params.search, mode: "insensitive" } },
    ];
  }
  if (params.categoryId) where.categoryId = params.categoryId;

  const [total, products] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      select: productSelect,
    }),
  ]);

  const stocks = await availableStockByProduct(products.map((product) => product.id));

  return {
    data: products.map((product) => ({
      ...product,
      minStock: product.minStock.toNumber(),
      availableStock: stocks.get(product.id) ?? 0,
    })),
    meta: { page: params.page, pageSize: params.pageSize, total },
  };
}

export async function getProduct(id: string) {
  const product = await db.product.findUnique({ where: { id }, select: productSelect });
  if (!product) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");

  const stocks = await availableStockByProduct([id]);
  return {
    ...product,
    minStock: product.minStock.toNumber(),
    availableStock: stocks.get(id) ?? 0,
  };
}

export async function createProduct(actor: SessionUser, input: z.infer<typeof productCreateSchema>) {
  const sku = input.sku.trim().toUpperCase();

  const existing = await db.product.findUnique({ where: { sku } });
  if (existing) throw new ApiError(409, "SKU_TAKEN", "SKU tersebut sudah dipakai barang lain.");

  await assertCategoryAndUnit(input.categoryId, input.unitId);

  const product = await db.product.create({
    data: {
      sku,
      name: input.name.trim(),
      categoryId: input.categoryId,
      unitId: input.unitId,
      minStock: input.minStock.toString(),
      expiryWarningDays: input.expiryWarningDays,
    },
    select: productSelect,
  });

  await writeAudit(actor, "product.create", "product", product.id, null, {
    sku: product.sku,
    name: product.name,
    categoryId: product.categoryId,
    unitId: product.unitId,
    minStock: product.minStock.toString(),
    expiryWarningDays: product.expiryWarningDays,
  });

  return { ...product, minStock: product.minStock.toNumber() };
}

export async function updateProduct(
  actor: SessionUser,
  id: string,
  patch: z.infer<typeof productPatchSchema>,
) {
  const before = await db.product.findUnique({ where: { id }, select: productSelect });
  if (!before) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");

  const data: Prisma.ProductUpdateInput = {};

  if (patch.sku !== undefined) {
    const sku = patch.sku.trim().toUpperCase();
    if (sku !== before.sku) {
      const existing = await db.product.findUnique({ where: { sku } });
      if (existing) throw new ApiError(409, "SKU_TAKEN", "SKU tersebut sudah dipakai barang lain.");
      data.sku = sku;
    }
  }

  if (patch.name !== undefined) data.name = patch.name.trim();
  if (patch.minStock !== undefined) data.minStock = patch.minStock.toString();
  if (patch.expiryWarningDays !== undefined) data.expiryWarningDays = patch.expiryWarningDays;

  if (patch.categoryId !== undefined && patch.categoryId !== before.categoryId) {
    await assertCategoryAndUnit(patch.categoryId, before.unitId);
    data.category = { connect: { id: patch.categoryId } };
  }

  if (patch.unitId !== undefined && patch.unitId !== before.unitId) {
    await assertCategoryAndUnit(before.categoryId, patch.unitId);
    data.unit = { connect: { id: patch.unitId } };
  }

  const product = await db.product.update({ where: { id }, data, select: productSelect });

  await writeAudit(actor, "product.update", "product", id, {
    sku: before.sku,
    name: before.name,
    categoryId: before.categoryId,
    unitId: before.unitId,
    minStock: before.minStock.toString(),
    expiryWarningDays: before.expiryWarningDays,
  }, {
    sku: product.sku,
    name: product.name,
    categoryId: product.categoryId,
    unitId: product.unitId,
    minStock: product.minStock.toString(),
    expiryWarningDays: product.expiryWarningDays,
  });

  return { ...product, minStock: product.minStock.toNumber() };
}

/** Arsip barang: hanya boleh kalau stok sudah 0 dan tidak ada pengajuan PENDING (PRD F03). */
export async function archiveProduct(actor: SessionUser, id: string) {
  const product = await db.product.findUnique({ where: { id }, select: productSelect });
  if (!product) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");
  if (product.isArchived) return { ...product, minStock: product.minStock.toNumber() };

  const batches = await db.stockBatch.findMany({
    where: { productId: id },
    select: { quantity: true, reservedQuantity: true },
  });
  const remaining = batches.reduce(
    (sum, batch) => sum + batch.quantity.toNumber() - batch.reservedQuantity.toNumber(),
    0,
  );
  if (remaining > 0) {
    throw new ApiError(
      409,
      "STOCK_NOT_EMPTY",
      "Barang masih punya stok. Kosongkan stoknya sebelum diarsipkan.",
    );
  }

  const pending = await db.transactionItem.count({
    where: { productId: id, transaction: { status: "PENDING" } },
  });
  if (pending > 0) {
    throw new ApiError(
      409,
      "PENDING_TRANSACTION",
      "Ada pengajuan yang masih menunggu dan memuat barang ini.",
    );
  }

  const archived = await db.product.update({
    where: { id },
    data: { isArchived: true },
    select: productSelect,
  });

  await writeAudit(actor, "product.archive", "product", id, { isArchived: false }, { isArchived: true });

  return { ...archived, minStock: archived.minStock.toNumber() };
}

export async function listBatches(productId: string) {
  const product = await db.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");

  const today = todayWib();
  const batches = await db.stockBatch.findMany({
    where: { productId },
    orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
  });

  return batches.map((batch) => ({
    id: batch.id,
    batchCode: batch.batchCode,
    expiryDate: batch.expiryDate,
    quantity: batch.quantity.toNumber(),
    reservedQuantity: batch.reservedQuantity.toNumber(),
    availableQuantity: batch.quantity.toNumber() - batch.reservedQuantity.toNumber(),
    isExpired: batch.expiryDate !== null && batch.expiryDate < today,
  }));
}

/** Riwayat harga beli dari transaksi IN dan OPENING yang sudah disetujui (PRD 6.3). */
export async function listPriceHistory(productId: string) {
  const product = await db.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");

  const items = await db.transactionItem.findMany({
    where: {
      productId,
      direction: "INCREASE",
      transaction: { status: "APPROVED", type: { in: ["IN", "OPENING"] } },
    },
    orderBy: { transaction: { createdAt: "desc" } },
    include: {
      transaction: {
        select: {
          createdAt: true,
          type: true,
          supplier: { select: { name: true } },
        },
      },
    },
  });

  return items.map((item) => ({
    id: item.id,
    date: item.transaction.createdAt,
    transactionType: item.transaction.type,
    supplierName: item.transaction.supplier?.name ?? null,
    batchCode: item.batchCode,
    quantity: item.quantity.toNumber(),
    purchasePrice: item.purchasePrice?.toNumber() ?? null,
  }));
}

/* ----------------------------- Kategori ----------------------------- */

export async function listCategories() {
  return db.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, isArchived: true },
  });
}

export async function createCategory(actor: SessionUser, name: string) {
  const cleanName = name.trim();
  const existing = await db.category.findFirst({ where: { name: { equals: cleanName, mode: "insensitive" } } });
  if (existing) throw new ApiError(409, "CATEGORY_TAKEN", "Kategori dengan nama itu sudah ada.");

  const category = await db.category.create({ data: { name: cleanName } });

  await writeAudit(actor, "category.create", "category", category.id, null, { name: category.name });

  return category;
}

export async function updateCategory(
  actor: SessionUser,
  id: string,
  patch: z.infer<typeof categoryPatchSchema>,
) {
  const before = await db.category.findUnique({ where: { id } });
  if (!before) throw new ApiError(404, "NOT_FOUND", "Kategori tidak ditemukan.");

  if (patch.name !== undefined && patch.name.trim() !== before.name) {
    const existing = await db.category.findFirst({
      where: { name: { equals: patch.name.trim(), mode: "insensitive" }, NOT: { id } },
    });
    if (existing) throw new ApiError(409, "CATEGORY_TAKEN", "Kategori dengan nama itu sudah ada.");
  }

  const category = await db.category.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.isArchived !== undefined ? { isArchived: patch.isArchived } : {}),
    },
    select: { id: true, name: true, isArchived: true },
  });

  await writeAudit(actor, "category.update", "category", id, { name: before.name, isArchived: before.isArchived }, {
    name: category.name,
    isArchived: category.isArchived,
  });

  return category;
}

/* ----------------------------- Supplier ----------------------------- */

export async function listSuppliers() {
  return db.supplier.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, contact: true, isArchived: true },
  });
}

export async function createSupplier(actor: SessionUser, input: z.infer<typeof supplierCreateSchema>) {
  const name = input.name.trim();
  const existing = await db.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
  if (existing) throw new ApiError(409, "SUPPLIER_TAKEN", "Supplier dengan nama itu sudah ada.");

  const supplier = await db.supplier.create({
    data: { name, contact: input.contact?.trim() || null },
    select: { id: true, name: true, contact: true, isArchived: true },
  });

  await writeAudit(actor, "supplier.create", "supplier", supplier.id, null, {
    name: supplier.name,
    contact: supplier.contact,
  });

  return supplier;
}

export async function updateSupplier(
  actor: SessionUser,
  id: string,
  patch: z.infer<typeof supplierPatchSchema>,
) {
  const before = await db.supplier.findUnique({ where: { id } });
  if (!before) throw new ApiError(404, "NOT_FOUND", "Supplier tidak ditemukan.");

  if (patch.name !== undefined && patch.name.trim() !== before.name) {
    const existing = await db.supplier.findFirst({
      where: { name: { equals: patch.name.trim(), mode: "insensitive" }, NOT: { id } },
    });
    if (existing) throw new ApiError(409, "SUPPLIER_TAKEN", "Supplier dengan nama itu sudah ada.");
  }

  const supplier = await db.supplier.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.contact !== undefined ? { contact: patch.contact?.trim() || null } : {}),
      ...(patch.isArchived !== undefined ? { isArchived: patch.isArchived } : {}),
    },
    select: { id: true, name: true, contact: true, isArchived: true },
  });

  await writeAudit(actor, "supplier.update", "supplier", id, {
    name: before.name,
    contact: before.contact,
    isArchived: before.isArchived,
  }, {
    name: supplier.name,
    contact: supplier.contact,
    isArchived: supplier.isArchived,
  });

  return supplier;
}

/* ------------------------------- Unit ------------------------------- */

export async function listUnits() {
  return db.unit.findMany({
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, allowDecimal: true },
  });
}
