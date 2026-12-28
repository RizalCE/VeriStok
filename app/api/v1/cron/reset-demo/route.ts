import { NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { db } from "@/lib/db";
import { demoModeAktif, hapusAkunPengunjung } from "@/lib/demo";
import { seedDemoData, seedUnits } from "@/lib/seed-demo";

/**
 * Vercel Cron: bersihkan data demo (PRD bagian 8).
 *
 * - Hanya jalan kalau DEMO_MODE=true, supaya tidak pernah menghapus data
 *   di environment yang bukan demo.
 * - Memakai CRON_SECRET, bukan cookie sesi.
 * - Menghapus akun buatan pengunjung (tabel users + Supabase Auth) lalu
 *   membuat ulang data demo.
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
    if (!demoModeAktif()) {
      throw new ApiError(
        403,
        "DEMO_MODE_OFF",
        "Reset data demo hanya jalan kalau DEMO_MODE=true di server.",
      );
    }

    const pengunjung = await hapusAkunPengunjung(db);
    await seedUnits(db);
    await seedDemoData(db);

    return NextResponse.json({ ok: true, akunPengunjungDihapus: pengunjung.email });
  } catch (error) {
    return errorResponse(error);
  }
}
