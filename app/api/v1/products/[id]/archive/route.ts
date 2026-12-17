import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertCanManageMaster, archiveProduct } from "@/lib/master";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const { id } = await context.params;
    const product = await archiveProduct(actor, id);

    return NextResponse.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}
