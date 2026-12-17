import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

/** Error yang sudah dipetakan ke status HTTP + kode error seragam PRD bagian 7. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Cek Origin untuk mencegah CSRF (PRD bagian 9).
 * Browser selalu mengirim Origin untuk POST lintas situs; cookie sesi juga SameSite=Lax.
 * Klien non-browser (curl/Postman) tidak mengirim Origin, jadi lolos.
 */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;

  if (new URL(origin).host !== new URL(request.url).host) {
    throw new ApiError(403, "INVALID_ORIGIN", "Permintaan ditolak karena asal permintaan tidak sesuai.");
  }
}

export function errorResponse(error: unknown) {
  // Error internal Next.js (mis. pembatalan prerender) harus diteruskan ke framework.
  unstable_rethrow(error);

  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details ?? null } },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Data yang dikirim tidak valid.",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }

  console.error(error);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "Terjadi kesalahan di server.", details: null } },
    { status: 500 },
  );
}
