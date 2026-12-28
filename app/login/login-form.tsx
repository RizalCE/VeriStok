"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { fieldInvalidLogin, kelasInputValidasi, type FieldLogin } from "@/lib/validasi-login";

type LoginResponse = {
  user: { mustChangePassword: boolean };
};

/** Langkah layar "Lupa kata sandi" sesuai desain 01a Login (LoginWaveV3Forgot). */
const LANGKAH_LUPA = [
  {
    urutan: "1",
    judul: "Hubungi Owner",
    keterangan:
      "Beri tahu Owner secara langsung atau lewat kontak tim bahwa Anda lupa kata sandi.",
  },
  {
    urutan: "2",
    judul: "Dapatkan Sandi Sementara",
    keterangan:
      "Setelah identitas dipastikan, Owner akan membuatkan sandi sementara untuk akun Anda.",
  },
  {
    urutan: "3",
    judul: "Masuk & Ganti Sandi",
    keterangan:
      "Login dengan sandi sementara tersebut, lalu segera buat kata sandi baru Anda sendiri.",
  },
];

export default function LoginForm({ sesiBerakhir = false }: { sesiBerakhir?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<FieldLogin>(null);
  const [loading, setLoading] = useState(false);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [mode, setMode] = useState<"masuk" | "lupa">("masuk");
  const [gagal, setGagal] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setInvalid(null);

    try {
      const result = await apiFetch<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push(result.user.mustChangePassword ? "/ganti-password" : "/dashboard");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Terjadi kesalahan.");
      setInvalid(fieldInvalidLogin(caught));
      setGagal(true);
      setLoading(false);
    }
  }

  /** Mengetik ulang menutupi penandaan field yang salah. */
  function ubahEmail(value: string) {
    setEmail(value);
    setError(null);
    setInvalid(null);
    setGagal(false);
  }

  function ubahPassword(value: string) {
    setPassword(value);
    setError(null);
    setInvalid(null);
    setGagal(false);
  }

  /** Input didesain meredup dan tidak bisa diklik ulang saat proses login berjalan. */
  function kelasInput(invalidField: boolean, paddingKanan = "pr-4") {
    return `${kelasInputValidasi(invalidField, paddingKanan)} disabled:bg-surface/80 disabled:text-on-surface/75 disabled:cursor-not-allowed`;
  }

  return (
    <main className="relative grid min-h-dvh grid-cols-1 overflow-hidden bg-background text-on-background lg:grid-cols-12">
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

        <div className="mx-auto my-auto flex max-w-md flex-col items-center gap-6 text-center">
          <Image
            src="/ilustrasi-gudang.jpg"
            alt="Ilustrasi manajemen stok gudang VeriStok"
            width={384}
            height={288}
            loading="eager"
            fetchPriority="high"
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
      <section className="flex flex-col items-center justify-center bg-sidebar p-8 text-on-sidebar sm:p-12 lg:col-span-6 lg:p-16">
        {mode === "lupa" ? (
          <div className="flex w-full max-w-md flex-col gap-8">
            <button
              type="button"
              onClick={() => setMode("masuk")}
              className="inline-flex w-fit items-center gap-2 font-label text-label-md text-sand transition-colors duration-state-change hover:text-on-sidebar"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Kembali ke Masuk
            </button>

            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-headline-lg text-on-sidebar">Atur Ulang Kata Sandi</h2>
              <p className="font-body text-body-md text-pretty text-sidebar-muted">
                Demi keamanan akun gudang, reset kata sandi hanya dilakukan langsung oleh Owner.
              </p>
            </div>

            <ol className="flex flex-col gap-4 rounded-md border border-accent/30 bg-sidebar-hover p-5 text-on-sidebar">
              {LANGKAH_LUPA.map((langkah) => (
                <li key={langkah.urutan} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-mono-sm text-on-accent">
                    {langkah.urutan}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-md text-on-sidebar">{langkah.judul}</span>
                    <span className="font-body text-body-sm text-pretty text-sidebar-muted">
                      {langkah.keterangan}
                    </span>
                  </div>
                </li>
              ))}
            </ol>

            <button
              type="button"
              onClick={() => setMode("masuk")}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 font-label text-label-lg text-on-accent transition-colors duration-state-change hover:bg-primary hover:text-on-primary"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Kembali ke Halaman Masuk
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-md flex-col gap-8">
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
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-md">Gagal masuk ke akun</span>
                  <span className="font-body text-body-sm">
                    {error || "Email atau kata sandi tidak sesuai. Periksa kembali data Anda."}
                  </span>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate aria-busy={loading}>
              <div className="flex flex-col gap-2">
                <label htmlFor="email" className="font-label text-label-md text-on-sidebar">
                  Alamat Email
                </label>
                <div className="relative flex items-center">
                  <Mail
                    className={`pointer-events-none absolute left-3.5 size-4 ${
                      invalid === "email" || invalid === "both" ? "text-danger" : "text-secondary-text"
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    required
                    disabled={loading}
                    placeholder="nama@perusahaan.id"
                    value={email}
                    onChange={(event) => ubahEmail(event.target.value)}
                    aria-invalid={invalid === "email" || invalid === "both"}
                    className={kelasInput(invalid === "email" || invalid === "both")}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="password" className="font-label text-label-md text-on-sidebar">
                    Kata Sandi
                  </label>
                  {loading ? (
                    <span className="font-label text-label-sm cursor-not-allowed text-sidebar-muted">
                      Lupa kata sandi?
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMode("lupa")}
                      className="font-label text-label-sm text-sand transition-colors duration-state-change hover:text-on-sidebar"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <Lock
                    className={`pointer-events-none absolute left-3.5 size-4 ${
                      invalid === "password" || invalid === "both" ? "text-danger" : "text-secondary-text"
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    name="password"
                    type={lihatSandi ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    disabled={loading}
                    placeholder="Masukkan kata sandi"
                    value={password}
                    onChange={(event) => ubahPassword(event.target.value)}
                    aria-invalid={invalid === "password" || invalid === "both"}
                    className={kelasInput(invalid === "password" || invalid === "both", "pr-12")}
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setLihatSandi((value) => !value)}
                    aria-label={lihatSandi ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:text-on-surface disabled:cursor-not-allowed disabled:text-secondary-text/60 disabled:hover:text-secondary-text/60"
                  >
                    {lihatSandi ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-accent px-5 py-3 font-label text-label-lg text-on-accent transition-colors duration-state-change hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-75"
              >
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Memverifikasi akun...
                  </>
                ) : (
                  <>
                    {gagal ? "Coba Masuk Lagi" : "Masuk ke Dashboard"}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <p className="font-body text-body-sm text-pretty text-sidebar-muted">
              {loading
                ? "Sedang memeriksa akses gudang Anda. Mohon tunggu sebentar."
                : "Belum punya akun? Hubungi Owner gudang Anda."}
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
