import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createTransaction, listTransactions, transactionListSchema } from "@/lib/transactions";

export async function GET(request: Request) {
  try {
    const actor = await requireUser();

    const url = new URL(request.url);
    const params = transactionListSchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      type: url.searchParams.get("type") ?? undefined,
      types: url.searchParams.get("types") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      search: url.searchParams.get("search") ?? undefined,
    });

    const result = await listTransactions(actor, params);

    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();

    const body = await request.json().catch(() => ({}));
    const result = await createTransaction(actor, body, request.headers.get("idempotency-key"));

    return NextResponse.json({ transaction: result.transaction }, { status: result.existed ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
