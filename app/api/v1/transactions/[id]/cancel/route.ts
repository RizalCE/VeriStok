import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cancelTransaction } from "@/lib/transactions";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const transaction = await cancelTransaction(actor, id, body);

    return NextResponse.json({ transaction });
  } catch (error) {
    return errorResponse(error);
  }
}
