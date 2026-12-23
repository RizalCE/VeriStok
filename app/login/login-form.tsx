"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Clock, Eye, EyeOff, KeyRound, Lock, Mail } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

type LoginResponse = {
  user: { mustChangePassword: boolean };
};

export default function LoginForm({ sesiBerakhir = false }: { sesiBerakhir?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [infoLupa, setInfoLupa] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const result = await apiFetch<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push(result.user.mustChangePassword ? "/ganti-password" : "/dashboard");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Terjadi kesalahan.");
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh grid grid-cols-1 bg-background text-on-background lg:grid-cols-12">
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
              Pantau Stok Gudang Lebih Akurat
            </h1>
            <p className="font-body text-body-md text-pretty text-secondary-text">
              Kelola barang masuk, keluar, dan opname dalam satu alur kerja yang rapi.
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
          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-lg text-on-sidebar">Masuk ke Akun</h2>
            <p className="font-body text-body-md text-pretty text-sidebar-muted">
              Gunakan akun email yang terdaftar oleh Owner gudang.
            </p>
          </div>

          {sesiBerakhir ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-md border border-warning-border bg-warning-soft p-3.5 text-on-warning-soft"
            >
              <Clock className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
              <span className="font-label text-label-md">Sesi Anda telah berakhir. Silakan masuk kembali.</span>
            </div>
          ) : null}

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
              <label htmlFor="email" className="font-label text-label-md text-on-sidebar">
                Alamat Email
              </label>
              <div className="relative flex items-center">
                <Mail className="pointer-events-none absolute left-3.5 size-4 text-secondary-text" aria-hidden="true" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="nama@perusahaan.id"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="min-h-[48px] w-full rounded-md border border-border bg-surface py-3 pr-4 pl-10 font-body text-body-md text-on-surface outline-none placeholder:text-secondary-text focus:border-accent focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="password" className="font-label text-label-md text-on-sidebar">
                  Kata Sandi
                </label>
                <button
                  type="button"
                  onClick={() => setInfoLupa((value) => !value)}
                  className="font-label text-label-sm text-sand transition-colors duration-state-change hover:text-on-sidebar"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3.5 size-4 text-secondary-text" aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={lihatSandi ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="min-h-[48px] w-full rounded-md border border-border bg-surface py-3 pr-12 pl-10 font-body text-body-md text-on-surface outline-none placeholder:text-secondary-text focus:border-accent focus:ring-2 focus:ring-accent"
                />
                <button
                  type="button"
                  onClick={() => setLihatSandi((value) => !value)}
                  aria-label={lihatSandi ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute right-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:text-on-surface"
                >
                  {lihatSandi ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {infoLupa ? (
              <div className="flex items-start gap-2.5 rounded-md border border-accent/40 bg-sidebar-hover p-3.5 text-on-sidebar">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-sand" aria-hidden="true" />
                <p className="font-body text-body-sm text-pretty text-sidebar-muted">
                  Hubungi Owner gudang untuk mendapatkan kata sandi sementara.
                </p>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 font-label text-label-lg text-on-accent transition-colors duration-state-change hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Memproses..." : "Masuk ke Dashboard"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </form>

          <p className="font-body text-body-sm text-pretty text-sidebar-muted">
            Belum punya akun? Hubungi Owner gudang Anda.
          </p>
        </div>
      </section>
    </main>
  );
}
