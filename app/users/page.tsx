"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

type Role = "OWNER" | "ADMIN" | "STAFF";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  lastSignInAt: string | null;
  isLastOwner: boolean;
};

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Admin Gudang",
  STAFF: "Staff Gudang",
};

/** Matriks hak akses sistem sesuai PRD bagian 3 (hanya-baca). */
const MATRIKS_IZIN: { hak: string; owner: boolean; admin: boolean; staff: boolean }[] = [
  {
    hak: "Kelola user, reset password & lihat Audit Log",
    owner: true,
    admin: false,
    staff: false,
  },
  { hak: "Setujui pengajuan transaksi Admin", owner: true, admin: false, staff: false },
  {
    hak: "Kelola barang, supplier & setujui pengajuan Staff",
    owner: true,
    admin: true,
    staff: false,
  },
  { hak: "Ajukan transaksi barang masuk & keluar", owner: true, admin: true, staff: true },
  { hak: "Ajukan koreksi stok", owner: true, admin: true, staff: false },
  { hak: "Input stok awal", owner: true, admin: false, staff: false },
];

function inisial(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Keterangan login terakhir dalam bahasa singkat, mis. "Login 2 jam lalu". */
function keteranganLogin(user: UserRow): string {
  if (!user.isActive) return "Akses login dicabut";
  if (!user.lastSignInAt) return "Belum login pertama kali";

  const selisih = Date.now() - new Date(user.lastSignInAt).getTime();
  const jam = Math.floor(selisih / 3_600_000);
  if (jam < 1) return "Baru saja login";
  if (jam < 24) return `Login ${jam} jam lalu`;
  const hari = Math.floor(jam / 24);
  if (hari === 1) return "Login kemarin";
  if (hari < 30) return `Login ${hari} hari lalu`;
  return `Login ${new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(user.lastSignInAt),
  )}`;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [roleFilter, setRoleFilter] = useState<"ALL" | Role>("ALL");
  const [search, setSearch] = useState("");
  const [matriksTerbuka, setMatriksTerbuka] = useState(false);

  // Laci slide-over: null berarti tertutup.
  const [laci, setLaci] = useState<null | { mode: "create" } | { mode: "kelola"; user: UserRow }>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleBaru, setRoleBaru] = useState<Role>("STAFF");
  const [roleKelola, setRoleKelola] = useState<Role>("STAFF");

  const [konfirmasiReset, setKonfirmasiReset] = useState<UserRow | null>(null);
  const [konfirmasiNonaktifkan, setKonfirmasiNonaktifkan] = useState<UserRow | null>(null);
  const [passwordSementara, setPasswordSementara] = useState<{ email: string; password: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ data: UserRow[] }>("/api/v1/users?pageSize=100");
      setUsers(result.data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat daftar user.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    apiFetch<{ data: UserRow[] }>("/api/v1/users?pageSize=100")
      .then((result) => {
        if (ignore) return;
        setUsers(result.data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat daftar user.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  function bukaBuat() {
    setError(null);
    setSukses(null);
    setLaci({ mode: "create" });
    setName("");
    setEmail("");
    setRoleBaru("STAFF");
  }

  function bukaKelola(user: UserRow) {
    setError(null);
    setSukses(null);
    setLaci({ mode: "kelola", user });
    setRoleKelola(user.role);
  }

  function tutupLaci() {
    setLaci(null);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSukses(null);

    try {
      const result = await apiFetch<{ user: UserRow; temporaryPassword: string }>("/api/v1/users", {
        method: "POST",
        body: JSON.stringify({ name, email, role: roleBaru }),
      });
      tutupLaci();
      setPasswordSementara({ email: result.user.email, password: result.temporaryPassword });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal membuat user.");
    } finally {
      setSaving(false);
    }
  }

  async function patchUser(id: string, patch: { role?: Role; isActive?: boolean }) {
    setSaving(true);
    setError(null);
    setSukses(null);
    try {
      await apiFetch(`/api/v1/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      setSukses("Perubahan disimpan.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengubah user.");
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function jalankanResetPassword(user: UserRow) {
    setSaving(true);
    setError(null);
    try {
      const result = await apiFetch<{ temporaryPassword: string }>(`/api/v1/users/${user.id}/reset-password`, {
        method: "POST",
      });
      setKonfirmasiReset(null);
      setPasswordSementara({ email: user.email, password: result.temporaryPassword });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal me-reset password.");
    } finally {
      setSaving(false);
    }
  }

  async function jalankanNonaktifkan(user: UserRow) {
    await patchUser(user.id, { isActive: !user.isActive });
    setKonfirmasiNonaktifkan(null);
  }

  const total = users.length;
  const aktif = users.filter((user) => user.isActive).length;
  const wajibGanti = users.filter((user) => user.mustChangePassword);
  const nonaktif = users.filter((user) => !user.isActive).length;
  const perRole = {
    OWNER: users.filter((user) => user.role === "OWNER").length,
    ADMIN: users.filter((user) => user.role === "ADMIN").length,
    STAFF: users.filter((user) => user.role === "STAFF").length,
  };

  const cari = search.trim().toLowerCase();
  const daftar = users.filter((user) => {
    if (roleFilter !== "ALL" && user.role !== roleFilter) return false;
    if (cari && !user.name.toLowerCase().includes(cari) && !user.email.toLowerCase().includes(cari)) return false;
    return true;
  });

  const persenAktif = total === 0 ? 0 : Math.round((aktif / total) * 100);

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}
      {sukses ? (
        <p role="status" className="rounded-md border border-success-border bg-success-soft px-3 py-2 text-on-success-soft">
          {sukses}
        </p>
      ) : null}

      {/* Ringkasan 4 KPI */}
      <section aria-label="Ringkasan Akun" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setRoleFilter("ALL")}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Total Akun</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-on-surface">{total}</span>
            <span className="block font-body text-label-sm text-muted-text">
              {perRole.OWNER} Owner · {perRole.ADMIN} Admin · {perRole.STAFF} Staff
            </span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Users className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter("ALL")}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Akun Aktif</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-success">{aktif}</span>
            <span className="block font-body text-label-sm text-muted-text">{persenAktif}% siap beroperasi</span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success">
            <UserCheck className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => wajibGanti[0] && bukaKelola(wajibGanti[0])}
          className="flex items-center justify-between gap-3 rounded-lg border border-warning-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-warning"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Wajib Ganti Sandi</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-on-warning-soft">
              {wajibGanti.length}
            </span>
            <span className="block truncate font-body text-label-sm text-muted-text">
              {wajibGanti[0]?.name ?? "Tidak ada"}
            </span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-on-warning-soft">
            <KeyRound className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => nonaktif > 0 && bukaKelola(users.find((user) => !user.isActive) ?? users[0])}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Nonaktif</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-plum">{nonaktif}</span>
            <span className="block font-body text-label-sm text-muted-text">Akses login dicabut</span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-plum">
            <UserX className="size-5" aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* Toolbar: filter role, cari, matriks izin */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter Role" className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ALL", label: `Semua (${total})` },
            { key: "OWNER", label: `Owner (${perRole.OWNER})` },
            { key: "ADMIN", label: `Admin (${perRole.ADMIN})` },
            { key: "STAFF", label: `Staff (${perRole.STAFF})` },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={roleFilter === item.key}
              onClick={() => setRoleFilter(item.key as "ALL" | Role)}
              className={`min-h-[40px] rounded-full px-4 font-label text-label-sm transition-colors ${
                roleFilter === item.key
                  ? "bg-sidebar text-on-sidebar"
                  : "border border-border bg-surface text-secondary-text hover:text-on-surface"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMatriksTerbuka((value) => !value)}
            aria-expanded={matriksTerbuka}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-border bg-surface px-3.5 font-label text-label-sm text-on-surface transition-colors duration-state-change hover:bg-surface-muted"
          >
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            {matriksTerbuka ? "Tutup Matriks" : "Matriks Izin"}
          </button>
          <div className="relative w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-secondary-text"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Cari nama atau email..."
              className="min-h-[40px] pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={bukaBuat}
            className="inline-flex min-h-[44px] items-center gap-2 rounded bg-primary px-4 font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover"
          >
            <UserPlus className="size-4" aria-hidden="true" />
            Tambah User
          </button>
        </div>
      </div>

      {/* Matriks hak akses (hanya-baca, dari PRD bagian 3) */}
      {matriksTerbuka ? (
        <section aria-label="Matriks Hak Akses" className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-surface-muted">
                <th scope="col" className="px-4 py-2.5 font-label text-label-sm font-semibold text-on-surface">
                  Hak Akses Sistem
                </th>
                <th scope="col" className="px-4 py-2.5 text-center font-label text-label-sm text-on-surface">
                  Owner
                </th>
                <th scope="col" className="px-4 py-2.5 text-center font-label text-label-sm text-on-surface">
                  Admin
                </th>
                <th scope="col" className="px-4 py-2.5 text-center font-label text-label-sm text-on-surface">
                  Staff
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {MATRIKS_IZIN.map((baris) => (
                <tr key={baris.hak}>
                  <td className="px-4 py-2 font-body text-body-sm text-on-surface">{baris.hak}</td>
                  {([baris.owner, baris.admin, baris.staff] as boolean[]).map((boleh, index) => (
                    <td
                      key={index}
                      className={`px-4 py-2 text-center font-label text-label-sm ${
                        boleh ? "text-success" : "text-secondary-text"
                      }`}
                    >
                      {boleh ? "Ya" : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {/* Kartu user */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="h-36 w-full animate-pulse rounded-lg bg-surface-muted" />
          ))}
        </div>
      ) : daftar.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center">
          <p className="font-body text-body-sm text-secondary-text">
            {search ? "Tidak ada user yang cocok dengan pencarian." : "Belum ada anggota tim lain."}
          </p>
        </div>
      ) : (
        <section aria-label="Daftar Kartu User" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {daftar.map((user) => {
            const kartuOwner = user.role === "OWNER";
            return (
              <button
                key={user.id}
                type="button"
                onClick={() => bukaKelola(user)}
                className={`flex flex-col justify-between gap-4 rounded-lg border p-5 text-left transition-colors duration-state-change ${
                  kartuOwner
                    ? "border-sidebar-hover bg-sidebar hover:border-accent"
                    : user.mustChangePassword
                      ? "border-warning-border bg-surface hover:border-warning"
                      : user.isActive
                        ? "border-border bg-surface hover:border-primary/60"
                        : "border-border bg-surface-muted opacity-85 hover:border-primary/60"
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex size-10 shrink-0 items-center justify-center rounded-full border font-label text-label-sm ${
                        kartuOwner
                          ? "border-white/15 bg-sidebar-hover text-on-sidebar"
                          : user.isActive
                            ? "border-border bg-primary-soft text-on-primary-soft"
                            : "border-border bg-surface text-secondary-text"
                      }`}
                    >
                      {inisial(user.name)}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block truncate font-headline text-title-md ${
                          kartuOwner ? "text-white" : user.isActive ? "text-on-surface" : "text-secondary-text"
                        }`}
                      >
                        {user.name}
                      </span>
                      <span
                        className={`block truncate font-mono text-mono-sm ${
                          kartuOwner ? "text-sidebar-muted" : "text-secondary-text"
                        }`}
                      >
                        {user.email}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                      !user.isActive
                        ? "bg-plum text-on-plum"
                        : user.mustChangePassword
                          ? "border border-warning-border bg-warning-soft text-on-warning-soft"
                          : "border border-success-border bg-success-soft text-on-success-soft"
                    }`}
                  >
                    {!user.isActive ? "Nonaktif" : user.mustChangePassword ? "Sandi Sementara" : "Aktif"}
                  </span>
                </span>

                <span className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-label text-label-sm ${
                      kartuOwner
                        ? "border border-white/15 bg-sidebar-hover text-on-sidebar"
                        : "border border-border bg-surface-muted text-secondary-text"
                    }`}
                  >
                    {ROLE_LABEL[user.role]}
                  </span>
                  <span
                    className={`font-body text-label-sm ${kartuOwner ? "text-sidebar-muted" : "text-muted-text"}`}
                  >
                    {keteranganLogin(user)}
                  </span>
                </span>

                <span
                  className={`flex items-center justify-between border-t pt-3 ${
                    kartuOwner ? "border-white/15" : "border-border"
                  }`}
                >
                  <span
                    className={`flex items-center gap-1 font-label text-label-sm ${
                      kartuOwner ? "text-sidebar-muted" : "text-secondary-text"
                    }`}
                  >
                    {user.isLastOwner ? <Lock className="size-3.5" aria-hidden="true" /> : null}
                    {user.isLastOwner
                      ? "Owner terakhir"
                      : user.isActive
                        ? user.role === "STAFF"
                          ? "Ajukan masuk & keluar"
                          : "Akses penuh gudang"
                        : "Akses login dicabut"}
                  </span>
                  <span
                    className={`font-label text-label-sm ${
                      kartuOwner ? "text-white" : user.isActive ? "text-primary" : "text-secondary-text"
                    }`}
                  >
                    Klik untuk kelola
                  </span>
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* Laci slide-over: tambah user dan kelola akun */}
      <Dialog open={laci !== null} onOpenChange={(open) => !open && tutupLaci()}>
        <DialogContent
          showCloseButton={false}
          className="left-auto right-0 top-0 flex max-h-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-[390px]"
        >
          <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-5">
            <div>
              <span className="font-label text-label-sm text-primary">
                {laci?.mode === "create" ? "Tambah User Baru" : "Detail Akun"}
              </span>
              <h2 className="font-headline text-title-md text-on-surface">
                {laci?.mode === "create" ? "Undang anggota tim baru" : (laci?.mode === "kelola" ? laci.user.name : "")}
              </h2>
            </div>
            <button
              type="button"
              onClick={tutupLaci}
              aria-label="Tutup panel"
              className="inline-flex size-9 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>

          {laci?.mode === "create" ? (
            <form onSubmit={handleCreate} className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-name">
                  Nama Lengkap <span className="text-danger">*</span>
                </Label>
                <Input id="user-name" required value={name} onChange={(event) => setName(event.target.value)} />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-email">
                  Email <span className="text-danger">*</span>
                </Label>
                <Input
                  id="user-email"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-role">
                  Role <span className="text-danger">*</span>
                </Label>
                <div className="flex flex-wrap gap-2">
                  {(["STAFF", "ADMIN", "OWNER"] as Role[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setRoleBaru(item)}
                      className={`min-h-[44px] rounded-full border px-4 font-label text-label-sm transition-colors ${
                        roleBaru === item
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-secondary-text hover:text-on-surface"
                      }`}
                    >
                      {ROLE_LABEL[item]}
                    </button>
                  ))}
                </div>
              </div>

              <p className="font-body text-label-sm text-secondary-text">
                Password sementara dibuat otomatis dan hanya ditampilkan sekali. Pengguna wajib menggantinya saat
                login pertama.
              </p>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] w-full rounded bg-primary font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Tambah User Baru"}
                </button>
                <button
                  type="button"
                  onClick={tutupLaci}
                  className="min-h-[44px] w-full rounded border border-border font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
                >
                  Batal
                </button>
              </div>
            </form>
          ) : laci?.mode === "kelola" ? (
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
              <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted p-3.5">
                <span className="font-label text-label-sm text-secondary-text">Email Login</span>
                <span className="font-mono text-mono-sm text-on-surface">{laci.user.email}</span>
                <span className="font-body text-label-sm text-muted-text">{keteranganLogin(laci.user)}</span>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user-role-kelola">Role Akun</Label>
                <div className="flex flex-wrap gap-2">
                  {(["STAFF", "ADMIN", "OWNER"] as Role[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      disabled={laci.user.isLastOwner}
                      onClick={() => setRoleKelola(item)}
                      className={`min-h-[44px] rounded-full border px-4 font-label text-label-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        roleKelola === item
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-secondary-text hover:text-on-surface"
                      }`}
                    >
                      {ROLE_LABEL[item]}
                    </button>
                  ))}
                </div>
                {laci.user.isLastOwner ? (
                  <p className="font-body text-label-sm text-secondary-text">
                    Owner aktif terakhir tidak dapat diubah rolenya atau dinonaktifkan demi keamanan sistem.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted p-3.5">
                <span className="font-label text-label-sm text-on-surface">Keamanan Sandi</span>
                <p className="font-body text-label-sm text-secondary-text">
                  Reset akan membuat sandi sementara baru dan langsung memutus semua sesi aktif pengguna.
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setKonfirmasiReset(laci.user)}
                  className="min-h-[40px] w-full rounded border border-border bg-surface font-label text-label-sm text-on-surface transition-colors duration-state-change hover:bg-surface-muted disabled:opacity-50"
                >
                  Reset Password
                </button>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  disabled={laci.user.isLastOwner || saving || roleKelola === laci.user.role}
                  onClick={() => void patchUser(laci.user.id, { role: roleKelola })}
                  className="min-h-[44px] w-full rounded bg-primary font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:opacity-50"
                >
                  Simpan Perubahan Role
                </button>
                <button
                  type="button"
                  disabled={laci.user.isLastOwner || saving}
                  onClick={() => setKonfirmasiNonaktifkan(laci.user)}
                  className="min-h-[44px] w-full rounded border border-danger-border font-label text-label-sm text-danger transition-colors duration-state-change hover:bg-danger-soft disabled:opacity-50"
                >
                  {laci.user.isActive ? "Nonaktifkan Akun" : "Aktifkan Kembali"}
                </button>
              </div>
            </div>
          ) : null}

          <footer className="flex items-center justify-between border-t border-border bg-surface-muted px-6 py-4">
            <span className="font-body text-label-sm text-secondary-text">Status saat ini</span>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-label text-label-sm ${
                laci?.mode === "kelola" && !laci.user.isActive
                  ? "border-plum-soft bg-plum-soft text-on-plum-soft"
                  : laci?.mode === "kelola" && laci.user.mustChangePassword
                    ? "border-warning-border bg-warning-soft text-on-warning-soft"
                    : "border-success-border bg-success-soft text-on-success-soft"
              }`}
            >
              {laci?.mode === "kelola"
                ? !laci.user.isActive
                  ? "Nonaktif"
                  : laci.user.mustChangePassword
                    ? "Sandi Sementara"
                    : "Aktif"
                : "Aktif"}
            </span>
          </footer>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi reset password */}
      <Dialog open={konfirmasiReset !== null} onOpenChange={(open) => !open && setKonfirmasiReset(null)}>
        <DialogContent className="sm:max-w-md">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-headline text-headline-md text-on-surface">Reset Password</h2>
              <p className="font-body text-body-md text-secondary-text">
                Atur ulang kata sandi akses masuk
                {konfirmasiReset ? ` ${konfirmasiReset.name}` : ""}.
              </p>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted p-3.5">
              <p className="font-body text-label-sm text-secondary-text">
                Sesi login aktif milik pengguna akan langsung dihentikan setelah password sementara dibuat.
              </p>
              <p className="font-body text-label-sm text-secondary-text">
                Password sementara baru dibuat otomatis dan pengguna wajib menggantinya saat login berikutnya.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => konfirmasiReset && void jalankanResetPassword(konfirmasiReset)}
                className="min-h-[44px] w-full rounded bg-primary font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:opacity-50"
              >
                {saving ? "Membuat..." : "Buat Password Baru"}
              </button>
              <button
                type="button"
                onClick={() => setKonfirmasiReset(null)}
                className="min-h-[44px] w-full rounded border border-border font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
              >
                Batal
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi nonaktifkan akun */}
      <Dialog
        open={konfirmasiNonaktifkan !== null}
        onOpenChange={(open) => !open && setKonfirmasiNonaktifkan(null)}
      >
        <DialogContent className="sm:max-w-md">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-headline text-headline-md text-on-surface">
                {konfirmasiNonaktifkan?.isActive ? "Nonaktifkan Akun User?" : "Aktifkan Kembali Akun?"}
              </h2>
              <p className="font-body text-body-md text-secondary-text">
                {konfirmasiNonaktifkan?.isActive
                  ? "Akses masuk ke sistem akan dicabut sementara."
                  : "Pengguna akan bisa masuk kembali ke sistem."}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => konfirmasiNonaktifkan && void jalankanNonaktifkan(konfirmasiNonaktifkan)}
                className={`min-h-[44px] w-full rounded font-label text-label-md transition-colors duration-state-change disabled:opacity-50 ${
                  konfirmasiNonaktifkan?.isActive
                    ? "bg-danger text-on-danger hover:bg-danger/90"
                    : "bg-primary text-on-primary hover:bg-primary-hover"
                }`}
              >
                {saving ? "Menyimpan..." : konfirmasiNonaktifkan?.isActive ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
              </button>
              <button
                type="button"
                onClick={() => setKonfirmasiNonaktifkan(null)}
                className="min-h-[44px] w-full rounded border border-border font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
              >
                Batal
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Password sementara — hanya ditampilkan sekali */}
      <Dialog open={passwordSementara !== null} onOpenChange={(open) => !open && setPasswordSementara(null)}>
        <DialogContent className="sm:max-w-md">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-headline text-headline-md text-on-surface">Password Sementara</h2>
              <p className="font-body text-body-md text-secondary-text">
                Password ini hanya ditampilkan sekali. Salin dan serahkan ke user
                {passwordSementara ? ` (${passwordSementara.email})` : ""}.
              </p>
            </div>
            <code className="rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-mono-md text-on-surface">
              {passwordSementara?.password}
            </code>
            <button
              type="button"
              onClick={() => setPasswordSementara(null)}
              className="min-h-[44px] w-full rounded bg-primary font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover"
            >
              Selesai
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
