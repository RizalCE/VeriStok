import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listBatches } from "@/lib/master";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await context.params;

    return NextResponse.json({ data: await listBatches(id) });
  } catch (error) {
    return errorResponse(error);
  }
}
