import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTransaction } from "@/lib/transactions";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireUser();
    const { id } = await context.params;

    return NextResponse.json({ transaction: await getTransaction(actor, id) });
  } catch (error) {
    return errorResponse(error);
  }
}
