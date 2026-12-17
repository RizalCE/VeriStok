import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertCanManageMaster, categoryPatchSchema, updateCategory } from "@/lib/master";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const { id } = await context.params;
    const patch = categoryPatchSchema.parse(await request.json());
    const category = await updateCategory(actor, id, patch);

    return NextResponse.json({ category });
  } catch (error) {
    return errorResponse(error);
  }
}
