"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Archive, PackageSearch, Plus, RotateCcw, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api-client";

type Supplier = { id: string; name: string; contact: string | null; isArchived: boolean; _count: { transactions: number } };
type Category = { id: string; name: string; isArchived: boolean; _count: { products: number } };
type Unit = { id: string; code: string; name: string; allowDecimal: boolean; _count: { products: number } };

type Tab = "supplier" | "kategori" | "satuan";
type StatusFilter = "all" | "aktif" | "arsip";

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

  const [terpilih, setTerpilih] = useState<{ id: string; name: string; contact: string; isArchived: boolean } | null>(
    null,
  );
  const [buatBaru, setBuatBaru] = useState(false);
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

  function pilih(item: { id: string; name: string; contact?: string | null; isArchived: boolean }) {
    setTerpilih({ id: item.id, name: item.name, contact: item.contact ?? "", isArchived: item.isArchived });
    setName(item.name);
    setContact(item.contact ?? "");
    setBuatBaru(false);
    setError(null);
  }

  function mulaiBuatBaru() {
    setTerpilih(null);
    setBuatBaru(true);
    setName("");
    setContact("");
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSukses(null);

    try {
      if (buatBaru) {
        if (tab === "supplier") {
          await apiFetch("/api/v1/suppliers", {
            method: "POST",
            body: JSON.stringify({ name, contact: contact || undefined }),
          });
        } else {
          await apiFetch("/api/v1/categories", { method: "POST", body: JSON.stringify({ name }) });
        }
      } else if (terpilih) {
        const url = tab === "supplier" ? `/api/v1/suppliers/${terpilih.id}` : `/api/v1/categories/${terpilih.id}`;
        const body = tab === "supplier" ? { name, contact: contact || null } : { name };
        await apiFetch(url, { method: "PATCH", body: JSON.stringify(body) });
      }
      setSukses("Perubahan disimpan.");
      setBuatBaru(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan data.");
    } finally {
      setSaving(false);
    }
  }

  async function arsipkanId(baseUrl: string, id: string, isArchived: boolean) {
    setSaving(true);
    setError(null);
    setSukses(null);
    try {
      await apiFetch(`${baseUrl}/${id}`, { method: "PATCH", body: JSON.stringify({ isArchived }) });
      setSukses(isArchived ? "Data diarsipkan." : "Data diaktifkan kembali.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengubah status data.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleArsip() {
    if (!terpilih) return;
    const baseUrl = tab === "supplier" ? "/api/v1/suppliers" : "/api/v1/categories";
    await arsipkanId(baseUrl, terpilih.id, !terpilih.isArchived);
  }

  const supplierAktif = suppliers.filter((item) => !item.isArchived).length;
  const kategoriAktif = categories.filter((item) => !item.isArchived).length;
  const diarsipkan =
    suppliers.filter((item) => item.isArchived).length + categories.filter((item) => item.isArchived).length;

  const cari = search.trim().toLowerCase();
  const cocokStatus = (isArchived: boolean) =>
    statusFilter === "all" || (statusFilter === "aktif" && !isArchived) || (statusFilter === "arsip" && isArchived);

  const barisSupplier = suppliers.filter(
    (item) =>
      (item.name.toLowerCase().includes(cari) || (item.contact ?? "").toLowerCase().includes(cari)) &&
      cocokStatus(item.isArchived),
  );
  const barisKategori = categories.filter((item) => item.name.toLowerCase().includes(cari) && cocokStatus(item.isArchived));

  const usageTerpilih =
    tab === "supplier" && terpilih
      ? (suppliers.find((item) => item.id === terpilih.id)?._count.transactions ?? 0)
      : tab === "kategori" && terpilih
        ? (categories.find((item) => item.id === terpilih.id)?._count.products ?? 0)
        : null;

  return (
    <div className="flex flex-col gap-6">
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

      {/* Ringkasan master data */}
      <section aria-label="Ringkasan Master Data" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex h-full flex-col justify-between gap-4 rounded-lg bg-sidebar p-6 text-on-sidebar lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <span className="font-label text-label-md text-primary-soft">Ringkasan Referensi Gudang</span>
            <span className="rounded-full bg-sidebar-hover px-3 py-1 font-label text-label-sm text-primary-soft">
              Owner &amp; Admin
            </span>
          </div>
          <div className="grid grid-cols-3 gap-4 border-t border-sidebar-hover pt-2">
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Supplier Aktif</span>
              <p className="font-mono text-headline-lg tabular-nums text-on-sidebar">{supplierAktif}</p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Kategori Aktif</span>
              <p className="font-mono text-headline-lg tabular-nums text-primary-soft">{kategoriAktif}</p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Diarsipkan</span>
              <p className="font-mono text-headline-lg tabular-nums text-warning">{diarsipkan}</p>
            </div>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-md text-on-surface">Aturan Integritas Data</h2>
            <ShieldCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
          </div>
          <p className="font-body text-body-sm text-pretty text-secondary-text">
            Nama supplier dan kategori wajib unik. Entitas yang sudah dirujuk transaksi atau SKU tidak dihapus
            permanen, melainkan diarsipkan agar riwayat tetap utuh.
          </p>
        </article>
      </section>

      {/* Tab dan filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Tab master data" className="flex flex-wrap items-center gap-2">
          {[
            { key: "supplier", label: `Supplier (${suppliers.length})` },
            { key: "kategori", label: `Kategori (${categories.length})` },
            { key: "satuan", label: `Satuan Tetap (${units.length})` },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => {
                setTab(item.key as Tab);
                setTerpilih(null);
                setBuatBaru(false);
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
          {tab === "satuan" ? null : (
            <>
              <div role="group" aria-label="Filter status" className="inline-flex items-center rounded border border-border bg-surface p-1">
                {[
                  { key: "all", label: "Semua" },
                  { key: "aktif", label: "Aktif" },
                  { key: "arsip", label: "Diarsipkan" },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStatusFilter(item.key as StatusFilter)}
                    className={`min-h-[44px] rounded px-3 font-label text-label-sm transition-colors ${
                      statusFilter === item.key
                        ? "bg-primary text-on-primary"
                        : "text-secondary-text hover:text-on-surface"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-60">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-secondary-text"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  placeholder={tab === "kategori" ? "Cari kategori..." : "Cari supplier..."}
                  className="pl-9"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Tabel data */}
        <div className="overflow-hidden rounded-lg border border-border bg-surface xl:col-span-8">
          {loading ? (
            <div className="flex flex-col gap-3 p-6" aria-busy="true">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-10 w-full animate-pulse rounded-md bg-surface-muted" />
              ))}
            </div>
          ) : tab === "satuan" ? (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-muted hover:bg-surface-muted">
                  <TableHead className="py-3">Kode Satuan</TableHead>
                  <TableHead className="py-3">Nama Satuan</TableHead>
                  <TableHead className="py-3">Keterangan</TableHead>
                  <TableHead className="py-3 text-right">Penggunaan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {units.map((unit) => (
                  <TableRow key={unit.id}>
                    <TableCell className="font-mono text-mono-sm font-semibold text-primary">{unit.code}</TableCell>
                    <TableCell className="font-label text-label-md text-on-surface">{unit.name}</TableCell>
                    <TableCell className="font-body text-body-sm text-secondary-text">
                      {unit.allowDecimal ? "Boleh desimal" : "Tanpa desimal"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-mono-sm tabular-nums text-secondary-text">
                      {unit._count.products} SKU
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : tab === "supplier" ? (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-muted hover:bg-surface-muted">
                  <TableHead className="py-3">Supplier</TableHead>
                  <TableHead className="py-3">Kontak</TableHead>
                  <TableHead className="py-3">Status</TableHead>
                  <TableHead className="py-3 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {barisSupplier.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="font-body text-body-sm text-secondary-text">
                      {search ? "Tidak ada supplier yang cocok." : "Belum ada supplier."}
                    </TableCell>
                  </TableRow>
                ) : (
                  barisSupplier.map((supplier) => (
                    <TableRow
                      key={supplier.id}
                      className={terpilih?.id === supplier.id ? "bg-primary-soft" : undefined}
                      onClick={() => pilih(supplier)}
                    >
                      <TableCell
                        className={`font-label text-label-md ${supplier.isArchived ? "text-secondary-text" : "text-on-surface"}`}
                      >
                        {supplier.name}
                      </TableCell>
                      <TableCell className="font-body text-body-sm text-secondary-text">{supplier.contact ?? "-"}</TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-label text-label-sm ${
                            supplier.isArchived
                              ? "border-border bg-plum-soft text-on-plum-soft"
                              : "border-success-border bg-success-soft text-on-success-soft"
                          }`}
                        >
                          {supplier.isArchived ? "Diarsipkan" : "Aktif"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {terpilih?.id === supplier.id ? (
                          <span className="font-label text-label-sm text-primary">Sedang diedit</span>
                        ) : supplier.isArchived ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              void arsipkanId("/api/v1/suppliers", supplier.id, !supplier.isArchived);
                            }}
                            className="min-h-[44px] rounded px-3 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
                          >
                            Pulihkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              pilih(supplier);
                            }}
                            className="min-h-[44px] rounded px-3 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
                          >
                            Ubah
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface-muted hover:bg-surface-muted">
                  <TableHead className="py-3">Kategori</TableHead>
                  <TableHead className="py-3">Terhubung</TableHead>
                  <TableHead className="py-3">Status</TableHead>
                  <TableHead className="py-3 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {barisKategori.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="font-body text-body-sm text-secondary-text">
                      {search ? "Tidak ada kategori yang cocok." : "Belum ada kategori."}
                    </TableCell>
                  </TableRow>
                ) : (
                  barisKategori.map((category) => (
                    <TableRow
                      key={category.id}
                      className={terpilih?.id === category.id ? "bg-primary-soft" : undefined}
                      onClick={() => pilih(category)}
                    >
                      <TableCell
                        className={`font-label text-label-md ${category.isArchived ? "text-secondary-text" : "text-on-surface"}`}
                      >
                        {category.name}
                      </TableCell>
                      <TableCell className="font-mono text-mono-sm tabular-nums text-secondary-text">
                        {category._count.products} SKU
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-label text-label-sm ${
                            category.isArchived
                              ? "border-border bg-plum-soft text-on-plum-soft"
                              : "border-success-border bg-success-soft text-on-success-soft"
                          }`}
                        >
                          {category.isArchived ? "Diarsipkan" : "Aktif"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {terpilih?.id === category.id ? (
                          <span className="font-label text-label-sm text-primary">Sedang diedit</span>
                        ) : category.isArchived ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              void arsipkanId("/api/v1/categories", category.id, !category.isArchived);
                            }}
                            className="min-h-[44px] rounded px-3 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
                          >
                            Pulihkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              pilih(category);
                            }}
                            className="min-h-[44px] rounded px-3 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
                          >
                            Ubah
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Panel editor */}
        {tab === "satuan" ? (
          <aside
            aria-label="Satuan Sistem"
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 xl:sticky xl:top-6 xl:col-span-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <h2 className="font-headline text-title-md text-on-surface">Satuan Sistem (Read-only)</h2>
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-label text-label-sm text-primary">Tetap</span>
            </div>
            <p className="font-body text-body-sm text-pretty text-secondary-text">
              Daftar satuan standar dikunci oleh sistem agar konsistensi stok di seluruh transaksi masuk, keluar, dan
              koreksi tetap terjaga.
            </p>
            <div className="flex items-center justify-between rounded-md border border-border bg-surface-muted p-3">
              <span className="font-body text-body-sm text-secondary-text">Total satuan aktif</span>
              <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-surface">
                {units.length} satuan
              </span>
            </div>
          </aside>
        ) : (
          <aside
            aria-label="Editor Data Master"
            className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 xl:sticky xl:top-6 xl:col-span-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <h2 className="font-headline text-title-md text-on-surface">
                {buatBaru
                  ? tab === "supplier"
                    ? "Buat Supplier Baru"
                    : "Buat Kategori Baru"
                  : terpilih
                    ? "Ubah Data"
                    : "Pilih Data"}
              </h2>
              {canManage ? (
                <button
                  type="button"
                  onClick={mulaiBuatBaru}
                  className="inline-flex items-center gap-1 rounded font-label text-label-sm text-primary hover:underline"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Buat Baru
                </button>
              ) : null}
            </div>

            {!terpilih && !buatBaru ? (
              <p className="flex items-center gap-2 font-body text-body-sm text-secondary-text">
                <PackageSearch className="size-4 shrink-0" aria-hidden="true" />
                Pilih baris di tabel untuk mengubah datanya.
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="master-name">
                    {tab === "supplier" ? "Nama Supplier" : "Nama Kategori"} *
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

                {terpilih && usageTerpilih !== null ? (
                  <div className="flex items-center justify-between rounded-md border border-border bg-surface-muted p-3">
                    <span className="font-body text-body-sm text-secondary-text">
                      {tab === "supplier" ? "Terhubung ke transaksi" : "Dipakai oleh SKU"}
                    </span>
                    <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-surface">
                      {tab === "supplier" ? `${usageTerpilih} transaksi` : `${usageTerpilih} SKU`}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2 pt-2">
                  {terpilih ? (
                    <Button type="button" variant="outline" disabled={!canManage || saving} onClick={() => void toggleArsip()}>
                      <Archive className="size-4" />
                      {terpilih.isArchived ? "Aktifkan" : "Arsipkan"}
                    </Button>
                  ) : (
                    <Button type="button" variant="ghost" onClick={() => setBuatBaru(false)}>
                      <RotateCcw className="size-4" />
                      Batal
                    </Button>
                  )}
                  <Button type="submit" disabled={!canManage || saving}>
                    {saving ? "Menyimpan..." : "Simpan Perubahan"}
                  </Button>
                </div>
              </form>
            )}
          </aside>
        )}
      </section>
    </div>
  );
}
