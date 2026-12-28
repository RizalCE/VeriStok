"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowRight,
  CircleCheck,
  Eye,
  PackagePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  ServerCrash,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dropdown } from "@/components/ui/dropdown";
import { apiFetch } from "@/lib/api-client";
import { formatAngka, parseAngka } from "@/lib/angka";

type Level = "AMAN" | "MENIPIS" | "KRITIS" | "ARSIP";

type Unit = { id: string; code: string; name: string; allowDecimal: boolean };
type Category = { id: string; name: string; isArchived: boolean };
type Product = {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  unitId: string;
  minStock: number;
  expiryWarningDays: number;
  isArchived: boolean;
  availableStock: number;
  level: Level;
  category: { id: string; name: string };
  unit: { id: string; code: string; name: string };
};
type Meta = { page: number; pageSize: number; total: number };
type Summary = {
  total: number;
  aman: number;
  menipis: number;
  kritis: number;
  arsip: number;
  persenAman: number;
  totalKategori: number;
  sebaranKategori: { id: string; name: string; count: number }[];
  perluRestok: {
    id: string;
    name: string;
    sku: string;
    level: Level;
    availableStock: number;
    minStock: number;
    unit: string;
  }[];
};
type ListResponse = { data: Product[]; meta: Meta; summary: Summary };

const PAGE_SIZE = 20;
const STATUS_AWAL: Level[] = ["KRITIS", "MENIPIS", "AMAN"];

const LABEL_LEVEL: Record<Level, string> = {
  AMAN: "Aman",
  MENIPIS: "Menipis",
  KRITIS: "Kritis",
  ARSIP: "Diarsipkan",
};

const KELAS_LEVEL: Record<Level, string> = {
  AMAN: "border-success-border bg-success-soft text-on-success-soft",
  MENIPIS: "border-warning-border bg-warning-soft text-on-warning-soft",
  KRITIS: "border-danger-border bg-danger-soft text-on-danger-soft",
  ARSIP: "border-border bg-surface-muted text-secondary-text",
};

/** Filter status dari tautan dashboard, mis. ?status=KRITIS,MENIPIS. */
function parseStatusAwal(param?: string): Level[] {
  if (!param) return STATUS_AWAL;
  const levels = param
    .split(",")
    .filter((level): level is Level => level === "AMAN" || level === "MENIPIS" || level === "KRITIS" || level === "ARSIP");
  return levels.length > 0 ? levels : STATUS_AWAL;
}

export default function BarangClient({ statusAwal }: { statusAwal?: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [status, setStatus] = useState<Level[]>(() => parseStatusAwal(statusAwal));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ sku: "", name: "", categoryId: "", unitId: "", minStock: "0", expiryWarningDays: "30" });

  const statusKey = status.join(",");
  const filterAktif = Boolean(appliedSearch) || categoryId !== "all" || statusKey !== STATUS_AWAL.join(",");

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchProducts = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (appliedSearch) params.set("search", appliedSearch);
    if (categoryId !== "all") params.set("categoryId", categoryId);
    params.set("status", statusKey);

    return apiFetch<ListResponse>(`/api/v1/products?${params}`);
  }, [page, appliedSearch, categoryId, statusKey]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchProducts();
      setProducts(result.data);
      setMeta(result.meta);
      setSummary(result.summary);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat daftar barang.");
    } finally {
      setLoading(false);
    }
  }, [fetchProducts]);

  useEffect(() => {
    let ignore = false;

    fetchProducts()
      .then((result) => {
        if (ignore) return;
        setProducts(result.data);
        setMeta(result.meta);
        setSummary(result.summary);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat daftar barang.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [fetchProducts]);

  useEffect(() => {
    apiFetch<{ data: Category[] }>("/api/v1/categories")
      .then((result) => setCategories(result.data))
      .catch(() => undefined);
    apiFetch<{ data: Unit[] }>("/api/v1/units")
      .then((result) => setUnits(result.data))
      .catch(() => undefined);
    apiFetch<{ user: { role: string } }>("/api/v1/me")
      .then((result) => setCanManage(result.user.role === "OWNER" || result.user.role === "ADMIN"))
      .catch(() => undefined);
  }, []);

  function toggleStatus(level: Level, checked: boolean) {
    setStatus((current) =>
      checked ? [...new Set([...current, level])] : current.filter((item) => item !== level),
    );
    setPage(1);
  }

  function resetFilter() {
    setSearch("");
    setAppliedSearch("");
    setCategoryId("all");
    setStatus(STATUS_AWAL);
    setPage(1);
  }

  function openCreate() {
    setEditing(null);
    setForm({
      sku: "",
      name: "",
      categoryId: categories[0]?.id ?? "",
      unitId: units[0]?.id ?? "",
      minStock: "0",
      expiryWarningDays: "30",
    });
    setDialogOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId,
      unitId: product.unitId,
      minStock: String(product.minStock),
      expiryWarningDays: String(product.expiryWarningDays),
    });
    setDialogOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const minStock = parseAngka(form.minStock);
    const expiryWarningDays = parseAngka(form.expiryWarningDays);

    if (minStock === null || minStock < 0) {
      setError("Stok minimum harus berupa angka, contoh 5.");
      setSaving(false);
      return;
    }
    if (expiryWarningDays === null || expiryWarningDays < 0 || expiryWarningDays > 365) {
      setError("Peringatan kedaluwarsa harus angka 0-365 hari.");
      setSaving(false);
      return;
    }

    const payload = {
      sku: form.sku,
      name: form.name,
      categoryId: form.categoryId,
      unitId: form.unitId,
      minStock,
      expiryWarningDays: Math.round(expiryWarningDays),
    };

    try {
      if (editing) {
        await apiFetch(`/api/v1/products/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiFetch("/api/v1/products", { method: "POST", body: JSON.stringify(payload) });
      }
      setDialogOpen(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan barang.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(product: Product) {
    setError(null);
    try {
      await apiFetch(`/api/v1/products/${product.id}/archive`, { method: "POST" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengarsipkan barang.");
    }
  }

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  const mulai = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const selesai = Math.min(meta.page * meta.pageSize, meta.total);

  if (error && !summary) {
    return (
      <div className="flex flex-col gap-6">
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-border bg-danger-soft p-4">
          <WifiOff className="mt-0.5 size-5 shrink-0 text-on-danger-soft" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <h2 className="font-label text-label-md text-on-danger-soft">Koneksi ke server terputus</h2>
            <p className="font-body text-body-sm text-on-danger-soft">
              Data stok dan daftar barang belum dapat dimuat dari server gudang.
            </p>
          </div>
        </div>

        <section
          aria-label="Gagal Memuat Barang"
          className="flex flex-col items-center gap-5 rounded-lg border border-border bg-surface p-12 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-danger-soft text-on-danger-soft">
            <ServerCrash className="size-7" aria-hidden="true" />
          </span>
          <div className="flex max-w-md flex-col gap-1.5">
            <h2 className="font-headline text-headline-md text-on-surface">Gagal memuat daftar barang</h2>
            <p className="font-body text-body-md text-pretty text-secondary-text">
              Terjadi gangguan sementara saat mengambil data inventaris. Periksa koneksi jaringan Anda lalu coba muat
              ulang.
            </p>
          </div>
          <Button onClick={() => void load()}>
            <RefreshCw className="size-4" />
            Coba Muat Ulang
          </Button>
        </section>
      </div>
    );
  }

  const ringkasan = summary;
  const kategoriTerpilih = categories.find((item) => item.id === categoryId);
  const totalAktif = ringkasan?.total ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}

      {/* Ringkasan inventaris (bento) */}
      <section aria-label="Ringkasan Inventaris" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex h-full flex-col justify-between gap-5 rounded-lg bg-sidebar p-6 text-on-sidebar lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-label text-label-md text-sidebar-muted">Total SKU Aktif</h2>
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-mono text-mono-display tabular-nums">{totalAktif}</span>
                <span className="font-body text-body-sm text-sidebar-muted">
                  {totalAktif === 0
                    ? "belum ada barang terdaftar"
                    : `tersebar di ${ringkasan?.totalKategori ?? 0} kategori gudang`}
                </span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sidebar-hover px-3 py-1 font-label text-label-sm tabular-nums text-on-sidebar">
              {totalAktif === 0 ? "Gudang baru" : `${ringkasan?.persenAman ?? 0}% aman`}
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-sidebar-hover">
              {totalAktif === 0 ? null : (
                <>
                  <div className="h-full bg-accent" style={{ width: `${ringkasan?.persenAman ?? 0}%` }} />
                  <div
                    className="h-full bg-warning"
                    style={{ width: `${totalAktif === 0 ? 0 : Math.round(((ringkasan?.menipis ?? 0) / totalAktif) * 100)}%` }}
                  />
                  <div
                    className="h-full bg-danger"
                    style={{ width: `${totalAktif === 0 ? 0 : Math.round(((ringkasan?.kritis ?? 0) / totalAktif) * 100)}%` }}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sidebar-hover pt-2 font-body text-label-sm tabular-nums text-sidebar-muted">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-accent" />
                  {ringkasan?.aman ?? 0} Aman
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-warning" />
                  {ringkasan?.menipis ?? 0} Menipis
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-danger" />
                  {ringkasan?.kritis ?? 0} Kritis
                </span>
              </div>
              <span>{totalAktif === 0 ? "Siap diisi" : "Diperbarui hari ini"}</span>
            </div>
          </div>
        </article>

        <div className="flex h-full flex-col gap-4 lg:col-span-5">
          <article className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                className={`flex size-11 shrink-0 items-center justify-center rounded-md ${
                  (ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0) > 0
                    ? "bg-danger-soft text-on-danger-soft"
                    : "bg-surface-muted text-secondary-text"
                }`}
              >
                {(ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0) > 0 ? (
                  <TriangleAlert className="size-5" aria-hidden="true" />
                ) : (
                  <CircleCheck className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="flex min-w-0 flex-col">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-headline-lg tabular-nums text-on-danger-soft">
                    {(ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0)}
                  </span>
                  <h2 className="font-label text-label-md text-on-surface">Perlu Restok</h2>
                </div>
                <p className="font-body text-label-sm tabular-nums text-secondary-text">
                  {(ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0) === 0
                    ? "Belum ada peringatan stok"
                    : `${ringkasan?.kritis ?? 0} kritis · ${ringkasan?.menipis ?? 0} menipis`}
                </p>
              </div>
            </div>
            {(ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setStatus(["KRITIS", "MENIPIS"]);
                  setPage(1);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded border border-border bg-surface-muted px-3 py-2 font-label text-label-sm text-primary transition-colors duration-state-change hover:bg-primary-soft"
              >
                Filter
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </article>

          <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-12">
            <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface-muted p-4 sm:col-span-7">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-label text-label-sm text-secondary-text">Barang Diarsipkan</h2>
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded bg-sand text-on-sand">
                  <Archive className="size-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-headline-lg tabular-nums text-on-surface">{ringkasan?.arsip ?? 0}</span>
                <span className="font-body text-label-sm text-secondary-text">
                  {(ringkasan?.arsip ?? 0) === 0 ? "Arsip kosong" : "Stok 0 & nonaktif"}
                </span>
              </div>
            </article>

            <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface p-4 sm:col-span-5">
              <h2 className="font-label text-label-sm text-secondary-text">Kategori</h2>
              <div className="flex flex-col">
                <span className="font-mono text-headline-lg tabular-nums text-on-surface">
                  {ringkasan?.totalKategori ?? 0}
                </span>
                <span className="font-body text-label-sm text-secondary-text">
                  {ringkasan?.totalKategori === 0
                    ? "Belum diatur"
                    : `Terpadat: ${ringkasan?.sebaranKategori[0]?.name ?? "-"}`}
                </span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Panel filter */}
        <aside
          aria-label="Panel Filter Barang"
          className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 xl:sticky xl:top-6 xl:col-span-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md text-on-surface">Filter</h2>
            <button
              type="button"
              onClick={resetFilter}
              className="font-label text-label-sm text-primary hover:underline"
            >
              Reset
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cari-barang">Cari SKU / Nama</Label>
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-secondary-text" aria-hidden="true" />
              <Input
                id="cari-barang"
                type="search"
                placeholder="Ketik nama atau SKU..."
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <span className="font-label text-label-sm text-secondary-text">Status Stok</span>
            <label className="flex cursor-pointer items-center justify-between gap-2 py-1">
              <span className="flex items-center gap-2 font-body text-body-sm text-on-surface">
                <input
                  type="checkbox"
                  className="size-4 rounded border-border accent-primary"
                  checked={status.includes("KRITIS") && status.includes("MENIPIS")}
                  onChange={(event) => {
                    toggleStatus("KRITIS", event.target.checked);
                    toggleStatus("MENIPIS", event.target.checked);
                  }}
                />
                <span>Kritis &amp; Menipis</span>
              </span>
              <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                {(ringkasan?.kritis ?? 0) + (ringkasan?.menipis ?? 0)}
              </span>
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 py-1">
              <span className="flex items-center gap-2 font-body text-body-sm text-on-surface">
                <input
                  type="checkbox"
                  className="size-4 rounded border-border accent-primary"
                  checked={status.includes("AMAN")}
                  onChange={(event) => toggleStatus("AMAN", event.target.checked)}
                />
                <span>Aman</span>
              </span>
              <span className="font-mono text-mono-sm tabular-nums text-secondary-text">{ringkasan?.aman ?? 0}</span>
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 py-1">
              <span className="flex items-center gap-2 font-body text-body-sm text-on-surface">
                <input
                  type="checkbox"
                  className="size-4 rounded border-border accent-primary"
                  checked={status.includes("ARSIP")}
                  onChange={(event) => toggleStatus("ARSIP", event.target.checked)}
                />
                <span>Diarsipkan</span>
              </span>
              <span className="font-mono text-mono-sm tabular-nums text-secondary-text">{ringkasan?.arsip ?? 0}</span>
            </label>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <span className="font-label text-label-sm text-secondary-text">Kategori</span>
            <Dropdown
              id="kategori-filter-trigger"
              label="Pilih kategori"
              value={categoryId}
              onChange={(value) => {
                setCategoryId(value);
                setPage(1);
              }}
              opsi={[
                { value: "all", label: `Semua (${totalAktif})` },
                ...categories
                  .filter((item) => !item.isArchived)
                  .map((item) => ({
                    value: item.id,
                    label: `${item.name} (${ringkasan?.sebaranKategori.find((row) => row.id === item.id)?.count ?? 0})`,
                  })),
              ]}
            />
          </div>

          {ringkasan && ringkasan.sebaranKategori.length > 0 ? (
            <div className="flex flex-col gap-2.5 border-t border-border pt-3">
              <span className="font-label text-label-sm text-secondary-text">Sebaran Kategori</span>
              <div className="flex flex-col gap-2 font-body text-label-sm tabular-nums text-secondary-text">
                {ringkasan.sebaranKategori.slice(0, 5).map((row) => (
                  <div key={row.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-on-surface">{row.name}</span>
                      <span className="font-mono text-mono-sm">{row.count} SKU</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${totalAktif === 0 ? 0 : Math.round((row.count / totalAktif) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </aside>

        {/* Daftar barang */}
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-9">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <h2 className="font-headline text-title-md text-on-surface">Daftar Barang</h2>
              <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-0.5 font-label text-label-sm tabular-nums text-secondary-text">
                {loading ? "…" : `${meta.total} hasil`}
              </span>
              {(ringkasan?.kritis ?? 0) > 0 ? (
                <span className="inline-flex items-center rounded-full border border-danger-border bg-danger-soft px-2.5 py-0.5 font-label text-label-sm tabular-nums text-on-danger-soft">
                  {ringkasan?.kritis} kritis
                </span>
              ) : null}
            </div>
            {canManage ? (
              <Button onClick={openCreate} className="shrink-0">
                <PackagePlus className="size-4" />
                Tambah Barang
              </Button>
            ) : null}
          </div>

          {loading ? (
            <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6" aria-busy="true">
              <div className="h-5 w-40 animate-pulse rounded-md bg-surface-muted" />
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="h-10 w-full animate-pulse rounded-md bg-surface-muted" />
              ))}
            </section>
          ) : totalAktif === 0 && !filterAktif ? (
            <section
              aria-label="Daftar Barang Kosong"
              className="flex flex-col items-center gap-5 rounded-lg border border-border bg-surface p-10 text-center lg:p-14"
            >
              <span className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
                <PackagePlus className="size-8" aria-hidden="true" />
              </span>
              <div className="flex max-w-md flex-col gap-1.5">
                <h2 className="font-headline text-headline-md text-on-surface">Belum ada barang di gudang</h2>
                <p className="font-body text-body-md text-pretty text-secondary-text">
                  Mulai tambahkan SKU pertama Anda untuk mencatat stok masuk, memantau batas minimum, dan mengelola batch
                  kedaluwarsa.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {canManage ? (
                  <Button onClick={openCreate}>
                    <PackagePlus className="size-4" />
                    Tambah Barang Pertama
                  </Button>
                ) : null}
                <Link
                  href="/master"
                  className="inline-flex min-h-[44px] items-center justify-center rounded border border-border bg-surface-muted px-4 py-2.5 font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-background"
                >
                  Atur Kategori &amp; Satuan
                </Link>
              </div>
            </section>
          ) : products.length === 0 ? (
            <section
              aria-label="Hasil Filter Kosong"
              className="flex flex-col items-center gap-4 rounded-lg border border-border bg-surface p-12 text-center"
            >
              <span className="flex size-14 items-center justify-center rounded-full border border-border bg-surface-muted text-secondary-text">
                <SearchX className="size-6" aria-hidden="true" />
              </span>
              <div className="flex max-w-md flex-col gap-1">
                <h3 className="font-headline text-title-md text-on-surface">Tidak ada barang yang cocok</h3>
                <p className="font-body text-body-sm text-secondary-text">
                  {appliedSearch
                    ? `Pencarian "${appliedSearch}"${kategoriTerpilih ? ` di kategori ${kategoriTerpilih.name}` : ""} tidak menemukan SKU apa pun. Coba ubah kata kunci atau reset filter.`
                    : "Tidak ada barang pada status stok yang dipilih. Ubah centang status atau reset filter."}
                </p>
              </div>
              <button
                type="button"
                onClick={resetFilter}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded border border-border bg-surface-muted px-4 py-2 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset Filter
              </button>
            </section>
          ) : (
            <>
              {/* Sorotan prioritas */}
              {ringkasan && ringkasan.perluRestok.length > 0 ? (
                <section
                  aria-label="Sorotan Prioritas Stok"
                  className="flex flex-col justify-between gap-3 rounded-lg border border-danger-border bg-surface px-4 py-3 md:flex-row md:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3 md:items-center">
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded bg-danger-soft text-on-danger-soft">
                      <TriangleAlert className="size-4" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-danger px-2 py-0.5 font-label text-label-sm text-on-danger">
                          {ringkasan.perluRestok[0].level === "KRITIS" ? "Prioritas Kritis" : "Perlu Restok"}
                        </span>
                        <span className="font-label text-label-md text-on-surface">{ringkasan.perluRestok[0].name}</span>
                        <span className="font-mono text-mono-sm tabular-nums text-on-danger-soft">
                          ({formatAngka(ringkasan.perluRestok[0].availableStock)} / {formatAngka(ringkasan.perluRestok[0].minStock)}{" "}
                          {ringkasan.perluRestok[0].unit})
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-pretty text-secondary-text">
                        {ringkasan.perluRestok.length > 1
                          ? `Ditambah ${ringkasan.perluRestok.length - 1} barang lain (${ringkasan.perluRestok
                              .slice(1, 3)
                              .map((item) => item.name)
                              .join(", ")}) yang perlu restok segera.`
                          : "Barang ini perlu dipesan ulang segera."}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/transaksi?jenis=IN"
                    className="inline-flex shrink-0 items-center gap-1.5 font-label text-label-sm text-primary hover:underline"
                  >
                    Ajukan restok
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </section>
              ) : null}

              <section
                aria-label="Tabel Daftar Barang"
                className="overflow-hidden rounded-lg border border-border bg-surface"
              >
                <Table>
                  <TableHeader>
                    <TableRow className="bg-surface-muted hover:bg-surface-muted">
                      <TableHead className="py-3.5">SKU</TableHead>
                      <TableHead className="py-3.5">Nama Barang</TableHead>
                      <TableHead className="py-3.5">Kategori</TableHead>
                      <TableHead className="py-3.5 text-right">Stok Tersedia</TableHead>
                      <TableHead className="py-3.5">Satuan</TableHead>
                      <TableHead className="py-3.5">Status</TableHead>
                      <TableHead className="py-3.5 text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {products.map((product) => (
                      <TableRow key={product.id}>
                        <TableCell className="font-mono text-mono-sm tabular-nums text-secondary-text">
                          {product.sku}
                        </TableCell>
                        <TableCell>
                          <Link href={`/barang/${product.id}`} className="font-label hover:text-primary hover:underline">
                            {product.name}
                          </Link>
                        </TableCell>
                        <TableCell className="font-body text-body-sm text-secondary-text">{product.category.name}</TableCell>
                        <TableCell
                          className={`text-right font-mono text-mono-md tabular-nums ${
                            product.level === "KRITIS"
                              ? "text-on-danger-soft"
                              : product.level === "MENIPIS"
                                ? "text-on-warning-soft"
                                : "text-on-surface"
                          }`}
                        >
                          {formatAngka(product.availableStock)}
                        </TableCell>
                        <TableCell className="font-body text-body-sm text-secondary-text">{product.unit.name}</TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-label text-label-sm ${KELAS_LEVEL[product.level]}`}
                          >
                            {LABEL_LEVEL[product.level]}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={`/barang/${product.id}`}
                              aria-label={`Lihat detail ${product.name}`}
                              className="inline-flex size-9 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted hover:text-primary"
                            >
                              <Eye className="size-4" aria-hidden="true" />
                            </Link>
                            {canManage && !product.isArchived ? (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Ubah ${product.name}`}
                                  onClick={() => openEdit(product)}
                                  className="inline-flex size-9 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted hover:text-on-surface"
                                >
                                  <Pencil className="size-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Arsipkan ${product.name}`}
                                  onClick={() => void handleArchive(product)}
                                  className="inline-flex size-9 items-center justify-center rounded text-secondary-text transition-colors duration-state-change hover:bg-surface-muted hover:text-on-danger-soft"
                                >
                                  <Archive className="size-4" aria-hidden="true" />
                                </button>
                              </>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <footer className="flex flex-col justify-between gap-3 border-t border-border bg-surface-muted px-4 py-3.5 sm:flex-row sm:items-center">
                  <p className="font-body text-body-sm tabular-nums text-secondary-text">
                    Menampilkan {mulai}–{selesai} dari {meta.total} barang
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((value) => value - 1)}
                    >
                      Sebelumnya
                    </Button>
                    {Array.from({ length: Math.min(totalPages, 5) }, (_, index) => index + 1).map((number) => (
                      <button
                        key={number}
                        type="button"
                        aria-current={number === page ? "page" : undefined}
                        onClick={() => setPage(number)}
                        className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded px-2.5 font-mono text-mono-sm tabular-nums transition-colors duration-state-change ${
                          number === page
                            ? "bg-primary text-on-primary"
                            : "border border-border bg-surface text-on-surface hover:bg-surface-muted"
                        }`}
                      >
                        {number}
                      </button>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      Berikutnya
                    </Button>
                  </div>
                </footer>
              </section>
            </>
          )}
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <DialogHeader className="flex-row items-start gap-3 border-b border-border pb-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                <PackagePlus className="size-5" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <DialogTitle>{editing ? "Ubah Barang" : "Tambah Barang Baru"}</DialogTitle>
                <DialogDescription>
                  {editing
                    ? "Perbarui data barang. SKU harus unik dan tidak dipakai barang lain."
                    : "Daftarkan SKU baru ke inventaris gudang."}
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sku">Kode SKU *</Label>
                <Input
                  id="sku"
                  required
                  className="font-mono"
                  value={form.sku}
                  onChange={(event) => setForm({ ...form, sku: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="categoryId">Kategori *</Label>
                <Select value={form.categoryId} onValueChange={(value) => setForm({ ...form, categoryId: value })}>
                  <SelectTrigger id="categoryId" className="w-full">
                    <SelectValue placeholder="Pilih kategori" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories
                      .filter((item) => !item.isArchived)
                      .map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Nama Barang *</Label>
              <Input
                id="name"
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="unitId">Satuan *</Label>
                <Select value={form.unitId} onValueChange={(value) => setForm({ ...form, unitId: value })}>
                  <SelectTrigger id="unitId" className="w-full">
                    <SelectValue placeholder="Pilih satuan" />
                  </SelectTrigger>
                  <SelectContent>
                    {units.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="minStock">Stok Minimum *</Label>
                <Input
                  id="minStock"
                  type="text"
                  inputMode="decimal"
                  placeholder="5"
                  className="font-mono tabular-nums"
                  value={form.minStock}
                  onChange={(event) => setForm({ ...form, minStock: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="expiryWarningDays">Peringatan (hari)</Label>
                <Input
                  id="expiryWarningDays"
                  type="text"
                  inputMode="numeric"
                  placeholder="30"
                  className="font-mono tabular-nums"
                  value={form.expiryWarningDays}
                  onChange={(event) => setForm({ ...form, expiryWarningDays: event.target.value })}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Barang"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
