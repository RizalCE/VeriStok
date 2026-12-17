import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertCanManageMaster, supplierPatchSchema, updateSupplier } from "@/lib/master";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const { id } = await context.params;
    const patch = supplierPatchSchema.parse(await request.json());
    const supplier = await updateSupplier(actor, id, patch);

    return NextResponse.json({ supplier });
  } catch (error) {
    return errorResponse(error);
  }
}
