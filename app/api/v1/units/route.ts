import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listUnits } from "@/lib/master";

export async function GET() {
  try {
    await requireUser();

    return NextResponse.json({ data: await listUnits() });
  } catch (error) {
    return errorResponse(error);
  }
}
