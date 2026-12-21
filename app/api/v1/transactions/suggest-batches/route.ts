import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { suggestBatches, suggestBatchesSchema } from "@/lib/transactions";

export async function GET(request: Request) {
  try {
    await requireUser();

    const url = new URL(request.url);
    const params = suggestBatchesSchema.parse({
      productId: url.searchParams.get("productId"),
      quantity: url.searchParams.get("quantity"),
      reason: url.searchParams.get("reason") ?? undefined,
    });

    return NextResponse.json(await suggestBatches(params));
  } catch (error) {
    return errorResponse(error);
  }
}
