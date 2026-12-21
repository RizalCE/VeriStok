import { NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { expirePendingTransactions } from "@/lib/transactions";

/**
 * Vercel Cron: batalkan pengajuan PENDING yang lewat 7 hari (PRD bagian 5).
 * Endpoint ini memakai `CRON_SECRET`, bukan cookie sesi.
 */
export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      throw new ApiError(500, "CRON_NOT_CONFIGURED", "CRON_SECRET belum diatur di server.");
    }
    if (request.headers.get("authorization") !== `Bearer ${secret}`) {
      throw new ApiError(401, "UNAUTHORIZED", "Token cron tidak valid.");
    }

    return NextResponse.json(await expirePendingTransactions());
  } catch (error) {
    return errorResponse(error);
  }
}
