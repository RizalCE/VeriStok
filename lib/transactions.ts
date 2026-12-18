import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { Prisma } from "@/lib/generated/prisma/client";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/generated/prisma/enums";

/**
 * Barang masuk, persetujuan, dan stok awal (PRD F05, F06).
 *
 * Semua aturan di sini dipanggil dari Route Handler setelah `requireUser()`,
 * jadi bebas dari dependensi Supabase dan bisa diuji langsung terhadap database.
 *
 * Tahap 4 hanya menangani arah IN (barang masuk) dan OPENING (stok awal).
 * Barang keluar dan koreksi stok (F07, F08) datang di Tahap 5.
 */

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD.");

const itemSchema = z
  .object({
    productId: z.string().uuid("Barang tidak valid."),
    quantity: z
      .number()
      .positive("Jumlah harus lebih dari nol.")
      .max(999_999_999, "Jumlah terlalu besar.")
      .refine(
        (value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6,
        "Jumlah maksimal tiga digit desimal.",
      ),
    batchCode: z.string().trim().min(1, "Kode batch wajib diisi.").max(60),
    expiryDate: z.union([dateStringSchema, z.null()]).optional(),
    purchasePrice: z.number().min(0, "Harga beli tidak boleh negatif.").max(999_999_999).optional().nullable(),
  })
  .strict();

export const transactionCreateSchema = z
  .object({
    type: z.literal("IN", { message: "Tahap ini hanya menerima pengajuan barang masuk." }),
    supplierId: z.string().uuid("Supplier tidak valid."),
    items: z.array(itemSchema).min(1, "Minimal satu barang.").max(50, "Maksimal 50 item per transaksi."),
  })
  .strict();

export const openingCreateSchema = z
  .object({
    supplierId: z.string().uuid("Supplier tidak valid.").optional().nullable(),
    items: z.array(itemSchema).min(1, "Minimal satu barang.").max(50, "Maksimal 50 item per transaksi."),
  })
  .strict();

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
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
});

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
    items: transaction.items.map((item) => ({
      id: item.id,
      product: item.product,
      batchId: item.batchId,
      batchCode: item.batchCode,
      expiryDate: item.expiryDate,
      quantity: item.quantity.toNumber(),
      direction: item.direction,
      purchasePrice: item.purchasePrice?.toNumber() ?? null,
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

  const items = toParsedItems(input.items);
  await assertItemsValid(items, input.supplierId);

  let transaction;
  try {
    transaction = await db.transaction.create({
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
    });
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

  await writeAudit(actor, "transaction.create", "transaction", transaction.id, null, {
    type: transaction.type,
    status: transaction.status,
    supplierId: transaction.supplierId,
    itemCount: transaction.items.length,
  });

  return { transaction: serializeTransaction(transaction), existed: false };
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
      await applyIncomingItems(client, current.items);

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
          after: { status: "APPROVED" } as Prisma.InputJsonValue,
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
    include: { createdBy: { select: { role: true } } },
  });
  if (!current) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");
  if (current.status !== "PENDING") {
    throw new ApiError(409, "NOT_PENDING", "Pengajuan ini sudah diputuskan.");
  }
  assertCanDecide(actor, { createdById: current.createdById, createdBy: current.createdBy });

  const transaction = await db.$transaction(async (client) => {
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
    include: { createdBy: { select: { id: true, name: true, role: true } } },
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
  if (params.type) where.type = params.type;
  if (params.status) where.status = params.status;
  // Staff hanya melihat miliknya sendiri.
  if (actor.role === "STAFF") where.createdById = actor.id;

  const [total, transactions] = await Promise.all([
    db.transaction.count({ where }),
    db.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: transactionInclude,
    }),
  ]);

  return {
    data: transactions.map(serializeTransaction),
    meta: { page: params.page, pageSize: params.pageSize, total },
  };
}

export async function getTransaction(actor: SessionUser, id: string) {
  const transaction = await db.transaction.findUnique({ where: { id }, include: transactionInclude });
  if (!transaction) throw new ApiError(404, "NOT_FOUND", "Pengajuan tidak ditemukan.");

  if (actor.role === "STAFF" && transaction.createdById !== actor.id) {
    throw new ApiError(403, "FORBIDDEN", "Anda hanya bisa melihat pengajuan milik sendiri.");
  }

  return serializeTransaction(transaction);
}
