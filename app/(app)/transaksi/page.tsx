"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Eye,
  GitCommitVertical,
  Lock,
  PackagePlus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { JENIS_TRANSAKSI, OUT_REASON_LABEL, kodeTransaksi } from "@/lib/jenis-transaksi";
import FormKeluar from "./form-keluar";
import FormKoreksi from "./form-koreksi";
import FormMasuk from "./form-masuk";

type Product = {
  id: string;
  sku: string;
  name: string;
  isArchived: boolean;
  availableStock: number;
  unit: { code: string; name: string; allowDecimal: boolean };
};

type Supplier = { id: string; name: string; isArchived: boolean };

type Transaction = {
  id: string;
  type: string;
  status: string;
  supplier: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string };
  items: {
    id: string;
    quantity: number;
    batchCode: string;
    direction: string;
    reason: string | null;
    product: { name: string; sku: string; unit: { name: string } };
  }[];
  createdAt: string;
  rejectionReason: string | null;
  cancelReason: string | null;
};

type Meta = { page: number; pageSize: number; total: number };

type Summary = {
  totalBulanIni: number;
  masuk: number;
  keluar: number;
  koreksi: number;
  disetujui: number;
  persenDisetujui: number;
  menunggu: number;
  menungguMasuk: number;
  menungguKeluar: number;
  menungguKoreksi: number;
  ditolakBatal: number;
  stokDibooking: number;
  pendingTerlama: {
    id: string;
    code: string;
    type: string;
    requesterName: string;
    createdAt: string;
    item: { name: string; quantity: number; unit: string } | null;
  } | null;
};

const PAGE_SIZE = 20;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

const KELAS_STATUS: Record<string, string> = {
  PENDING: "bg-warning-soft text-on-warning-soft",
  APPROVED: "bg-success-soft text-on-success-soft",
  REJECTED: "bg-danger-soft text-on-danger-soft",
  CANCELLED: "bg-surface-muted text-secondary-text",
};

const KELAS_JENIS: Record<string, string> = {
  IN: "bg-primary-soft text-primary",
  OUT: "bg-sand text-on-sand",
  ADJUSTMENT: "border border-border bg-surface-muted text-on-surface",
  OPENING: "border border-border bg-surface-muted text-on-surface",
};

const JENIS_FILTER: { key: string; label: string; types: string[] }[] = [
  { key: "in", label: "Barang Masuk", types: ["IN"] },
  { key: "out", label: "Barang Keluar", types: ["OUT"] },
  { key: "lainnya", label: "Koreksi & Awal", types: ["ADJUSTMENT", "OPENING"] },
];

const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

const FORMAT_WAKTU = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

function tanggalPanjang(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export default function TransaksiPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [role, setRole] = useState("");
  const [myId, setMyId] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [jenis, setJenis] = useState<string[]>(JENIS_FILTER.map((item) => item.key));
  const [status, setStatus] = useState("all");
  const [tampilan, setTampilan] = useState<"tabel" | "linimasa">("tabel");
  const [formMode, setFormMode] = useState<"in" | "out" | "koreksi" | "opening" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const jenisKey = jenis.join(",");
  const filterAktif =
    Boolean(appliedSearch) || status !== "all" || jenisKey !== JENIS_FILTER.map((item) => item.key).join(",");
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchTransactions = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (appliedSearch) params.set("search", appliedSearch);
    if (status !== "all") params.set("status", status);
    const types = JENIS_FILTER.filter((item) => jenis.includes(item.key)).flatMap((item) => item.types);
    if (types.length > 0) params.set("types", types.join(","));

    return apiFetch<{ data: Transaction[]; meta: Meta; summary: Summary }>(`/api/v1/transactions?${params}`);
  }, [page, appliedSearch, status, jenis]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchTransactions();
      setTransactions(result.data);
      setMeta(result.meta);
      setSummary(result.summary);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat daftar transaksi.");
    } finally {
      setLoading(false);
    }
  }, [fetchTransactions]);

  useEffect(() => {
    let ignore = false;

    Promise.all([
      fetchTransactions(),
      apiFetch<{ user: { id: string; role: string } }>("/api/v1/me"),
      apiFetch<{ data: Product[] }>("/api/v1/products?pageSize=100"),
      apiFetch<{ data: Supplier[] }>("/api/v1/suppliers"),
    ])
      .then(([list, me, productResult, supplierResult]) => {
        if (ignore) return;
        setTransactions(list.data);
        setMeta(list.meta);
        setSummary(list.summary);
        setRole(me.user.role);
        setMyId(me.user.id);
        setProducts(productResult.data);
        setSuppliers(supplierResult.data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat daftar transaksi.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [fetchTransactions]);

  async function cancel(transactionId: string) {
    setError(null);
    try {
      await apiFetch(`/api/v1/transactions/${transactionId}/cancel`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal membatalkan pengajuan.");
    }
  }

  function toggleJenis(key: string) {
    setJenis((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
    setPage(1);
  }

  function resetFilter() {
    setSearch("");
    setAppliedSearch("");
    setStatus("all");
    setJenis(JENIS_FILTER.map((item) => item.key));
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  const mulai = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const selesai = Math.min(meta.page * meta.pageSize, meta.total);

  const perHari = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const transaction of transactions) {
      const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(transaction.createdAt));
      groups.set(key, [...(groups.get(key) ?? []), transaction]);
    }
    return [...groups.entries()];
  }, [transactions]);

  const ringkasan = summary;
  const totalBulanIni = ringkasan?.totalBulanIni ?? 0;
  const totalMasuk = ringkasan?.masuk ?? 0;
  const totalKeluar = ringkasan?.keluar ?? 0;
  const totalKoreksi = ringkasan?.koreksi ?? 0;
  const persen = (nilai: number) => (totalBulanIni === 0 ? 0 : Math.round((nilai / totalBulanIni) * 100));

  if (error && !summary) {
    return (
      <section
        aria-label="Gagal Memuat Transaksi"
        className="flex flex-col items-center gap-5 rounded-lg border border-border bg-surface p-12 text-center"
      >
        <span className="flex size-14 items-center justify-center rounded-full bg-danger-soft text-on-danger-soft">
          <TriangleAlert className="size-7" aria-hidden="true" />
        </span>
        <div className="flex max-w-md flex-col gap-1.5">
          <h2 className="font-headline text-headline-md text-on-surface">Gagal memuat daftar transaksi</h2>
          <p className="font-body text-body-md text-pretty text-secondary-text">
            Terjadi gangguan sementara saat mengambil data transaksi. Periksa koneksi jaringan Anda lalu coba muat ulang.
          </p>
        </div>
        <Button onClick={() => void load()}>Coba Muat Ulang</Button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}

      {/* Ringkasan transaksi */}
      <section aria-label="Ringkasan Transaksi" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex h-full flex-col justify-between gap-5 rounded-lg bg-sidebar p-6 text-on-sidebar lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-label text-label-md text-sidebar-muted">Total Transaksi Bulan Ini</h2>
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-mono text-mono-display tabular-nums">{totalBulanIni}</span>
                <span className="font-body text-body-sm text-sidebar-muted">pergerakan stok tercatat</span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-sidebar-hover px-3 py-1 font-label text-label-sm tabular-nums text-on-sidebar">
              {ringkasan?.persenDisetujui ?? 0}% disetujui
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-sidebar-hover">
              <div className="h-full bg-accent" style={{ width: `${persen(totalMasuk)}%` }} />
              <div className="h-full bg-sand" style={{ width: `${persen(totalKeluar)}%` }} />
              <div className="h-full bg-warning" style={{ width: `${persen(totalKoreksi)}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sidebar-hover pt-2 font-body text-label-sm tabular-nums text-sidebar-muted">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-accent" />
                  {totalMasuk} Barang Masuk
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-sand" />
                  {totalKeluar} Barang Keluar
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-warning" />
                  {totalKoreksi} Koreksi &amp; Awal
                </span>
              </div>
              <span>{FORMAT_TANGGAL.format(new Date())}</span>
            </div>
          </div>
        </article>

        <div className="flex h-full flex-col gap-4 lg:col-span-5">
          <article className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-warning-soft text-on-warning-soft">
                <Clock className="size-5" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-col">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-headline-lg tabular-nums text-on-surface">
                    {ringkasan?.menunggu ?? 0}
                  </span>
                  <h2 className="font-label text-label-md text-on-surface">Menunggu Persetujuan</h2>
                </div>
                <p className="font-body text-label-sm tabular-nums text-secondary-text">
                  {ringkasan?.menungguMasuk ?? 0} masuk · {ringkasan?.menungguKeluar ?? 0} keluar ·{" "}
                  {ringkasan?.menungguKoreksi ?? 0} koreksi
                </p>
              </div>
            </div>
            {role === "OWNER" || role === "ADMIN" ? (
              <Link
                href="/persetujuan"
                className="inline-flex shrink-0 items-center gap-1.5 rounded border border-border bg-surface-muted px-3 py-2 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
              >
                Tinjau
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </article>

          <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-12">
            <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface-muted p-4 sm:col-span-7">
              <div className="flex items-start justify-between gap-2">
                <h2 className="truncate font-label text-label-sm text-secondary-text">Stok Dibooking FEFO</h2>
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded bg-sand text-on-sand">
                  <Lock className="size-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-headline-lg tabular-nums text-on-surface">
                  {formatAngka(ringkasan?.stokDibooking ?? 0)}
                </span>
                <span className="font-body text-label-sm text-secondary-text">unit tertahan</span>
              </div>
            </article>

            <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface p-4 sm:col-span-5">
              <h2 className="font-label text-label-sm text-secondary-text">Ditolak / Batal</h2>
              <div className="flex flex-col">
                <span className="font-mono text-headline-lg tabular-nums text-on-danger-soft">
                  {ringkasan?.ditolakBatal ?? 0}
                </span>
                <span className="font-body text-label-sm text-secondary-text">Bulan ini</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Rail filter dan aksi cepat */}
        <aside aria-label="Filter dan Aksi Cepat" className="flex flex-col gap-4 xl:sticky xl:top-6 xl:col-span-3">
          <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md text-on-surface">Filter</h2>
              <button type="button" onClick={resetFilter} className="font-label text-label-sm text-primary hover:underline">
                Reset
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cari-trx">Cari TRX / Barang</Label>
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 size-4 text-secondary-text" aria-hidden="true" />
                <Input
                  id="cari-trx"
                  type="search"
                  placeholder="TRX-0244 atau nama..."
                  className="pl-9"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              <span className="font-label text-label-sm text-secondary-text">Jenis Transaksi</span>
              {JENIS_FILTER.map((item) => (
                <label key={item.key} className="flex cursor-pointer items-center justify-between gap-2 py-1">
                  <span className="flex items-center gap-2 font-body text-body-sm text-on-surface">
                    <input
                      type="checkbox"
                      className="size-4 rounded border-border accent-primary"
                      checked={jenis.includes(item.key)}
                      onChange={() => toggleJenis(item.key)}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                    {item.key === "in" ? totalMasuk : item.key === "out" ? totalKeluar : totalKoreksi}
                  </span>
                </label>
              ))}
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              <Label htmlFor="status-trx">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => {
                  setStatus(value);
                  setPage(1);
                }}
              >
                <SelectTrigger id="status-trx" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status ({meta.total})</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="APPROVED">Disetujui</SelectItem>
                  <SelectItem value="REJECTED">Ditolak</SelectItem>
                  <SelectItem value="CANCELLED">Dibatalkan</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
            <h2 className="font-headline text-title-sm text-on-surface">Catat Jenis Transaksi</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormMode("in")}
                className="flex flex-col items-start gap-2 rounded border border-border bg-background p-3 text-left transition-colors hover:border-primary"
              >
                <span className="flex size-8 items-center justify-center rounded bg-primary-soft text-primary">
                  <ArrowDownLeft className="size-4" aria-hidden="true" />
                </span>
                <span className="font-label text-label-sm text-on-surface">Masuk</span>
              </button>
              <button
                type="button"
                onClick={() => setFormMode("out")}
                className="flex flex-col items-start gap-2 rounded border border-border bg-background p-3 text-left transition-colors hover:border-primary"
              >
                <span className="flex size-8 items-center justify-center rounded bg-sand text-on-sand">
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </span>
                <span className="font-label text-label-sm text-on-surface">Keluar</span>
              </button>
              {role === "OWNER" || role === "ADMIN" ? (
                <button
                  type="button"
                  onClick={() => setFormMode("koreksi")}
                  className="flex flex-col items-start gap-2 rounded border border-border bg-background p-3 text-left transition-colors hover:border-primary"
                >
                  <span className="flex size-8 items-center justify-center rounded border border-border bg-surface-muted text-on-surface">
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                  </span>
                  <span className="font-label text-label-sm text-on-surface">Koreksi</span>
                </button>
              ) : null}
              {role === "OWNER" ? (
                <button
                  type="button"
                  onClick={() => setFormMode("opening")}
                  className="flex flex-col items-start gap-2 rounded border border-border bg-background p-3 text-left transition-colors hover:border-primary"
                >
                  <span className="flex size-8 items-center justify-center rounded border border-border bg-surface-muted text-on-surface">
                    <PackagePlus className="size-4" aria-hidden="true" />
                  </span>
                  <span className="font-label text-label-sm text-on-surface">Stok Awal</span>
                </button>
              ) : null}
            </div>
          </section>
        </aside>

        {/* Konten utama */}
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-9">
          <section
            aria-label="Sorotan dan Pilihan Tampilan"
            className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
          >
            {ringkasan?.pendingTerlama ? (
              <div className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg border border-warning-border bg-surface px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex shrink-0 items-center rounded-full bg-warning px-2 py-0.5 font-label text-label-sm text-on-warning">
                    Pending Terlama
                  </span>
                  <span className="truncate font-body text-body-sm text-on-surface">
                    {ringkasan.pendingTerlama.code} · {ringkasan.pendingTerlama.item?.name ?? "-"} (
                    {formatAngka(ringkasan.pendingTerlama.item?.quantity ?? 0)}{" "}
                    {ringkasan.pendingTerlama.item?.unit ?? ""}) oleh {ringkasan.pendingTerlama.requesterName}
                  </span>
                </div>
                <Link
                  href="/persetujuan"
                  className="inline-flex shrink-0 items-center gap-1 font-label text-label-sm text-primary hover:underline"
                >
                  Putuskan
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="flex-1" />
            )}

            <div
              role="tablist"
              aria-label="Mode tampilan daftar transaksi"
              className="inline-flex shrink-0 rounded-lg border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tampilan === "tabel"}
                onClick={() => setTampilan("tabel")}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded px-3 font-label text-label-sm transition-colors ${
                  tampilan === "tabel" ? "bg-primary text-on-primary" : "text-secondary-text hover:text-on-surface"
                }`}
              >
                <Table2 className="size-4" aria-hidden="true" />
                Tabel
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tampilan === "linimasa"}
                onClick={() => setTampilan("linimasa")}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded px-3 font-label text-label-sm transition-colors ${
                  tampilan === "linimasa" ? "bg-primary text-on-primary" : "text-secondary-text hover:text-on-surface"
                }`}
              >
                <GitCommitVertical className="size-4" aria-hidden="true" />
                Linimasa
              </button>
            </div>
          </section>

          {loading ? (
            <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6" aria-busy="true">
              <div className="h-5 w-40 animate-pulse rounded-md bg-surface-muted" />
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-12 w-full animate-pulse rounded-md bg-surface-muted" />
              ))}
            </section>
          ) : transactions.length === 0 ? (
            <section
              aria-label="Belum Ada Transaksi"
              className="flex flex-col items-center gap-5 rounded-lg border border-border bg-surface p-12 text-center"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
                <GitCommitVertical className="size-7" aria-hidden="true" />
              </span>
              <div className="flex max-w-md flex-col gap-1.5">
                <h2 className="font-headline text-title-md text-on-surface">
                  {filterAktif ? "Tidak ada transaksi yang cocok" : "Belum ada transaksi"}
                </h2>
                <p className="font-body text-body-sm text-secondary-text">
                  {filterAktif
                    ? "Ubah kata kunci atau reset filter untuk melihat transaksi lainnya."
                    : "Catat barang masuk, barang keluar, atau koreksi stok lewat tombol di panel kiri."}
                </p>
              </div>
              {filterAktif ? (
                <Button variant="outline" onClick={resetFilter}>
                  <RotateCcw className="size-4" />
                  Reset Filter
                </Button>
              ) : null}
            </section>
          ) : tampilan === "tabel" ? (
            <section aria-label="Tabel Transaksi" className="overflow-hidden rounded-lg border border-border bg-surface">
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-muted hover:bg-surface-muted">
                    <TableHead className="py-3.5">ID</TableHead>
                    <TableHead className="py-3.5">Jenis</TableHead>
                    <TableHead className="py-3.5">Item Utama</TableHead>
                    <TableHead className="py-3.5">Pengaju</TableHead>
                    <TableHead className="py-3.5">Status</TableHead>
                    <TableHead className="py-3.5 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => {
                    const utama = transaction.items[0];
                    return (
                      <TableRow key={transaction.id}>
                        <TableCell className="whitespace-nowrap font-mono text-mono-sm font-semibold tabular-nums text-primary">
                          {kodeTransaksi(transaction.id)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`rounded px-2 py-0.5 font-label text-label-sm ${KELAS_JENIS[transaction.type] ?? "bg-surface-muted text-secondary-text"}`}
                          >
                            {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
                          </span>
                        </TableCell>
                        <TableCell>
                          <p className="font-label text-label-md text-on-surface">
                            {utama ? `${utama.product.name} (${formatAngka(utama.quantity)} {utama.product.unit.name})` : "-"}
                            {transaction.items.length > 1 ? ` + ${transaction.items.length - 1} item` : ""}
                          </p>
                          <p className="font-body text-body-sm text-secondary-text">
                            {transaction.type === "OUT" && utama?.reason
                              ? `${OUT_REASON_LABEL[utama.reason] ?? utama.reason} · `
                              : transaction.supplier
                                ? `${transaction.supplier.name} · `
                                : ""}
                            {FORMAT_WAKTU.format(new Date(transaction.createdAt))}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-body text-body-sm text-on-surface">
                          {transaction.createdBy.name}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 font-label text-label-sm ${KELAS_STATUS[transaction.status] ?? ""}`}
                          >
                            {STATUS_LABEL[transaction.status] ?? transaction.status}
                          </span>
                          {transaction.rejectionReason ? (
                            <p className="mt-0.5 font-body text-label-sm text-on-danger-soft">
                              Ditolak: {transaction.rejectionReason}
                            </p>
                          ) : null}
                          {transaction.cancelReason ? (
                            <p className="mt-0.5 font-body text-label-sm text-secondary-text">
                              Dibatalkan: {transaction.cancelReason}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={`/transaksi/${transaction.id}`}
                              aria-label={`Lihat detail ${kodeTransaksi(transaction.id)}`}
                              className="inline-flex size-8 items-center justify-center rounded border border-border text-on-surface transition-colors hover:bg-background"
                            >
                              <Eye className="size-4" aria-hidden="true" />
                            </Link>
                            {transaction.status === "PENDING" && transaction.createdBy.id === myId ? (
                              <button
                                type="button"
                                aria-label={`Batalkan ${kodeTransaksi(transaction.id)}`}
                                onClick={() => void cancel(transaction.id)}
                                className="inline-flex size-8 items-center justify-center rounded border border-danger-soft bg-danger-soft text-on-danger-soft transition-colors hover:opacity-90"
                              >
                                <X className="size-4" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <footer className="flex flex-col justify-between gap-3 border-t border-border bg-surface px-4 py-3 sm:flex-row sm:items-center">
                <span className="font-body text-body-sm tabular-nums text-secondary-text">
                  Menampilkan {mulai}–{selesai} dari {meta.total} transaksi
                </span>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                    Sebelumnya
                  </Button>
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, index) => index + 1).map((number) => (
                    <button
                      key={number}
                      type="button"
                      aria-current={number === page ? "page" : undefined}
                      onClick={() => setPage(number)}
                      className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded px-2.5 font-mono text-mono-sm tabular-nums transition-colors ${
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
          ) : (
            <section aria-label="Linimasa Transaksi Harian" className="flex flex-col gap-5">
              {perHari.map(([tanggal, items]) => (
                <div key={tanggal} className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-headline text-title-sm text-on-surface">{tanggalPanjang(items[0].createdAt)}</h3>
                    <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                      {items.length} transaksi
                    </span>
                  </div>
                  <div className="relative flex flex-col gap-3 border-l-2 border-border pl-6">
                    {items.map((transaction) => (
                      <article
                        key={transaction.id}
                        className="relative flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center"
                      >
                        <span
                          className={`absolute -left-[31px] top-5 size-3 rounded-full ring-4 ring-background ${
                            transaction.status === "PENDING" ? "bg-warning" : "bg-accent"
                          }`}
                          aria-hidden="true"
                        />
                        <div>
                          <div className="mb-1 flex items-center gap-2">
                            <span className="font-mono text-mono-sm font-semibold tabular-nums text-primary">
                              {kodeTransaksi(transaction.id)}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-label text-label-sm ${KELAS_JENIS[transaction.type] ?? ""}`}
                            >
                              {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
                            </span>
                            <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                              {FORMAT_WAKTU.format(new Date(transaction.createdAt))}
                            </span>
                          </div>
                          <p className="font-label text-label-md text-on-surface">
                            {transaction.items[0]
                              ? `${transaction.items[0].product.name} (${formatAngka(transaction.items[0].quantity)} ${transaction.items[0].product.unit.name})`
                              : "-"}
                          </p>
                          <p className="font-body text-body-sm text-secondary-text">
                            Pengaju: {transaction.createdBy.name}
                          </p>
                        </div>
                        <span
                          className={`inline-flex self-start rounded-full px-2.5 py-1 font-label text-label-sm sm:self-center ${KELAS_STATUS[transaction.status] ?? ""}`}
                        >
                          {STATUS_LABEL[transaction.status] ?? transaction.status}
                        </span>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      {/* Drawer form transaksi */}
      <Dialog open={formMode !== null} onOpenChange={(open) => !open && setFormMode(null)}>
        <DialogContent
          showCloseButton={false}
          className="left-auto right-0 top-0 flex max-h-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-y-0 border-r-0 p-0 sm:max-w-xl"
        >
          <header className="flex items-center justify-between gap-4 border-b border-border bg-surface-muted px-6 py-5">
            <div className="flex items-center gap-3">
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
                  formMode === "out" ? "bg-sand text-on-sand" : "bg-primary-soft text-primary"
                }`}
              >
                {formMode === "out" ? (
                  <ArrowUpRight className="size-5" aria-hidden="true" />
                ) : (
                  <PackagePlus className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="flex flex-col gap-0.5">
                <h2 className="font-headline text-title-lg text-on-surface">
                  {formMode === "in"
                    ? "Ajukan Barang Masuk"
                    : formMode === "out"
                      ? "Ajukan Barang Keluar"
                      : formMode === "koreksi"
                        ? "Ajukan Koreksi Stok"
                        : "Input Stok Awal"}
                </h2>
                <p className="font-body text-body-sm text-secondary-text">
                  {formMode === "out"
                    ? "Stok akan dibooking otomatis hingga pengajuan disetujui."
                    : formMode === "koreksi"
                      ? "Koreksi satu batch, alasan wajib diisi. Stok berubah setelah disetujui."
                      : formMode === "opening"
                        ? "Hanya Owner. Langsung tersimpan tanpa perlu persetujuan."
                        : "Stok baru berubah setelah pengajuan disetujui."}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup panel"
              onClick={() => setFormMode(null)}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded border border-border bg-surface text-secondary-text transition-colors hover:text-on-surface"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto">
            {formMode === "in" ? (
              <FormMasuk products={products} suppliers={suppliers} mode="in" onSelesai={() => void load()} />
            ) : null}
            {formMode === "out" ? <FormKeluar products={products} onSelesai={() => void load()} /> : null}
            {formMode === "koreksi" ? <FormKoreksi products={products} onSelesai={() => void load()} /> : null}
            {formMode === "opening" ? (
              <FormMasuk products={products} suppliers={suppliers} mode="opening" onSelesai={() => void load()} />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
