import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import {
  assertCanManageMaster,
  categoryCreateSchema,
  createCategory,
  listCategories,
} from "@/lib/master";

export async function GET() {
  try {
    await requireUser();

    return NextResponse.json({ data: await listCategories() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const body = categoryCreateSchema.parse(await request.json());
    const category = await createCategory(actor, body.name);

    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
