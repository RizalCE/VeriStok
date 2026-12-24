"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  fieldInvalidSandi,
  kelasInputValidasi,
  type FieldSandi,
} from "@/lib/validasi-login";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<FieldSandi>(null);
  const [loading, setLoading] = useState(false);
  const [lihatBaru, setLihatBaru] = useState(false);
  const [lihatKonfirmasi, setLihatKonfirmasi] = useState(false);

  /** Mengetik ulang menutupi penandaan field yang salah. */
  function ubahBaru(value: string) {
    setNewPassword(value);
    setError(null);
    setInvalid(null);
  }

  function ubahKonfirmasi(value: string) {
    setConfirmPassword(value);
    setError(null);
    setInvalid(null);
  }

  useEffect(() => {
    let ignore = false;
    apiFetch<{ user: { email: string } }>("/api/v1/me")
      .then((result) => {
        if (!ignore) setEmail(result.user.email);
      })
      .catch(() => {
        // Email hanya untuk keterangan; kegagalan pemuatan tidak menghalangi penggantian sandi.
      });
    return () => {
      ignore = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await apiFetch<void>("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      router.push("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Terjadi kesalahan.");
      setInvalid(fieldInvalidSandi(caught));
      setLoading(false);
    }
  }

  async function keluar() {
    setLoading(true);
    try {
      await apiFetch<void>("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Tetap keluar dari halaman walau server tidak merespons.
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="grid min-h-dvh grid-cols-1 bg-background text-on-background lg:grid-cols-12">
      {/* Panel kiri: branding krem + gelombang */}
      <section className="relative flex flex-col justify-between gap-10 bg-background p-8 sm:p-12 lg:col-span-6 lg:p-16 lg:pr-28">
        <header className="flex items-center gap-3">
          <Image
            src="/logo.svg"
            alt="Logo VeriStok"
            width={48}
            height={48}
            unoptimized
            className="size-12 shrink-0 rounded-md border border-border object-cover"
          />
          <span className="font-headline text-title-md text-on-background">VeriStok</span>
        </header>

        <div className="mx-auto flex max-w-md flex-col items-center gap-6 text-center">
          <Image
            src="/ilustrasi-gudang.jpg"
            alt="Ilustrasi manajemen stok gudang VeriStok"
            width={384}
            height={288}
            className="aspect-4/3 w-full max-w-sm rounded-lg object-cover"
          />
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-md text-balance text-on-background">
              Amankan Akun Sebelum Memulai
            </h1>
            <p className="font-body text-body-md text-pretty text-secondary-text">
              Ganti kata sandi sementara Anda dengan kata sandi pribadi untuk mengakses gudang.
            </p>
          </div>
        </div>

        <div>
          <span className="font-body text-label-sm text-secondary-text">Sistem Internal Gudang</span>
        </div>

        <svg
          className="pointer-events-none absolute top-0 -right-1 hidden h-full w-36 lg:block"
          viewBox="0 0 144 900"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path className="text-sand" fill="currentColor" d="M144,0 L144,900 L36,900 C-24,740 120,610 64,440 C8,270 116,140 36,0 Z" />
          <path className="text-accent/35" fill="currentColor" d="M144,0 L144,900 L58,900 C0,730 132,600 80,440 C28,280 126,150 58,0 Z" />
          <path className="text-sidebar" fill="currentColor" d="M144,0 L144,900 L82,900 C24,725 144,595 96,440 C48,285 138,155 82,0 Z" />
        </svg>
      </section>

      {/* Gelombang horizontal di ponsel */}
      <svg
        className="block h-10 w-full shrink-0 bg-background lg:hidden"
        viewBox="0 0 390 40"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className="text-sand" fill="currentColor" d="M0,18 C110,40 240,0 390,22 L390,40 L0,40 Z" />
        <path className="text-accent/35" fill="currentColor" d="M0,24 C115,44 250,6 390,28 L390,40 L0,40 Z" />
        <path className="text-sidebar" fill="currentColor" d="M0,29 C125,46 260,12 390,33 L390,40 L0,40 Z" />
      </svg>

      {/* Panel kanan: form gelap */}
      <section className="flex flex-col items-center justify-center bg-sidebar px-6 py-8 text-on-sidebar sm:px-12 lg:col-span-6 lg:p-16">
        <div className="flex w-full max-w-md flex-col gap-6">
          <div className="flex items-start gap-3 rounded-md border border-accent/40 bg-sidebar-hover p-4 text-on-sidebar">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-md">Kata Sandi Sementara Aktif</span>
              <p className="font-body text-body-sm text-sidebar-muted">
                Akun <strong className="text-on-sidebar">{email || "-"}</strong> wajib mengganti kata sandi sebelum
                mengakses halaman lain.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-lg text-on-sidebar">Buat Kata Sandi Baru</h2>
            <p className="font-body text-body-md text-pretty text-sidebar-muted">
              Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-md border border-danger-border bg-danger-soft p-3.5 text-on-danger-soft"
            >
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
              <span className="font-body text-body-sm">{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <label htmlFor="newPassword" className="font-label text-label-md text-on-sidebar">
                Kata Sandi Baru <span className="text-warning">*</span>
              </label>
              <div className="relative flex items-center">
                <Lock
                  className={`pointer-events-none absolute left-3.5 size-4 ${
                    invalid === "baru" ? "text-danger" : "text-secondary-text"
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="newPassword"
                  name="newPassword"
                  type={lihatBaru ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  placeholder="Minimal 8 karakter"
                  value={newPassword}
                  onChange={(event) => ubahBaru(event.target.value)}
                  aria-invalid={invalid === "baru"}
                  className={kelasInputValidasi(invalid === "baru")}
                />
                <button
                  type="button"
                  onClick={() => setLihatBaru((value) => !value)}
                  aria-label={lihatBaru ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"}
                  className="absolute right-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:text-on-surface"
                >
                  {lihatBaru ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="confirmPassword" className="font-label text-label-md text-on-sidebar">
                Konfirmasi Kata Sandi Baru <span className="text-warning">*</span>
              </label>
              <div className="relative flex items-center">
                <ShieldCheck
                  className={`pointer-events-none absolute left-3.5 size-4 ${
                    invalid === "konfirmasi" ? "text-danger" : "text-secondary-text"
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={lihatKonfirmasi ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  placeholder="Ulangi kata sandi baru"
                  value={confirmPassword}
                  onChange={(event) => ubahKonfirmasi(event.target.value)}
                  aria-invalid={invalid === "konfirmasi"}
                  className={kelasInputValidasi(invalid === "konfirmasi")}
                />
                <button
                  type="button"
                  onClick={() => setLihatKonfirmasi((value) => !value)}
                  aria-label={lihatKonfirmasi ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                  className="absolute right-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:text-on-surface"
                >
                  {lihatKonfirmasi ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 font-label text-label-lg text-on-accent transition-colors duration-state-change hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Memproses..." : "Simpan Kata Sandi & Masuk"}
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void keluar()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-sidebar-hover px-4 py-2.5 font-label text-label-md text-sidebar-muted transition-colors duration-state-change hover:bg-sidebar-hover hover:text-on-sidebar disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogOut className="size-4" aria-hidden="true" />
                Keluar dari Akun
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
