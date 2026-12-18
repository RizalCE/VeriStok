import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { rejectTransaction } from "@/lib/transactions";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser({ roles: ["OWNER", "ADMIN"] });

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const transaction = await rejectTransaction(actor, id, body);

    return NextResponse.json({ transaction });
  } catch (error) {
    return errorResponse(error);
  }
}
