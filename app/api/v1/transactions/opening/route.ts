import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createOpening } from "@/lib/transactions";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    // Stok awal hanya boleh dibuat Owner (PRD F06).
    const actor = await requireUser({ roles: ["OWNER"] });

    const body = await request.json().catch(() => ({}));
    const transaction = await createOpening(actor, body);

    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
