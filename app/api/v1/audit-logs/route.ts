import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { paginationSchema } from "@/lib/master";
import { assertCanReadAuditLog, listAuditLogs } from "@/lib/audit-log";

export async function GET(request: Request) {
  try {
    const actor = await requireUser();
    assertCanReadAuditLog(actor);

    const url = new URL(request.url);
    const { page, pageSize } = paginationSchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    const result = await listAuditLogs({
      page,
      pageSize,
      action: url.searchParams.get("action")?.trim() || undefined,
      entity: url.searchParams.get("entity")?.trim() || undefined,
      userId: url.searchParams.get("userId")?.trim() || undefined,
    });

    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
