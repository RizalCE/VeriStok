import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertCanManageMaster, getProduct, productPatchSchema, updateProduct } from "@/lib/master";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await context.params;

    return NextResponse.json({ product: await getProduct(id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const { id } = await context.params;
    const patch = productPatchSchema.parse(await request.json());
    const product = await updateProduct(actor, id, patch);

    return NextResponse.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}
