export type ApiErrorPayload = {
  code: string;
  message: string;
  details?: unknown;
};

export type ApiClientError = Error & { code?: string; details?: unknown };

/** Pemanggilan REST API dari browser. Melempar error dengan pesan dari server. */
export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });

  if (response.status === 401) {
    // Sesi berakhir: arahkan pengguna ke halaman login dengan penanda.
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.replace("/login?sesi=berakhir");
    }
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: ApiErrorPayload } | null;
    const error = new Error(body?.error?.message ?? "Terjadi kesalahan.") as ApiClientError;
    error.code = body?.error?.code;
    error.details = body?.error?.details;
    throw error;
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
