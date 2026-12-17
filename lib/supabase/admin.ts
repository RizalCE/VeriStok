import { createClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api";

/**
 * Client Supabase dengan service-role key: hanya untuk operasi admin
 * (membuat user, me-reset password). Jangan pernah dipakai di kode browser.
 */
export function createSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new ApiError(
      500,
      "SUPABASE_NOT_CONFIGURED",
      "SUPABASE_SERVICE_ROLE_KEY belum diisi. Isi di .env (dashboard Supabase > Project Settings > API).",
    );
  }

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
