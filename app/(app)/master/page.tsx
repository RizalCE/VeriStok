"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Archive, FolderKanban, Lock, Plus, Search, Truck, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

type Supplier = { id: string; name: string; contact: string | null; isArchived: boolean; _count: { transactions: number } };
type Category = { id: string; name: string; isArchived: boolean; _count: { products: number } };
type Unit = { id: string; code: string; name: string; allowDecimal: boolean; _count: { products: number } };

type Tab = "supplier" | "kategori";
type StatusFilter = "all" | "aktif" | "arsip";

/** Satu baris kartu: supplier atau kategori, Depends on tab aktif. */
type Kartu = {
  id: string;
  name: string;
  sub: string;
  usage: string;
  isArchived: boolean;
};

export default function MasterPage() {
  const [tab, setTab] = useState<Tab>("supplier");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [satuanTerbuka, setSatuanTerbuka] = useState(false);

  // Laci slide-over: null berarti tertutup.
  const [laci, setLaci] = useState<
    | null
    | { mode: "create" }
    | { mode: "edit"; kartu: Kartu }
  >(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchMaster = useCallback(async () => {
    const [supplierResult, categoryResult, unitResult] = await Promise.all([
      apiFetch<{ data: Supplier[] }>("/api/v1/suppliers"),
      apiFetch<{ data: Category[] }>("/api/v1/categories"),
      apiFetch<{ data: Unit[] }>("/api/v1/units"),
    ]);
    return { suppliers: supplierResult.data, categories: categoryResult.data, units: unitResult.data };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchMaster();
      setSuppliers(result.suppliers);
      setCategories(result.categories);
      setUnits(result.units);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat data master.");
    } finally {
      setLoading(false);
    }
  }, [fetchMaster]);

  useEffect(() => {
    let ignore = false;

    fetchMaster()
      .then((result) => {
        if (ignore) return;
        setSuppliers(result.suppliers);
        setCategories(result.categories);
        setUnits(result.units);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat data master.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    apiFetch<{ user: { role: string } }>("/api/v1/me")
      .then((result) => {
        if (ignore) return;
        setCanManage(result.user.role === "OWNER" || result.user.role === "ADMIN");
      })
      .catch(() => undefined);

    return () => {
      ignore = true;
    };
  }, [fetchMaster]);

  function bukaLaci(mode: "create" | "edit", kartu?: Kartu) {
    setError(null);
    setSukses(null);
    if (mode === "create") {
      setLaci({ mode });
      setName("");
      setContact("");
      return;
    }
    if (!kartu) return;
    setLaci({ mode: "edit", kartu });
    setName(kartu.name);
    setContact(tab === "supplier" ? kartu.sub : "");
  }

  function tutupLaci() {
    setLaci(null);
    setName("");
    setContact("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSukses(null);

    const isSupplier = tab === "supplier";
    try {
      if (laci?.mode === "create") {
        await apiFetch(isSupplier ? "/api/v1/suppliers" : "/api/v1/categories", {
          method: "POST",
          body: JSON.stringify(isSupplier ? { name, contact: contact || undefined } : { name }),
        });
        setSukses(isSupplier ? "Supplier dibuat." : "Kategori dibuat.");
      } else if (laci?.mode === "edit") {
        const baseUrl = isSupplier ? "/api/v1/suppliers" : "/api/v1/categories";
        const body = isSupplier ? { name, contact: contact || null } : { name };
        await apiFetch(`${baseUrl}/${laci.kartu.id}`, { method: "PATCH", body: JSON.stringify(body) });
        setSukses("Perubahan disimpan.");
      }
      tutupLaci();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan data master.");
    } finally {
      setSaving(false);
    }
  }

  async function arsipkan(kartu: Kartu) {
    setSaving(true);
    setError(null);
    setSukses(null);
    const baseUrl = tab === "supplier" ? "/api/v1/suppliers" : "/api/v1/categories";
    try {
      await apiFetch(`${baseUrl}/${kartu.id}`, { method: "PATCH", body: JSON.stringify({ isArchived: !kartu.isArchived }) });
      setSukses(kartu.isArchived ? "Data diaktifkan kembali." : "Data diarsipkan.");
      tutupLaci();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengubah status data.");
    } finally {
      setSaving(false);
    }
  }

  const supplierAktif = suppliers.filter((item) => !item.isArchived).length;
  const kategoriAktif = categories.filter((item) => !item.isArchived).length;
  const supplierArsip = suppliers.filter((item) => item.isArchived).length;
  const kategoriArsip = categories.filter((item) => item.isArchived).length;
  const diarsipkan = supplierArsip + kategoriArsip;

  const cari = search.trim().toLowerCase();
  const cocokStatus = (isArchived: boolean) =>
    statusFilter === "all" || (statusFilter === "aktif" && !isArchived) || (statusFilter === "arsip" && isArchived);

  const kartuSupplier: Kartu[] = suppliers
    .filter(
      (item) =>
        (item.name.toLowerCase().includes(cari) || (item.contact ?? "").toLowerCase().includes(cari)) &&
        cocokStatus(item.isArchived),
    )
    .map((item) => ({
      id: item.id,
      name: item.name,
      sub: item.contact ?? "Kontak belum diisi",
      usage: `${item._count.transactions} transaksi masuk`,
      isArchived: item.isArchived,
    }));

  const kartuKategori: Kartu[] = categories
    .filter((item) => item.name.toLowerCase().includes(cari) && cocokStatus(item.isArchived))
    .map((item) => ({
      id: item.id,
      name: item.name,
      sub: "Kategori barang",
      usage: `${item._count.products} SKU terhubung`,
      isArchived: item.isArchived,
    }));

  const daftar = tab === "supplier" ? kartuSupplier : kartuKategori;
  const usageTerpilih = laci?.mode === "edit" ? laci.kartu.usage : "0 transaksi";
  const labelTambah = tab === "supplier" ? "Tambah Supplier" : "Tambah Kategori";
  const placeholderCari = tab === "supplier" ? "Cari supplier..." : "Cari kategori...";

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

      {/* Ringkasan 4 KPI mini */}
      <section aria-label="Ringkasan Master Data" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setTab("supplier")}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Supplier Aktif</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-on-surface">{supplierAktif}</span>
            <span className="block font-body text-label-sm text-muted-text">Dari {suppliers.length} total pemasok</span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Truck className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("kategori")}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Kategori Aktif</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-on-surface">{kategoriAktif}</span>
            <span className="block font-body text-label-sm text-muted-text">
              {suppliers.length === 0 ? "0 SKU terkelompok" : `${kategoriAktif} kategori aktif`}
            </span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <FolderKanban className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("arsip")}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Diarsipkan</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-plum">{diarsipkan}</span>
            <span className="block font-body text-label-sm text-muted-text">
              {supplierArsip} supplier · {kategoriArsip} kategori
            </span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-plum">
            <Archive className="size-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSatuanTerbuka((value) => !value)}
          aria-expanded={satuanTerbuka}
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-state-change hover:border-primary/50"
        >
          <span className="min-w-0">
            <span className="block font-label text-label-sm text-secondary-text">Satuan Tetap</span>
            <span className="mt-0.5 block font-mono text-headline-md tabular-nums text-primary">{units.length}</span>
            <span className="block font-body text-label-sm text-muted-text">Dikunci sistem</span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-secondary-text">
            <Lock className="size-5" aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* Strip satuan tetap (hanya-baca) */}
      {satuanTerbuka ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-3">
          <span className="font-label text-label-sm text-secondary-text">
            Daftar {units.length} Satuan Tetap Sistem (hanya-baca):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {units.map((unit) => (
              <span
                key={unit.id}
                title={`${unit.name}${unit.allowDecimal ? " (boleh desimal)" : ""} · ${unit._count.products} SKU`}
                className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-mono-sm text-on-surface"
              >
                {unit.code}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Tab dan filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Tab master data" className="flex flex-wrap items-center gap-2">
          {[
            { key: "supplier", label: `Supplier (${suppliers.length})` },
            { key: "kategori", label: `Kategori (${categories.length})` },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => {
                setTab(item.key as Tab);
                setSearch("");
              }}
              className={`min-h-[44px] rounded-full px-4 font-label text-label-sm transition-colors ${
                tab === item.key
                  ? "bg-sidebar text-on-sidebar"
                  : "border border-border bg-surface text-secondary-text hover:text-on-surface"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <button
              type="button"
              onClick={() => bukaLaci("create")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded bg-primary px-4 font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover"
            >
              <Plus className="size-4" aria-hidden="true" />
              {labelTambah}
            </button>
          ) : null}
          <div
            role="group"
            aria-label="Filter status"
            className="inline-flex items-center rounded border border-border bg-surface p-1"
          >
            {[
              { key: "all", label: "Semua" },
              { key: "aktif", label: "Aktif" },
              { key: "arsip", label: "Arsip" },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key as StatusFilter)}
                className={`min-h-[36px] rounded px-3 font-label text-label-sm transition-colors ${
                  statusFilter === item.key
                    ? "bg-primary text-on-primary"
                    : "text-secondary-text hover:text-on-surface"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-secondary-text"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder={placeholderCari}
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Kartu data */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="h-32 w-full animate-pulse rounded-lg bg-surface-muted" />
          ))}
        </div>
      ) : daftar.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center">
          <p className="font-body text-body-sm text-secondary-text">
            {search
              ? `Tidak ada ${tab === "supplier" ? "supplier" : "kategori"} yang cocok dengan pencarian.`
              : `Belum ada ${tab === "supplier" ? "supplier" : "kategori"}.`}
          </p>
        </div>
      ) : (
        <section aria-label="Daftar Kartu Master Data" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {daftar.map((kartu) => (
            <button
              key={kartu.id}
              type="button"
              onClick={() => bukaLaci("edit", kartu)}
              className={`flex flex-col justify-between gap-4 rounded-lg border p-5 text-left transition-colors duration-state-change ${
                kartu.isArchived
                  ? "border-border bg-surface-muted opacity-85 hover:border-primary/50"
                  : "border-border bg-surface hover:border-primary/60"
              }`}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span
                    className={`block truncate font-headline text-title-md ${
                      kartu.isArchived ? "text-secondary-text" : "text-on-surface"
                    }`}
                  >
                    {kartu.name}
                  </span>
                  <span
                    className={`mt-1 block truncate ${
                      tab === "supplier" ? "font-mono text-mono-sm" : "font-body text-body-sm"
                    } text-secondary-text`}
                  >
                    {kartu.sub}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                    kartu.isArchived
                      ? "bg-plum text-on-plum"
                      : "border border-success-border bg-success-soft text-on-success-soft"
                  }`}
                >
                  {kartu.isArchived ? "Diarsipkan" : "Aktif"}
                </span>
              </span>
              <span className="flex items-center justify-between border-t border-border pt-3">
                <span className="font-mono text-mono-sm tabular-nums text-secondary-text">{kartu.usage}</span>
                <span className="font-label text-label-sm text-primary">
                  {kartu.isArchived ? "Klik untuk kelola" : "Klik untuk ubah"}
                </span>
              </span>
            </button>
          ))}
        </section>
      )}

      {/* Laci slide-over: detail dan ubah data master */}
      <Dialog open={laci !== null} onOpenChange={(open) => !open && tutupLaci()}>
        <DialogContent
          showCloseButton={false}
          className="left-auto right-0 top-0 flex max-h-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-[380px]"
        >
          <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-5">
            <div>
              <span className="font-label text-label-sm text-primary">
                {tab === "supplier" ? "Detail Supplier" : "Detail Kategori"}
              </span>
              <h2 className="font-headline text-title-md text-on-surface">
                {laci?.mode === "create"
                  ? tab === "supplier"
                    ? "Tambah Supplier Baru"
                    : "Tambah Kategori Baru"
                  : tab === "supplier"
                    ? "Ubah Data Supplier"
                    : "Ubah Data Kategori"}
              </h2>
            </div>
            <button
              type="button"
              onClick={tutupLaci}
              aria-label="Tutup laci"
              className="inline-flex size-9 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="master-name">
                {tab === "supplier" ? "Nama Supplier" : "Nama Kategori"} <span className="text-danger">*</span>
              </Label>
              <Input
                id="master-name"
                required
                disabled={!canManage}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            {tab === "supplier" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="master-contact">Kontak (Telepon / Email)</Label>
                <Input
                  id="master-contact"
                  disabled={!canManage}
                  placeholder="Contoh: 0812-xxxx-xxxx atau email"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                />
                <p className="font-body text-label-sm text-muted-text">
                  Boleh telepon atau email, bebas teks. Supaya konsisten, tulis dengan format yang sama.
                </p>
              </div>
            ) : null}

            <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-secondary-text">Terhubung ke</span>
                <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-surface">{usageTerpilih}</span>
              </div>
              <p className="font-body text-label-sm text-secondary-text">
                Data yang sudah dipakai transaksi atau SKU tidak dapat dihapus permanen; gunakan Arsipkan jika tidak
                aktif.
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="submit"
                disabled={!canManage || saving}
                className="min-h-[44px] w-full rounded bg-primary font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
              {laci?.mode === "edit" ? (
                <button
                  type="button"
                  disabled={!canManage || saving}
                  onClick={() => void arsipkan(laci.kartu)}
                  className="min-h-[44px] w-full rounded border border-border font-label text-label-sm text-secondary-text transition-colors duration-state-change hover:bg-surface-muted disabled:opacity-50"
                >
                  {laci.kartu.isArchived ? "Aktifkan Kembali" : "Arsipkan"}
                </button>
              ) : null}
            </div>
          </form>

          <footer className="flex items-center justify-between border-t border-border bg-surface-muted px-6 py-4">
            <span className="font-body text-label-sm text-secondary-text">Status saat ini</span>
            <span
              className={`rounded-full px-2.5 py-0.5 border font-label text-label-sm ${
                laci?.mode === "edit" && laci.kartu.isArchived
                  ? "border-plum-soft bg-plum-soft text-on-plum-soft"
                  : "border-success-border bg-success-soft text-on-success-soft"
              }`}
            >
              {laci?.mode === "edit" && laci.kartu.isArchived ? "Diarsipkan" : "Aktif"}
            </span>
          </footer>
        </DialogContent>
      </Dialog>
    </div>
  );
}
