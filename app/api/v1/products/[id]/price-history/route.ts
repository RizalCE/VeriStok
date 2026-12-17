import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listPriceHistory } from "@/lib/master";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    // Harga beli hanya untuk Owner dan Admin (PRD 6.3).
    await requireUser({ roles: ["OWNER", "ADMIN"] });
    const { id } = await context.params;

    return NextResponse.json({ data: await listPriceHistory(id) });
  } catch (error) {
    return errorResponse(error);
  }
}
