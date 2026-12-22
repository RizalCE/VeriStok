import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getDashboard } from "@/lib/dashboard";

export async function GET() {
  try {
    const actor = await requireUser();
    return NextResponse.json(await getDashboard(actor));
  } catch (error) {
    return errorResponse(error);
  }
}
