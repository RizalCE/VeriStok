import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertBolehDiubah } from "@/lib/users";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

const bodySchema = z.object({
  newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`),
  confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi."),
});

export async function POST(request: Request) {
  try {
    // Endpoint ini boleh dipakai walau password sementara belum diganti.
    assertSameOrigin(request);
    const user = await requireUser({ allowPasswordChange: true });
    const body = bodySchema.parse(await request.json());

    assertBolehDiubah(user.email);

    if (body.newPassword !== body.confirmPassword) {
      throw new ApiError(400, "PASSWORD_MISMATCH", "Konfirmasi password tidak sama dengan password baru.");
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser({ password: body.newPassword });

    if (error) {
      throw new ApiError(400, "AUTH_ERROR", `Gagal mengganti password: ${error.message}`);
    }

    await db.user.update({
      where: { id: user.id },
      // `passwordChangedAt` sengaja tidak diubah: field itu menandai waktu password
      // di-reset Owner, dan waktu itu sesi lama dicabut. Sesi user sendiri
      // harus tetap hidup setelah mengganti password.
      data: { mustChangePassword: false },
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
