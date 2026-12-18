"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api-client";

type Me = {
  user: { id: string; name: string; email: string; role: "OWNER" | "ADMIN" | "STAFF"; mustChangePassword: boolean };
};

const ROLE_LABEL: Record<string, string> = { OWNER: "Owner", ADMIN: "Admin", STAFF: "Staff" };

export default function Home() {
  const router = useRouter();
  const [me, setMe] = useState<Me["user"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Me>("/api/v1/me")
      .then((result) => setMe(result.user))
      .catch((caught: unknown) => {
        const message = caught instanceof Error ? caught.message : "Gagal memuat profil.";
        setError(message);
        if (message.toLowerCase().includes("ganti password")) router.push("/ganti-password");
      });
  }, [router]);

  async function logout() {
    await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-4 p-8">
      <h1 className="text-2xl font-semibold text-teal-dark">VeriStok</h1>

      {me ? (
        <div className="flex flex-col items-center gap-2">
          <p className="text-muted-foreground">
            Selamat datang, <span className="font-medium text-teal-dark">{me.name}</span>
          </p>
          <Badge variant="secondary">{ROLE_LABEL[me.role]}</Badge>
        </div>
      ) : (
        <p className="text-muted-foreground">{error ?? "Memuat..."}</p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button asChild variant="outline">
          <Link href="/barang">Barang</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/master">Master data</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/transaksi">Transaksi</Link>
        </Button>
        {me?.role === "OWNER" || me?.role === "ADMIN" ? (
          <Button asChild variant="outline">
            <Link href="/persetujuan">Persetujuan</Link>
          </Button>
        ) : null}
        {me?.role === "OWNER" ? (
          <Button asChild variant="outline">
            <Link href="/users">Kelola user</Link>
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/api/v1/health">Cek koneksi database</Link>
        </Button>
        {me ? (
          <Button variant="outline" onClick={() => void logout()}>
            Keluar
          </Button>
        ) : null}
      </div>

      <p className="max-w-md text-center text-xs text-muted-foreground">
        Dashboard lengkap dibangun pada Tahap 6. Halaman ini sementara untuk mencoba alur login.
      </p>
    </main>
  );
}
