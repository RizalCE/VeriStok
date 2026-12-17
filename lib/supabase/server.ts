import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { ApiError } from "@/lib/api";

/**
 * Client Supabase untuk server (Route Handler / Server Component).
 * Cookie sesi dikelola Supabase; setiap Route Handler memanggil ulang
 * session sehingga token access yang kedaluwarsa diperbarui otomatis.
 */
export async function createSupabaseServerClient() {
  // Hentikan prerender: route ini butuh request asli (cookie sesi).
  await connection();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new ApiError(
      500,
      "SUPABASE_NOT_CONFIGURED",
      "Konfigurasi Supabase belum lengkap. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di .env.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Dipanggil dari Server Component: cookie store hanya-baca, abaikan.
        }
      },
    },
  });
}
