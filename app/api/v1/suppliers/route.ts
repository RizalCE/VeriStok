import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import {
  assertCanManageMaster,
  createSupplier,
  listSuppliers,
  supplierCreateSchema,
} from "@/lib/master";

export async function GET() {
  try {
    await requireUser();

    return NextResponse.json({ data: await listSuppliers() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const body = supplierCreateSchema.parse(await request.json());
    const supplier = await createSupplier(actor, body);

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
