import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, assertSameOrigin, errorResponse } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  MAX_LOGIN_FAILURES,
  checkLoginLock,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/login-lock";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Format email tidak valid.")),
  password: z.string().min(1, "Password wajib diisi."),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = bodySchema.parse(await request.json());
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

    const lock = await checkLoginLock(body.email);
    if (lock.locked) {
      throw new ApiError(429, "LOCKED_OUT", "Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.", {
        lockedUntil: lock.until,
      });
    }

    // Akun nonaktif ditolak sebelum menyentuh Supabase, jadi tidak pernah ada sesi aktif.
    const existing = await db.user.findUnique({ where: { email: body.email } });
    if (existing && !existing.isActive) {
      throw new ApiError(403, "ACCOUNT_INACTIVE", "Akun ini dinonaktifkan. Hubungi Owner toko.");
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: body.email,
      password: body.password,
    });

    if (error || !data.user) {
      const failure = await recordLoginFailure(body.email, ip);
      if (failure.locked) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password salah. Akun terkunci 15 menit.", {
          lockedUntil: failure.until,
        });
      }
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password salah.", {
        remainingAttempts: Math.max(0, MAX_LOGIN_FAILURES - failure.failedCount),
      });
    }

    const row = await db.user.findUnique({ where: { id: data.user.id } });
    if (!row) {
      await supabase.auth.signOut();
      throw new ApiError(403, "NOT_REGISTERED", "Akun ini tidak terdaftar di aplikasi.");
    }
    if (!row.isActive) {
      await supabase.auth.signOut();
      throw new ApiError(403, "ACCOUNT_INACTIVE", "Akun ini dinonaktifkan. Hubungi Owner toko.");
    }

    await clearLoginFailures(body.email);

    return NextResponse.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        isActive: row.isActive,
        mustChangePassword: row.mustChangePassword,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
