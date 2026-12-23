import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { todayWib } from "@/lib/stock";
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
/** Stok tersedia per produk: jumlah dikurangi booking, batch kedaluwarsa tidak dihitung. */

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

/* ------------------------------ Produk ------------------------------ */

/** Tingkat stok untuk filter dan penanda baris tabel. */
export type ProductLevel = "AMAN" | "MENIPIS" | "KRITIS" | "ARSIP";

/** Status yang tampil secara bawaan (barang diarsipkan disembunyikan sampai dicentang). */
export const PRODUCT_STATUS_DEFAULT: ProductLevel[] = ["KRITIS", "MENIPIS", "AMAN"];

export async function listProducts(params: {
  page: number;
  pageSize: number;
  search?: string;
  categoryId?: string;
  status?: ProductLevel[];
}) {
  const status = params.status ?? PRODUCT_STATUS_DEFAULT;
  const search = params.search?.trim().toLowerCase();
  const today = todayWib();

  // shortcut: seluruh produk dimuat sekali agar ringkasan inventaris dan filter status
  // dihitung dari data yang sama; naik ke query terpisah bila jumlah SKU tumbuh besar.
  const products = await db.product.findMany({
    orderBy: { name: "asc" },
    select: {
      ...productSelect,
      batches: { select: { quantity: true, reservedQuantity: true, expiryDate: true } },
    },
  });

  const items = products.map((product) => {
    let tersedia = 0;
    for (const batch of product.batches) {
      if (batch.expiryDate !== null && batch.expiryDate < today) continue;
      tersedia += batch.quantity.toNumber() - batch.reservedQuantity.toNumber();
    }

    const minimum = product.minStock.toNumber();
    const level: ProductLevel = product.isArchived
      ? "ARSIP"
      : tersedia <= 0
        ? "KRITIS"
        : tersedia <= minimum
          ? "MENIPIS"
          : "AMAN";

    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId,
      unitId: product.unitId,
      minStock: minimum,
      expiryWarningDays: product.expiryWarningDays,
      isArchived: product.isArchived,
      category: product.category,
      unit: product.unit,
      availableStock: tersedia,
      level,
    };
  });

  const aktif = items.filter((item) => item.level !== "ARSIP");
  const perKategori = new Map<string, { id: string; name: string; count: number }>();
  for (const item of aktif) {
    const entry = perKategori.get(item.categoryId) ?? {
      id: item.categoryId,
      name: item.category.name,
      count: 0,
    };
    entry.count += 1;
    perKategori.set(item.categoryId, entry);
  }

  const terfilter = items.filter((item) => {
    if (params.categoryId && item.categoryId !== params.categoryId) return false;
    if (search && !item.name.toLowerCase().includes(search) && !item.sku.toLowerCase().includes(search)) {
      return false;
    }
    return status.includes(item.level);
  });

  const start = (params.page - 1) * params.pageSize;

  return {
    data: terfilter.slice(start, start + params.pageSize),
    meta: { page: params.page, pageSize: params.pageSize, total: terfilter.length },
    summary: {
      total: aktif.length,
      aman: aktif.filter((item) => item.level === "AMAN").length,
      menipis: aktif.filter((item) => item.level === "MENIPIS").length,
      kritis: aktif.filter((item) => item.level === "KRITIS").length,
      arsip: items.filter((item) => item.level === "ARSIP").length,
      persenAman:
        aktif.length === 0
          ? 0
          : Math.round((aktif.filter((item) => item.level === "AMAN").length / aktif.length) * 100),
      totalKategori: perKategori.size,
      sebaranKategori: [...perKategori.values()].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name),
      ),
      perluRestok: aktif
        .filter((item) => item.level === "KRITIS" || item.level === "MENIPIS")
        .sort((a, b) => {
          const urutan = { KRITIS: 0, MENIPIS: 1 } as const;
          return (
            urutan[a.level as "KRITIS" | "MENIPIS"] - urutan[b.level as "KRITIS" | "MENIPIS"] ||
            a.availableStock - b.availableStock
          );
        })
        .map((item) => ({
          id: item.id,
          name: item.name,
          sku: item.sku,
          level: item.level,
          availableStock: item.availableStock,
          minStock: item.minStock,
          unit: item.unit.name,
        })),
    },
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
    select: {
      id: true,
      name: true,
      isArchived: true,
      _count: { select: { products: true } },
    },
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
    select: {
      id: true,
      name: true,
      contact: true,
      isArchived: true,
      _count: { select: { transactions: true } },
    },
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
    select: { id: true, code: true, name: true, allowDecimal: true, _count: { select: { products: true } } },
  });
}
