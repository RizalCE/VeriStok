/**
 * Pembacaan audit log (PRD F10). Hanya Owner yang boleh, dan log tidak pernah
 * bisa diubah atau dihapus (PRD bagian 10).
 */
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import type { SessionUser } from "@/lib/auth";

export function assertCanReadAuditLog(user: SessionUser) {
  if (user.role !== "OWNER") {
    throw new ApiError(403, "FORBIDDEN", "Hanya Owner yang dapat melihat audit log.");
  }
}

export type AuditLogFilter = {
  page: number;
  pageSize: number;
  action?: string;
  entity?: string;
  userId?: string;
};

export async function listAuditLogs(filter: AuditLogFilter) {
  const where = {
    // Aksi diketik bebas di UI, jadi cocok sebagian (case-insensitive), bukan persis.
    ...(filter.action ? { action: { contains: filter.action, mode: "insensitive" as const } } : {}),
    ...(filter.entity ? { entity: filter.entity } : {}),
    ...(filter.userId ? { userId: filter.userId } : {}),
  };

  const [data, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filter.page - 1) * filter.pageSize,
      take: filter.pageSize,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        before: true,
        after: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    }),
    db.auditLog.count({ where }),
  ]);

  return { data, meta: { page: filter.page, pageSize: filter.pageSize, total } };
}
