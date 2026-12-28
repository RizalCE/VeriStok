import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { Prisma } from "@/lib/generated/prisma/client";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/generated/prisma/enums";

/**
 * Barang masuk, barang keluar, koreksi stok, persetujuan, dan stok awal
 * (PRD F05 sampai F08).
 *
 * Semua aturan di sini dipanggil dari Route Handler setelah `requireUser()`,
 * jadi bebas dari dependensi Supabase dan bisa diuji langsung terhadap database.
 */

import { isExpired } from "@/lib/stock";
import { kodeTransaksi } from "@/lib/jenis-transaksi";

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD.");

const quantitySchema = z
  .number()
  .positive("Jumlah harus lebih dari nol.")
  .max(999_999_999, "Jumlah terlalu besar.")
  .refine(
    (value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6,
    "Jumlah maksimal tiga digit desimal.",
  );

const itemSchema = z
  .object({
    productId: z.string().uuid("Barang tidak valid."),
    quantity: quantitySchema,
    batchCode: z.string().trim().min(1, "Kode batch wajib diisi.").max(60),
    expiryDate: z.union([dateStringSchema, z.null()]).optional(),
    purchasePrice: z.number().min(0, "Harga beli tidak boleh negatif.").max(999_999_999).optional().nullable(),
  })
  .strict();

/** Barang keluar: server yang memilih batch (FEFO), klien cukup menyebut barang dan jumlah. */
const outItemSchema = z
  .object({
    productId: z.string().uuid("Barang tidak valid."),
    quantity: quantitySchema,
  })
  .strict();

/** Koreksi stok: satu batch, arah tambah atau kurang. */
const adjustmentItemSchema = z
  .object({
    productId: z.string().uuid("Barang tidak valid."),
    batchId: z.string().uuid("Batch tidak valid."),
    quantity: quantitySchema,
    direction: z.enum(["INCREASE", "DECREASE"]),
  })
  .strict();

/** Alasan barang keluar (PRD bagian 5). */
export const OUT_REASONS = ["TO_STORE", "DAMAGED", "EXPIRED", "RETURN"] as const;
export type OutReason = (typeof OUT_REASONS)[number];

export const transactionCreateSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("IN"),
      supplierId: z.string().uuid("Supplier tidak valid."),
      items: z.array(itemSchema).min(1, "Minimal satu barang.").max(50, "Maksimal 50 item per transaksi."),
    })
    .strict(),
  z
    .object({
      type: z.literal("OUT"),
      reason: z.enum(OUT_REASONS, { message: "Alasan barang keluar wajib dipilih." }),
      items: z.array(outItemSchema).min(1, "Minimal satu barang.").max(50, "Maksimal 50 item per transaksi."),
    })
    .strict(),
  z
    .object({
      type: z.literal("ADJUSTMENT"),
      reason: z.string().trim().min(1, "Alasan wajib diisi.").max(500, "Alasan maksimal 500 karakter."),
      items: z
        .array(adjustmentItemSchema)
        .min(1, "Minimal satu barang.")
        .max(50, "Maksimal 50 item per transaksi."),
    })
    .strict(),
]);

export const openingCreateSchema = z
  .object({
    supplierId: z.string().uuid("Supplier tidak valid.").optional().nullable(),
    items: z.array(itemSchema).min(1, "Minimal satu barang.").max(50, "Maksimal 50 item per transaksi."),
  })
  .strict();

export const suggestBatchesSchema = z.object({
  productId: z.string().uuid("Barang tidak valid."),
  quantity: z.coerce.number().positive("Jumlah harus lebih dari nol."),
  reason: z.enum(OUT_REASONS).optional(),
});

export const reasonSchema = z
  .object({
    reason: z.string().trim().min(1, "Alasan wajib diisi.").max(500, "Alasan maksimal 500 karakter."),
  })
  .strict();

export const cancelSchema = z
  .object({
    reason: z.string().trim().max(500, "Alasan maksimal 500 karakter.").optional(),
  })
  .strict();

export const transactionListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(["OPENING", "IN", "OUT", "ADJUSTMENT"]).optional(),
  types: z.string().optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  search: z.string().trim().max(120).optional(),
});

const TYPES_VALID = ["OPENING", "IN", "OUT", "ADJUSTMENT"] as const;
export type TransactionTypeFilter = (typeof TYPES_VALID)[number];

/** Daftar jenis dari parameter `types` (mis. "IN,OUT"); param tak sah diabaikan. */
export function parseTransactionTypes(raw: string | undefined): TransactionTypeFilter[] | undefined {
  if (raw === undefined) return undefined;
  const values = raw
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value): value is TransactionTypeFilter => (TYPES_VALID as readonly string[]).includes(value));
  return values;
}

/** Bentuk item setelah parsing Zod: tanggal jadi Date|null, harga boleh null. */
type ParsedItem = {
  productId: string;
  quantity: number;
  batchCode: string;
  expiryDate: Date | null;
  purchasePrice: number | null;
};

const transactionInclude = {
  supplier: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true, role: true } },
  approvedBy: { select: { id: true, name: true } },
  items: {
    orderBy: { id: "asc" as const },
    select: {
      id: true,
      productId: true,
      batchId: true,
      batchCode: true,
      expiryDate: true,
      quantity: true,
      direction: true,
      purchasePrice: true,
      reason: true,
      batch: {
        select: {
          id: true,
          batchCode: true,
          quantity: true,
          reservedQuantity: true,
          expiryDate: true,
        },
      },
      product: {
        select: {
          id: true,
          sku: true,
          name: true,
          unit: { select: { code: true, name: true, allowDecimal: true } },
        },
      },
    },
  },
} satisfies Prisma.TransactionInclude;

/** Bentuk transaksi yang dikirim ke klien (angka desimal diubah jadi number). */
function serializeTransaction(transaction: Prisma.TransactionGetPayload<{ include: typeof transactionInclude }>) {
  // Barang keluar ditampilkan urutan FEFO: batch paling cepat kedaluwarsa dulu.
  const items = transaction.type === "OUT" ? [...transaction.items].sort(compareFefo) : transaction.items;

  return {
    id: transaction.id,
    type: transaction.type,
    status: transaction.status,
    supplier: transaction.supplier,
    createdBy: transaction.createdBy,
    approvedBy: transaction.approvedBy,
    rejectionReason: transaction.rejectionReason,
    cancelReason: transaction.cancelReason,
    createdAt: transaction.createdAt,
    decidedAt: transaction.decidedAt,
    items: items.map((item) => ({
      id: item.id,
      product: item.product,
      batchId: item.batchId,
      batchCode: item.batchCode,
      expiryDate: item.expiryDate,
      quantity: item.quantity.toNumber(),
      direction: item.direction,
      purchasePrice: item.purchasePrice?.toNumber() ?? null,
      reason: item.reason,
      // Snapshot stok batch supaya antrean persetujuan bisa menghitung konflik 409.
      batch: item.batch
        ? {
            batchCode: item.batch.batchCode,
            quantity: item.batch.quantity.toNumber(),
            reservedQuantity: item.batch.reservedQuantity.toNumber(),
            expiryDate: item.batch.expiryDate,
          }
        : null,
    })),
  };
}

function hashRequest(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

/** Hash stabil untuk perbandingan idempotency: urutan key tidak berpengaruh. */
function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([key, item]) => [key, canonicalJson(item)]));
  }
  return value;
}

/**
 * Validasi barang, satuan, dan supplier untuk satu set item.
 * Barang diarsipkan atau satuan tidak cocok akan ditolak sebelum transaksi dibuat.
 */
async function assertItemsValid(items: ParsedItem[], supplierId: string | null) {
  if (supplierId) {
    const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new ApiError(400, "VALIDATION_ERROR", "Supplier tidak ditemukan.");
    if (supplier.isArchived) throw new ApiError(409, "SUPPLIER_ARCHIVED", "Supplier sudah diarsipkan.");
  }

  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, isArchived: true, unit: { select: { name: true, allowDecimal: true } } },
  });
  const byId = new Map(products.map((product) => [product.id, product]));

  const seen = new Set<string>();
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) throw new ApiError(400, "VALIDATION_ERROR", "Salah satu barang tidak ditemukan.");
    if (product.isArchived) {
      throw new ApiError(409, "PRODUCT_ARCHIVED", `Barang "${product.name}" sudah diarsipkan.`);
    }
    if (!product.unit.allowDecimal && !Number.isInteger(item.quantity)) {
      throw new ApiError(
        400,
        "INVALID_QUANTITY",
        `Jumlah untuk satuan ${product.unit.name} harus bilangan bulat.`,
      );
    }

    const key = `${item.productId}|${item.batchCode}|${item.expiryDate?.toISOString() ?? ""}`;
    if (seen.has(key)) {
      throw new ApiError(
        400,
        "DUPLICATE_ITEM",
        "Barang dan kode batch yang sama tidak boleh muncul dua kali dalam satu pengajuan.",
      );
    }
    seen.add(key);
  }
}

/** Ubah item Zod menjadi bentuk yang siap disimpan. */
function toParsedItems(items: z.infer<typeof itemSchema>[]): ParsedItem[] {
  return items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    batchCode: item.batchCode,
    expiryDate: item.expiryDate ? new Date(`${item.expiryDate}T00:00:00.000Z`) : null,
    purchasePrice: item.purchasePrice ?? null,
  }));
}

/**
 * Terapkan item barang masuk ke batch: batch yang sudah ada ditambahkan,
 * batch yang baru dibuat. Batch dikunci `FOR UPDATE` dengan urutan id yang sama
 * di semua proses supaya tidak deadlock (PRD bagian 5).
 */
async function applyIncomingItems(
  client: Prisma.TransactionClient,
  items: { id: string; productId: string; batchCode: string; expiryDate: Date | null; quantity: Prisma.Decimal }[],
) {
  const productIds = [...new Set(items.map((item) => item.productId))];

  if (productIds.length > 0) {
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM stock_batches WHERE "productId" IN (${Prisma.join(
        productIds.map((id) => Prisma.sql`${id}::uuid`),
      )}) ORDER BY id FOR UPDATE`,
    );
  }

  for (const item of items) {
    const existing = await client.stockBatch.findFirst({
      where: { productId: item.productId, batchCode: item.batchCode, expiryDate: item.expiryDate },
      select: { id: true },
    });

    const batch = existing
      ? await client.stockBatch.update({
          where: { id: existing.id },
          data: { quantity: { increment: item.quantity } },
          select: { id: true },
        })
      : await client.stockBatch.create({
          data: {
            productId: item.productId,
            batchCode: item.batchCode,
            expiryDate: item.expiryDate,
            quantity: item.quantity,
          },
          select: { id: true },
        });

    await client.transactionItem.update({ where: { id: item.id }, data: { batchId: batch.id } });
  }
}

/**
 * Terapkan barang keluar: stok dan booking turun.
 * Stok dan status batch divalidasi ulang, jadi kegagalan berarti 409
 * dan pengajuan tetap PENDING (PRD bagian 5).
 */
async function applyOutgoingItems(
  client: Prisma.TransactionClient,
  items: { productId: string; batchId: string | null; quantity: Prisma.Decimal }[],
  reason: OutReason | null,
) {
  await lockBatches(client, [...new Set(items.map((item) => item.productId))]);

  for (const item of items) {
    const batch = item.batchId
      ? await client.stockBatch.findUnique({ where: { id: item.batchId } })
      : null;
    if (!batch) throw new ApiError(409, "BATCH_MISSING", "Batch pada pengajuan ini sudah tidak ada.");
    if (batch.quantity.lt(item.quantity)) {
      throw new ApiError(409, "INSUFFICIENT_STOCK", `Stok batch ${batch.batchCode} tidak cukup.`);
    }
    if (!canUseBatch(batch, reason)) {
      throw new ApiError(409, "BATCH_EXPIRED", `Batch ${batch.batchCode} sudah kedaluwarsa.`);
    }

    await client.stockBatch.update({
      where: { id: batch.id },
      data: {
        quantity: batch.quantity.minus(item.quantity),
        reservedQuantity: Prisma.Decimal.max(batch.reservedQuantity.minus(item.quantity), new Prisma.Decimal(0)),
      },
    });
  }
}

/**
 * Terapkan koreksi stok: arah tambah menambah stok, arah kurang mengurangi stok
 * sekaligus melepas booking.
 */
async function applyAdjustmentItems(
  client: Prisma.TransactionClient,
  items: { productId: string; batchId: string | null; quantity: Prisma.Decimal; direction: string }[],
) {
  await lockBatches(client, [...new Set(items.map((item) => item.productId))]);

  for (const item of items) {
    const batch = item.batchId
      ? await client.stockBatch.findUnique({ where: { id: item.batchId } })
      : null;
    if (!batch) throw new ApiError(409, "BATCH_MISSING", "Batch pada pengajuan ini sudah tidak ada.");

    if (item.direction === "INCREASE") {
      await client.stockBatch.update({
        where: { id: batch.id },
        data: { quantity: { increment: item.quantity } },
      });
      continue;
    }

    if (batch.quantity.lt(item.quantity)) {
      throw new ApiError(409, "INSUFFICIENT_STOCK", `Stok batch ${batch.batchCode} tidak cukup.`);
    }
    await client.stockBatch.update({
      where: { id: batch.id },
      data: {
        quantity: batch.quantity.minus(item.quantity),
        reservedQuantity: Prisma.Decimal.max(batch.reservedQuantity.minus(item.quantity), new Prisma.Decimal(0)),
      },
    });
  }
}

/* ------------------------- Batch, FEFO, dan booking ------------------------- */

type BatchRow = {
  id: string;
  productId: string;
  batchCode: string;
  expiryDate: Date | null;
  quantity: Prisma.Decimal;
  reservedQuantity: Prisma.Decimal;
  createdAt: Date;
};

/** Stok yang benar-benar bisa diambil: dikurangi booking yang sedang berjalan. */
function batchAvailable(batch: BatchRow): Prisma.Decimal {
  return batch.quantity.minus(batch.reservedQuantity);
}

/**
 * Batch kedaluwarsa hanya boleh dikeluarkan dengan alasan kedaluwarsa atau retur
 * (PRD bagian 5). Alasan "kedaluwarsa" khusus untuk stok yang sudah lewat tanggal.
 */
function canUseBatch(batch: BatchRow, reason: OutReason | null): boolean {
  const expired = isExpired(batch.expiryDate);
  if (reason === "EXPIRED") return expired;
  if (expired) return reason === "RETURN";
  return true;
}

/**
 * Urutan FEFO: batch kedaluwarsa dulu, lalu yang paling cepat kedaluwarsa,
 * batch tanpa tanggal diambil paling akhir, dan tanggal sama diambil yang
 * dibuat lebih dulu (PRD bagian 5).
 */
function sortFefo(a: BatchRow, b: BatchRow): number {
  const aExpired = isExpired(a.expiryDate);
  const bExpired = isExpired(b.expiryDate);
  if (aExpired !== bExpired) return aExpired ? -1 : 1;

  if (a.expiryDate && b.expiryDate) {
    const diff = a.expiryDate.getTime() - b.expiryDate.getTime();
    if (diff !== 0) return diff;
  } else if ((a.expiryDate === null) !== (b.expiryDate === null)) {
    // Batch bertanggal didahulukan; batch tanpa tanggal diambil paling akhir.
    return a.expiryDate ? -1 : 1;
  }

  return a.createdAt.getTime() - b.createdAt.getTime();
}

/** Urutan tampilan item barang keluar: batch paling cepat kedaluwarsa dulu. */
function compareFefo(
  a: { expiryDate: Date | null; batchCode: string },
  b: { expiryDate: Date | null; batchCode: string },
) {
  const aDate = a.expiryDate ? a.expiryDate.getTime() : Number.POSITIVE_INFINITY;
  const bDate = b.expiryDate ? b.expiryDate.getTime() : Number.POSITIVE_INFINITY;
  if (aDate !== bDate) return aDate - bDate;
  return a.batchCode.localeCompare(b.batchCode);
}

/** Kunci baris batch dengan urutan id yang sama di semua proses (anti deadlock). */
async function lockBatches(client: Prisma.TransactionClient, productIds: string[]) {
  if (productIds.length === 0) return;
  await client.$queryRaw(
    Prisma.sql`SELECT id FROM stock_batches WHERE "productId" IN (${Prisma.join(
      productIds.map((id) => Prisma.sql`${id}::uuid`),
    )}) ORDER BY id FOR UPDATE`,
  );
}

/**
 * Bagi jumlah yang diminta ke beberapa batch dengan urutan FEFO.
 * Batch yang dikunci (FOR UPDATE) supaya dua pengajuan tidak memakai stok yang sama.
 */
async function allocateFefo(
  client: Prisma.TransactionClient,
  productId: string,
  quantity: Prisma.Decimal,
  reason: OutReason | null,
) {
  const batches = await client.stockBatch.findMany({ where: { productId } });
  const usable = batches
    .filter((batch) => batchAvailable(batch).gt(0) && canUseBatch(batch, reason))
    .sort(sortFefo);

  const allocation: { batch: BatchRow; take: Prisma.Decimal }[] = [];
  let remaining = quantity;
  for (const batch of usable) {
    if (remaining.lte(0)) break;
    const take = Prisma.Decimal.min(remaining, batchAvailable(batch));
    if (take.lte(0)) continue;
    allocation.push({ batch, take });
    remaining = remaining.minus(take);
  }

  if (remaining.gt(0)) {
    const product = await client.product.findUnique({ where: { id: productId }, select: { name: true } });
    throw new ApiError(
      409,
      "INSUFFICIENT_STOCK",
      `Stok ${product?.name ?? "barang ini"} tidak cukup. Kurang ${remaining.toString()}.`,
    );
  }

  return allocation;
}

/**
 * Validasi barang untuk pengajuan barang keluar dan koreksi stok:
 * barang ada, tidak diarsipkan, dan satuan boleh menerima jumlah desimal.
 */
async function assertProductsUsable(items: { productId: string; quantity: number }[]) {
  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, isArchived: true, unit: { select: { name: true, allowDecimal: true } } },
  });
  const byId = new Map(products.map((product) => [product.id, product]));

  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) throw new ApiError(400, "VALIDATION_ERROR", "Salah satu barang tidak ditemukan.");
    if (product.isArchived) {
      throw new ApiError(409, "PRODUCT_ARCHIVED", `Barang "${product.name}" sudah diarsipkan.`);
    }
    if (!product.unit.allowDecimal && !Number.isInteger(item.quantity)) {
      throw new ApiError(
        400,
        "INVALID_QUANTITY",
        `Jumlah untuk satuan ${product.unit.name} harus bilangan bulat.`,
      );
    }
  }
}

/**
 * Lepas booking stok untuk item yang mengurangi stok.
 * Dipanggil saat pengajuan ditolak atau dibatalkan (PRD bagian 5).
 */
async function releaseBookings(
  client: Prisma.TransactionClient,
  items: { batchId: string | null; quantity: Prisma.Decimal; direction: string }[],
) {
  for (const item of items) {
    if (!item.batchId || item.direction !== "DECREASE") continue;
    const batch = await client.stockBatch.findUnique({ where: { id: item.batchId } });
    if (!batch) continue;
    const reserved = Prisma.Decimal.max(batch.reservedQuantity.minus(item.quantity), new Prisma.Decimal(0));
    await client.stockBatch.update({ where: { id: batch.id }, data: { reservedQuantity: reserved } });
  }
}

/**
 * Who may decide this request.
 * Staff cannot decide anything; Admin may only decide Staff requests and not their own; Owner may decide anything, including their own.
 */
export function assertCanDecide(
  actor: SessionUser,
  transaction: { createdById: string; createdBy: { role: Role } },
) {
  if (actor.role === "STAFF") {
    throw new ApiError(403, "FORBIDDEN", "Staff tidak boleh memutuskan pengajuan.");
  }
  if (actor.role === "ADMIN" && transaction.createdBy.role !== "STAFF") {
    throw new ApiError(403, "FORBIDDEN", "Admin hanya boleh memutuskan pengajuan milik Staff.");
  }
  if (actor.id === transaction.createdById && actor.role !== "OWNER") {
    throw new ApiError(403, "FORBIDDEN", "Anda tidak boleh memutuskan pengajuan sendiri.");
  }
}

/* ------------------------- Pengajuan barang masuk ------------------------- */

export async function createTransaction(
  actor: SessionUser,
  rawInput: unknown,
  idempotencyKey: string | null,
) {
  if (!idempotencyKey) {
    throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Header Idempotency-Key wajib diisi.");
  }

  // Validasi di dalam fungsi ini, bukan hanya di Route Handler,
  // supaya aturan yang sama berlaku untuk semua pemanggil.
  const input = transactionCreateSchema.parse(rawInput);
  const requestHash = hashRequest(canonicalJson(input));

  const existing = await db.transaction.findUnique({
    where: { createdById_idempotencyKey: { createdById: actor.id, idempotencyKey } },
    include: transactionInclude,
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new ApiError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "Kunci Idempotency-Key sudah dipakai dengan isi request yang berbeda.",
      );
    }
    return { transaction: serializeTransaction(existing), existed: true };
  }

  if (input.type === "OUT") {
    return createOutgoing(actor, input, requestHash, idempotencyKey);
  }
  if (input.type === "ADJUSTMENT") {
    return createAdjustment(actor, input, requestHash, idempotencyKey);
  }
  return createIncoming(actor, input, requestHash, idempotencyKey);
}

/**
 * Simpan transaksi baru. P2002 berarti kunci idempotency bentrok:
 * transaksi yang sudah dibuat dikembalikan, bukan dibuat lagi.
 */
async function saveTransaction(
  actor: SessionUser,
  idempotencyKey: string,
  run: (client: Prisma.TransactionClient) => Promise<Prisma.TransactionGetPayload<{ include: typeof transactionInclude }>>,
) {
  try {
    const transaction = await db.$transaction(run);
    return { transaction: serializeTransaction(transaction), existed: false };
  } catch (error) {
    // Dua request bersamaan dengan kunci sama: kembalikan transaksi yang sudah dibuat.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await db.transaction.findUnique({
        where: { createdById_idempotencyKey: { createdById: actor.id, idempotencyKey } },
        include: transactionInclude,
      });
      if (duplicate) return { transaction: serializeTransaction(duplicate), existed: true };
    }
    throw error;
  }
}

/** Pengajuan barang masuk: stok tidak berubah sampai disetujui. */
async function createIncoming(
  actor: SessionUser,
  input: { type: "IN"; supplierId: string; items: z.infer<typeof itemSchema>[] },
  requestHash: string,
  idempotencyKey: string,
) {
  const items = toParsedItems(input.items);
  await assertItemsValid(items, input.supplierId);

  const { transaction } = await saveTransaction(actor, idempotencyKey, (client) =>
    client.transaction.create({
      data: {
        type: "IN",
        supplierId: input.supplierId,
        createdById: actor.id,
        idempotencyKey,
        requestHash,
        items: {
          create: items.map((item) => ({
            productId: item.productId,
            batchCode: item.batchCode,
            expiryDate: item.expiryDate,
            quantity: item.quantity.toString(),
            direction: "INCREASE",
            purchasePrice: item.purchasePrice === null ? null : item.purchasePrice.toString(),
          })),
        },
      },
      include: transactionInclude,
    }),
  );

  await writeAudit(actor, "transaction.create", "transaction", transaction.id, null, {
    type: transaction.type,
    status: transaction.status,
    supplierId: transaction.supplier?.id ?? null,
    itemCount: transaction.items.length,
  });

  return { transaction, existed: false };
}

/**
 * Pengajuan barang keluar (PRD F07).
 * Batch dipilih server dengan urutan FEFO dan di-booking saat pengajuan dibuat;
 * stok sendiri belum berubah sampai disetujui.
 */
async function createOutgoing(
  actor: SessionUser,
  input: { type: "OUT"; reason: OutReason; items: { productId: string; quantity: number }[] },
  requestHash: string,
  idempotencyKey: string,
) {
  await assertProductsUsable(input.items);

  const { transaction } = await saveTransaction(actor, idempotencyKey, async (client) => {
    const productIds = [...new Set(input.items.map((item) => item.productId))];
    await lockBatches(client, productIds);

    const rows: {
      productId: string;
      batchId: string;
      batchCode: string;
      expiryDate: Date | null;
      quantity: Prisma.Decimal;
    }[] = [];

    for (const item of input.items) {
      const allocation = await allocateFefo(client, item.productId, new Prisma.Decimal(item.quantity), input.reason);
      for (const { batch, take } of allocation) {
        await client.stockBatch.update({
          where: { id: batch.id },
          data: { reservedQuantity: { increment: take } },
        });
        rows.push({
          productId: item.productId,
          batchId: batch.id,
          batchCode: batch.batchCode,
          expiryDate: batch.expiryDate,
          quantity: take,
        });
      }
    }

    return client.transaction.create({
      data: {
        type: "OUT",
        createdById: actor.id,
        idempotencyKey,
        requestHash,
        items: {
          create: rows.map((row) => ({
            productId: row.productId,
            batchId: row.batchId,
            batchCode: row.batchCode,
            expiryDate: row.expiryDate,
            quantity: row.quantity.toString(),
            direction: "DECREASE",
            reason: input.reason,
          })),
        },
      },
      include: transactionInclude,
    });
  });

  await writeAudit(actor, "transaction.create", "transaction", transaction.id, null, {
    type: transaction.type,
    status: transaction.status,
    reason: input.reason,
    itemCount: transaction.items.length,
  });

  return { transaction, existed: false };
}

/**
 * Pengajuan koreksi stok (PRD F08): satu batch, arah tambah atau kurang, alasan wajib.
 * Koreksi kurang membooking stok seperti barang keluar.
 */
async function createAdjustment(
  actor: SessionUser,
  input: {
    type: "ADJUSTMENT";
    reason: string;
    items: { productId: string; batchId: string; quantity: number; direction: "INCREASE" | "DECREASE" }[];
  },
  requestHash: string,
  idempotencyKey: string,
) {
  if (actor.role === "STAFF") {
    throw new ApiError(403, "FORBIDDEN", "Hanya Owner dan Admin yang boleh mengajukan koreksi stok.");
  }
  await assertProductsUsable(input.items);

  const { transaction } = await saveTransaction(actor, idempotencyKey, async (client) => {
    const productIds = [...new Set(input.items.map((item) => item.productId))];
    await lockBatches(client, productIds);

    const rows: {
      productId: string;
      batchId: string;
      batchCode: string;
      quantity: number;
      direction: "INCREASE" | "DECREASE";
    }[] = [];

    for (const item of input.items) {
      const batch = await client.stockBatch.findUnique({ where: { id: item.batchId } });
      if (!batch || batch.productId !== item.productId) {
        throw new ApiError(400, "VALIDATION_ERROR", "Batch tidak sesuai dengan barang yang dipilih.");
      }
      if (item.direction === "DECREASE") {
        const available = batch.quantity.minus(batch.reservedQuantity);
        if (available.lt(item.quantity)) {
          throw new ApiError(
            409,
            "INSUFFICIENT_STOCK",
            `Stok tersedia pada batch ${batch.batchCode} kurang dari ${item.quantity}.`,
          );
        }
        await client.stockBatch.update({
          where: { id: batch.id },
          data: { reservedQuantity: { increment: new Prisma.Decimal(item.quantity) } },
        });
      }
      rows.push({
        productId: item.productId,
        batchId: batch.id,
        batchCode: batch.batchCode,
        quantity: item.quantity,
        direction: item.direction,
      });
    }

    return client.transaction.create({
      data: {
        type: "ADJUSTMENT",
        createdById: actor.id,
        idempotencyKey,
        requestHash,
        items: {
          create: rows.map((row) => ({
            productId: row.productId,
            batchId: row.batchId,
            batchCode: row.batchCode,
            quantity: row.quantity.toString(),
            direction: row.direction,
            reason: input.reason,
          })),
        },
      },
      include: transactionInclude,
    });
  });

  await writeAudit(actor, "transaction.create", "transaction", transaction.id, null, {
    type: transaction.type,
    status: transaction.status,
    reason: input.reason,
    itemCount: transaction.items.length,
  });

  return { transaction, existed: false };
}

/** Saran batch FEFO untuk satu barang (PRD F07, endpoint suggest-batches). */
export async function suggestBatches(rawInput: z.infer<typeof suggestBatchesSchema>) {
  const product = await db.product.findUnique({
    where: { id: rawInput.productId },
    select: { id: true, sku: true, name: true, unit: { select: { name: true } } },
  });
  if (!product) throw new ApiError(404, "NOT_FOUND", "Barang tidak ditemukan.");

  const batches = await db.stockBatch.findMany({ where: { productId: product.id } });
  const usable = batches
    .filter((batch) => batchAvailable(batch).gt(0) && canUseBatch(batch, rawInput.reason ?? null))
    .sort(sortFefo);

  let remaining = new Prisma.Decimal(rawInput.quantity);
  const suggestions: {
    batchId: string;
    batchCode: string;
    expiryDate: Date | null;
    isExpired: boolean;
    availableQuantity: number;
    quantity: number;
  }[] = [];

  for (const batch of usable) {
    if (remaining.lte(0)) break;
    const take = Prisma.Decimal.min(remaining, batchAvailable(batch));
    suggestions.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      expiryDate: batch.expiryDate,
      isExpired: isExpired(batch.expiryDate),
      availableQuantity: batchAvailable(batch).toNumber(),
      quantity: take.toNumber(),
    });
    remaining = remaining.minus(take);
  }

  return {
    product,
    totalAvailable: usable.reduce((sum, batch) => sum.plus(batchAvailable(batch)), new Prisma.Decimal(0)).toNumber(),
    sufficient: remaining.lte(0),
    missingQuantity: remaining.gt(0) ? remaining.toNumber() : 0,
    batches: suggestions,
  };
}

/* ------------------------------ Keputusan ------------------------------ */

export async function approveTransaction(actor: SessionUser, id: string) {
  const current = await db.transaction.findUnique({
    where: { id },
    include: { items: true, createdBy: { select: { role: true } } },
  });
  if (!current) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");
  if (current.status !== "PENDING") {
    throw new ApiError(409, "NOT_PENDING", "Pengajuan ini sudah diputuskan.");
  }
  assertCanDecide(actor, { createdById: current.createdById, createdBy: current.createdBy });

  const transaction = await db.$transaction(async (client) => {
    try {
      if (current.type === "IN") {
        await applyIncomingItems(client, current.items);
      } else if (current.type === "OUT") {
        const reason = (current.items[0]?.reason ?? null) as OutReason | null;
        await applyOutgoingItems(client, current.items, reason);
      } else if (current.type === "ADJUSTMENT") {
        await applyAdjustmentItems(client, current.items);
      }

      const updated = await client.transaction.update({
        where: { id },
        data: { status: "APPROVED", approvedById: actor.id, decidedAt: new Date() },
        include: transactionInclude,
      });

      await client.auditLog.create({
        data: {
          userId: actor.id,
          action: "transaction.approve",
          entity: "transaction",
          entityId: id,
          before: { status: "PENDING" } as Prisma.InputJsonValue,
          // Persetujuan atas pengajuan sendiri (hanya Owner) ditandai di audit log (PRD bagian 5).
          after: {
            status: "APPROVED",
            selfApproved: actor.id === current.createdById,
          } as Prisma.InputJsonValue,
        },
      });

      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError(409, "BATCH_CONFLICT", "Batch dengan kode itu sedang dipakai pengajuan lain.");
      }
      throw error;
    }
  });

  return serializeTransaction(transaction);
}

export async function rejectTransaction(actor: SessionUser, id: string, rawReason: unknown) {
  const { reason } = reasonSchema.parse(rawReason);
  const current = await db.transaction.findUnique({
    where: { id },
    include: { createdBy: { select: { role: true } }, items: true },
  });
  if (!current) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");
  if (current.status !== "PENDING") {
    throw new ApiError(409, "NOT_PENDING", "Pengajuan ini sudah diputuskan.");
  }
  assertCanDecide(actor, { createdById: current.createdById, createdBy: current.createdBy });

  const transaction = await db.$transaction(async (client) => {
    // Penolakan melepas booking tanpa mengubah stok (PRD bagian 5).
    await releaseBookings(client, current.items);

    const updated = await client.transaction.update({
      where: { id },
      data: { status: "REJECTED", approvedById: actor.id, rejectionReason: reason, decidedAt: new Date() },
      include: transactionInclude,
    });

    await client.auditLog.create({
      data: {
        userId: actor.id,
        action: "transaction.reject",
        entity: "transaction",
        entityId: id,
        before: { status: "PENDING" } as Prisma.InputJsonValue,
        after: { status: "REJECTED", reason } as Prisma.InputJsonValue,
      },
    });

    return updated;
  });

  return serializeTransaction(transaction);
}

export async function cancelTransaction(actor: SessionUser, id: string, rawReason: unknown) {
  const { reason } = cancelSchema.parse(rawReason ?? {});
  const current = await db.transaction.findUnique({
    where: { id },
    include: { createdBy: { select: { id: true, name: true, role: true } }, items: true },
  });
  if (!current) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");
  if (current.status !== "PENDING") {
    throw new ApiError(409, "NOT_PENDING", "Pengajuan ini sudah diputuskan.");
  }

  const isCreator = current.createdById === actor.id;
  const isOwner = actor.role === "OWNER";

  if (!isCreator && !isOwner) {
    throw new ApiError(403, "FORBIDDEN", "Hanya pembuat pengajuan atau Owner yang boleh membatalkan.");
  }
  if (isOwner && !isCreator && !reason) {
    throw new ApiError(400, "VALIDATION_ERROR", "Pembatalan paksa wajib disertai alasan.");
  }

  const transaction = await db.$transaction(async (client) => {
    // Pembatalan melepas booking tanpa mengubah stok (PRD bagian 5).
    await releaseBookings(client, current.items);

    const updated = await client.transaction.update({
      where: { id },
      data: { status: "CANCELLED", cancelReason: reason ?? null, decidedAt: new Date() },
      include: transactionInclude,
    });

    await client.auditLog.create({
      data: {
        userId: actor.id,
        action: "transaction.cancel",
        entity: "transaction",
        entityId: id,
        before: { status: "PENDING" } as Prisma.InputJsonValue,
        after: { status: "CANCELLED", reason, forced: !isCreator } as Prisma.InputJsonValue,
      },
    });

    return updated;
  });

  return serializeTransaction(transaction);
}

/* ------------------------------ Stok awal ------------------------------ */

export async function createOpening(actor: SessionUser, rawInput: unknown) {
  if (actor.role !== "OWNER") {
    throw new ApiError(403, "FORBIDDEN", "Hanya Owner yang boleh membuat stok awal.");
  }

  const input = openingCreateSchema.parse(rawInput);
  const items = toParsedItems(input.items);
  await assertItemsValid(items, input.supplierId ?? null);

  // Stok awal hanya untuk barang yang belum punya transaksi PENDING atau APPROVED.
  const productIds = [...new Set(items.map((item) => item.productId))];
  const blocking = await db.transactionItem.findMany({
    where: {
      productId: { in: productIds },
      transaction: { status: { in: ["PENDING", "APPROVED"] } },
    },
    select: { product: { select: { name: true } } },
  });
  if (blocking.length > 0) {
    const names = [...new Set(blocking.map((item) => item.product.name))].join(", ");
    throw new ApiError(
      409,
      "PRODUCT_HAS_TRANSACTION",
      `Stok awal tidak bisa dibuat, barang ini sudah punya transaksi: ${names}.`,
    );
  }

  const transaction = await db.$transaction(async (client) => {
    const created = await client.transaction.create({
      data: {
        type: "OPENING",
        status: "APPROVED",
        supplierId: input.supplierId ?? null,
        createdById: actor.id,
        approvedById: actor.id,
        decidedAt: new Date(),
        idempotencyKey: `opening-${crypto.randomUUID()}`,
        requestHash: hashRequest(canonicalJson(input)),
        items: {
          create: items.map((item) => ({
            productId: item.productId,
            batchCode: item.batchCode,
            expiryDate: item.expiryDate,
            quantity: item.quantity.toString(),
            direction: "INCREASE",
            purchasePrice: item.purchasePrice === null ? null : item.purchasePrice.toString(),
          })),
        },
      },
      include: transactionInclude,
    });

    await applyIncomingItems(client, created.items);

    const updated = await client.transaction.findUniqueOrThrow({
      where: { id: created.id },
      include: transactionInclude,
    });

    await client.auditLog.create({
      data: {
        userId: actor.id,
        action: "transaction.opening",
        entity: "transaction",
        entityId: created.id,
        before: Prisma.DbNull,
        after: { type: "OPENING", status: "APPROVED", itemCount: items.length } as Prisma.InputJsonValue,
      },
    });

    return updated;
  });

  return serializeTransaction(transaction);
}

/* --------------------------- Daftar & detail --------------------------- */

export async function listTransactions(
  actor: SessionUser,
  params: z.infer<typeof transactionListSchema>,
) {
  const where: Prisma.TransactionWhereInput = {};
  // Ringkasan memakai cakupan peran saja, bukan filter tampilan.
  const scope: Prisma.TransactionWhereInput = {};
  // Staff hanya melihat miliknya sendiri.
  if (actor.role === "STAFF") {
    scope.createdById = actor.id;
    where.createdById = actor.id;
  }

  if (params.type) where.type = params.type;

  const types = parseTransactionTypes(params.types);
  if (types && types.length > 0) where.type = { in: types };
  if (params.status) where.status = params.status;

  if (params.search) {
    const teks = params.search.trim();
    // Kode TRX hanya memuat awalan id, jadi pencarian kode hanya jalan bila id penuh ditulis.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teks);
    where.OR = [
      { items: { some: { product: { name: { contains: teks, mode: "insensitive" } } } } },
      { items: { some: { product: { sku: { contains: teks, mode: "insensitive" } } } } },
      ...(isUuid ? [{ id: { equals: teks } }] : []),
    ];
  }

  const [total, transactions, bulanIni, pending, booking, pendingTerlama] = await Promise.all([
    db.transaction.count({ where }),
    db.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: transactionInclude,
    }),
    db.transaction.groupBy({
      by: ["type", "status"],
      where: { ...scope, createdAt: { gte: awalBulanWib() } },
      _count: { _all: true },
    }),
    db.transaction.groupBy({
      by: ["type"],
      where: { ...scope, status: "PENDING" },
      _count: { _all: true },
    }),
    db.stockBatch.aggregate({ _sum: { reservedQuantity: true } }),
    db.transaction.findFirst({
      where: { ...scope, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: transactionInclude,
    }),
  ]);

  const hitungBulan = (type: string, status: string) =>
    bulanIni.find((row) => row.type === type && row.status === status)?._count._all ?? 0;
  const hitungPending = (type: string) =>
    pending.find((row) => row.type === type)?._count._all ?? 0;

  const totalMasuk = hitungBulan("IN", "APPROVED");
  const totalKeluar = hitungBulan("OUT", "APPROVED");
  const totalKoreksi = hitungBulan("ADJUSTMENT", "APPROVED") + hitungBulan("OPENING", "APPROVED");
  const totalBulanIni = bulanIni.reduce((sum, row) => sum + row._count._all, 0);
  const disetujui = bulanIni
    .filter((row) => row.status === "APPROVED")
    .reduce((sum, row) => sum + row._count._all, 0);

  return {
    data: transactions.map(serializeTransaction),
    meta: { page: params.page, pageSize: params.pageSize, total },
    summary: {
      totalBulanIni,
      masuk: totalMasuk,
      keluar: totalKeluar,
      koreksi: totalKoreksi,
      disetujui,
      persenDisetujui: totalBulanIni === 0 ? 0 : Math.round((disetujui / totalBulanIni) * 100),
      menunggu: pending.reduce((sum, row) => sum + row._count._all, 0),
      menungguMasuk: hitungPending("IN"),
      menungguKeluar: hitungPending("OUT"),
      menungguKoreksi: hitungPending("ADJUSTMENT") + hitungPending("OPENING"),
      ditolakBatal:
        hitungBulan("IN", "REJECTED") + hitungBulan("IN", "CANCELLED") +
        hitungBulan("OUT", "REJECTED") + hitungBulan("OUT", "CANCELLED") +
        hitungBulan("ADJUSTMENT", "REJECTED") + hitungBulan("ADJUSTMENT", "CANCELLED") +
        hitungBulan("OPENING", "REJECTED") + hitungBulan("OPENING", "CANCELLED"),
      stokDibooking: booking._sum.reservedQuantity?.toNumber() ?? 0,
      pendingTerlama: pendingTerlama
        ? {
            id: pendingTerlama.id,
            code: kodeTransaksi(pendingTerlama.id),
            type: pendingTerlama.type,
            requesterName: pendingTerlama.createdBy.name,
            createdAt: pendingTerlama.createdAt,
            item: pendingTerlama.items[0]
              ? {
                  name: pendingTerlama.items[0].product.name,
                  quantity: pendingTerlama.items[0].quantity.toNumber(),
                  unit: pendingTerlama.items[0].product.unit.name,
                }
              : null,
          }
        : null,
    },
  };
}

/** Awal bulan berjalan dalam zona WIB (sebagai midnight UTC). */
function awalBulanWib(): Date {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1));
}

export async function getTransaction(actor: SessionUser, id: string) {
  const transaction = await db.transaction.findUnique({ where: { id }, include: transactionInclude });
  if (!transaction) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");

  if (actor.role === "STAFF" && transaction.createdById !== actor.id) {
    throw new ApiError(403, "FORBIDDEN", "Anda hanya bisa melihat pengajuan milik sendiri.");
  }

  return serializeTransaction(transaction);
}

/**
 * Batalkan pengajuan PENDING yang lewat 7 hari dan lepas bookingnya
 * (PRD bagian 5). Dipanggil Vercel Cron lewat `GET /cron/expire-pending`.
 */
export async function expirePendingTransactions(days = 7) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const stale = await db.transaction.findMany({
    where: { status: "PENDING", createdAt: { lt: cutoff } },
    include: { items: true },
  });

  const cancelled: string[] = [];
  for (const transaction of stale) {
    await db.$transaction(async (client) => {
      await releaseBookings(client, transaction.items);

      await client.transaction.update({
        where: { id: transaction.id },
        data: {
          status: "CANCELLED",
          cancelReason: `Kedaluwarsa otomatis setelah ${days} hari.`,
          decidedAt: new Date(),
        },
      });

      await client.auditLog.create({
        data: {
          // Audit log menempel pada user, jadi memakai pembuat pengajuan.
          userId: transaction.createdById,
          action: "transaction.auto_cancel",
          entity: "transaction",
          entityId: transaction.id,
          before: { status: "PENDING" } as Prisma.InputJsonValue,
          after: { status: "CANCELLED", reason: `Lewat ${days} hari` } as Prisma.InputJsonValue,
        },
      });
    });

    cancelled.push(transaction.id);
  }

  return { cancelled: cancelled.length, ids: cancelled };
}
