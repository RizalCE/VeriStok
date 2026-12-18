import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import type { SessionUser } from "@/lib/auth";

/**
 * Catatan audit (PRD F10): siapa, aksi, kapan, nilai sebelum dan sesudah.
 * Nilai kosong disimpan sebagai null, bukan `{}`.
 */
export async function writeAudit(
  actor: SessionUser,
  action: string,
  entity: string,
  entityId: string | null,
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
