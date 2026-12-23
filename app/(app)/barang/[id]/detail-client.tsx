"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";

type Product = {
  id: string;
  sku: string;
  name: string;
  minStock: number;
  expiryWarningDays: number;
  isArchived: boolean;
  availableStock: number;
  category: { name: string };
  unit: { code: string; name: string; allowDecimal: boolean };
};

type Batch = {
  id: string;
  batchCode: string;
  expiryDate: string | null;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  isExpired: boolean;
};

type PriceHistory = {
  id: string;
  date: string;
  transactionType: string;
  supplierName: string | null;
  batchCode: string;
  quantity: number;
  purchasePrice: number | null;
};

const HARI = 24 * 60 * 60 * 1000;

const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

function formatTanggal(value: string | null): string {
  if (!value) return "-";
  return FORMAT_TANGGAL.format(new Date(value));
}

/** Sisa hari kedaluwarsa relatif hari ini WIB (negatif = sudah lewat). */
function hariTersisa(value: string | null): number | null {
  if (!value) return null;
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const hariIni = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
  return Math.round((new Date(value).getTime() - hariIni.getTime()) / HARI);
}

export default function DetailBarang({ id }: { id: string }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [prices, setPrices] = useState<PriceHistory[]>([]);
  const [canSeePrices, setCanSeePrices] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        const [productResult, batchesResult] = await Promise.all([
          apiFetch<{ product: Product }>(`/api/v1/products/${id}`),
          apiFetch<{ data: Batch[] }>(`/api/v1/products/${id}/batches`),
        ]);
        if (ignore) return;
        setProduct(productResult.product);
        setBatches(batchesResult.data);

        const me = await apiFetch<{ user: { role: string } }>("/api/v1/me");
        if (ignore) return;
        const isManager = me.user.role === "OWNER" || me.user.role === "ADMIN";
        setCanSeePrices(isManager);

        if (isManager) {
          const priceResult = await apiFetch<{ data: PriceHistory[] }>(`/api/v1/products/${id}/price-history`);
          if (!ignore) setPrices(priceResult.data);
        }
      } catch (caught) {
        if (!ignore) setError(caught instanceof Error ? caught.message : "Gagal memuat detail barang.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void load();

    return () => {
      ignore = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Memuat detail barang">
        <div className="h-48 w-full animate-pulse rounded-lg bg-surface-muted" />
        <div className="h-64 w-full animate-pulse rounded-lg bg-surface-muted" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="alert"
          className="flex flex-col gap-1.5 rounded-lg border border-danger-border bg-danger-soft p-4"
        >
          <h2 className="font-label text-label-md text-on-danger-soft">Gagal memuat detail barang</h2>
          <p className="font-body text-body-sm text-on-danger-soft">{error ?? "Barang tidak ditemukan."}</p>
        </div>
        <Button asChild variant="outline" className="w-fit">
          <Link href="/barang">
            <ArrowLeft className="size-4" />
            Kembali ke daftar barang
          </Link>
        </Button>
      </div>
    );
  }

  const fisik = batches.reduce((sum, batch) => sum + batch.quantity, 0);
  const dibooking = batches.reduce((sum, batch) => sum + batch.reservedQuantity, 0);
  const hargaTerakhir = prices.find((price) => price.purchasePrice !== null);
  const statusStok =
    product.isArchived
      ? { label: "Diarsipkan", kelas: "bg-sidebar-hover text-sidebar-muted" }
      : product.availableStock <= 0
        ? { label: "Stok Kritis", kelas: "bg-danger text-on-danger" }
        : product.availableStock <= product.minStock
          ? { label: "Stok Menipis", kelas: "bg-warning text-on-warning" }
          : { label: "Stok Aman", kelas: "bg-accent text-on-accent" };

  let fefo = 0;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/barang"
        className="inline-flex w-fit items-center gap-1.5 font-label text-label-sm text-secondary-text hover:text-primary hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Kembali ke Daftar Barang
      </Link>

      {/* Profil barang dan ringkasan stok */}
      <section aria-label="Ringkasan Detail Barang" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex h-full flex-col justify-between gap-5 rounded-lg bg-sidebar p-6 text-on-sidebar lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-sidebar-hover px-2.5 py-0.5 font-label text-label-sm text-sidebar-muted">
                  {product.category.name}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${statusStok.kelas}`}>
                  {statusStok.label}
                </span>
              </div>
              <h2 className="mt-1 font-headline text-headline-md text-on-sidebar">{product.name}</h2>
              <p className="font-mono text-mono-sm tabular-nums text-sidebar-muted">
                SKU: {product.sku} · Satuan: {product.unit.name} (
                {product.unit.allowDecimal ? "boleh desimal" : "bilangan bulat"})
              </p>
            </div>
            <div className="text-right">
              <span className="font-label text-label-sm text-sidebar-muted">Tersedia Saat Ini</span>
              <div className="font-mono text-mono-display tabular-nums text-on-sidebar">
                {formatAngka(product.availableStock)}{" "}
                <span className="font-body text-body-sm text-sidebar-muted">{product.unit.code}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-sidebar-hover pt-4">
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Stok Fisik Total</span>
              <p className="font-mono text-title-md tabular-nums text-on-sidebar">
                {formatAngka(fisik)} {product.unit.code}
              </p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Sedang Dibooking</span>
              <p className="font-mono text-title-md tabular-nums text-warning">
                {formatAngka(dibooking)} {product.unit.code}
              </p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Batas Minimum</span>
              <p className="font-mono text-title-md tabular-nums text-on-sidebar">
                {formatAngka(product.minStock)} {product.unit.code}
              </p>
            </div>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-headline text-title-md text-on-surface">Aturan Penyimpanan</h3>
            <span className="rounded bg-primary-soft px-2.5 py-0.5 font-label text-label-sm text-primary">FEFO Aktif</span>
          </div>
          <dl className="grid grid-cols-2 gap-4 text-body-sm">
            <div>
              <dt className="font-label text-label-sm text-secondary-text">Peringatan Kedaluwarsa</dt>
              <dd className="mt-0.5 font-mono text-mono-md tabular-nums text-on-surface">
                {product.expiryWarningDays} hari sebelum
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-secondary-text">Batch Aktif</dt>
              <dd className="mt-0.5 font-mono text-mono-md tabular-nums text-on-surface">{batches.length} batch</dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-secondary-text">Supplier Utama</dt>
              <dd className="mt-0.5 font-label text-label-md text-on-surface">
                {hargaTerakhir?.supplierName ?? "Belum ada data"}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-secondary-text">Harga Beli Terakhir</dt>
              <dd className="mt-0.5 font-mono text-mono-md tabular-nums text-on-surface">
                {hargaTerakhir?.purchasePrice === null || hargaTerakhir?.purchasePrice === undefined
                  ? "-"
                  : `Rp ${formatAngka(hargaTerakhir.purchasePrice)} / ${product.unit.code}`}
              </dd>
            </div>
          </dl>
          {product.isArchived ? (
            <div className="flex items-center gap-2.5 rounded border border-warning-border bg-warning-soft p-3 text-body-sm text-on-warning-soft">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>Barang ini diarsipkan sehingga tidak bisa dipakai untuk transaksi baru.</span>
            </div>
          ) : null}
        </article>
      </section>

      {/* Stok per batch */}
      <section aria-label="Stok per Batch" className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-title-md text-on-surface">Stok per Batch (Urutan FEFO)</h2>
            <p className="font-body text-body-sm text-secondary-text">
              Batch paling cepat kedaluwarsa diprioritaskan keluar lebih dulu.
            </p>
          </div>
          <span className="rounded border border-border bg-surface-muted px-2.5 py-1 font-mono text-mono-sm tabular-nums text-secondary-text">
            {batches.length} batch
          </span>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="bg-surface-muted hover:bg-surface-muted">
              <TableHead className="py-3">Kode Batch</TableHead>
              <TableHead className="py-3">Kedaluwarsa</TableHead>
              <TableHead className="py-3 text-right">Jumlah Fisik</TableHead>
              <TableHead className="py-3 text-right">Dibooking</TableHead>
              <TableHead className="py-3 text-right">Tersedia</TableHead>
              <TableHead className="py-3 text-right">Status Batch</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="font-body text-body-sm text-secondary-text">
                  Belum ada batch untuk barang ini.
                </TableCell>
              </TableRow>
            ) : (
              batches.map((batch) => {
                const sisa = hariTersisa(batch.expiryDate);
                const hampir = !batch.isExpired && sisa !== null && sisa <= product.expiryWarningDays;
                const fefoRank = batch.isExpired ? null : fefo + 1;
                if (!batch.isExpired) fefo += 1;

                return (
                  <TableRow key={batch.id} className={batch.isExpired ? "bg-danger-soft/20" : undefined}>
                    <TableCell className="font-mono text-mono-sm font-semibold tabular-nums text-primary">
                      {batch.batchCode}
                    </TableCell>
                    <TableCell
                      className={`font-mono text-mono-sm tabular-nums ${
                        batch.isExpired ? "text-on-danger-soft" : "text-on-surface"
                      }`}
                    >
                      {formatTanggal(batch.expiryDate)}
                      {hampir ? (
                        <span className="ml-1.5 inline-flex rounded-full bg-warning-soft px-2 py-0.5 font-label text-label-sm text-on-warning-soft">
                          {sisa} hari
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right font-mono text-mono-sm tabular-nums">
                      {formatAngka(batch.quantity)} {product.unit.code}
                    </TableCell>
                    <TableCell className="text-right font-mono text-mono-sm tabular-nums text-on-warning-soft">
                      {formatAngka(batch.reservedQuantity)} {product.unit.code}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono text-mono-sm font-semibold tabular-nums ${
                        batch.availableQuantity === 0 ? "text-secondary-text" : "text-on-surface"
                      }`}
                    >
                      {formatAngka(batch.availableQuantity)} {product.unit.code}
                    </TableCell>
                    <TableCell className="text-right">
                      {batch.isExpired ? (
                        <span className="inline-flex rounded-full bg-danger-soft px-2.5 py-0.5 font-label text-label-sm text-on-danger-soft">
                          Kedaluwarsa
                        </span>
                      ) : hampir ? (
                        <span className="inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 font-label text-label-sm text-on-warning-soft">
                          Hampir Kedaluwarsa
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-success-soft px-2.5 py-0.5 font-label text-label-sm text-on-success-soft">
                          Layak{fefoRank === 1 ? " (FEFO #1)" : ""}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </section>

      {/* Riwayat harga beli (Owner/Admin) */}
      {canSeePrices ? (
        <section aria-label="Riwayat Harga Beli" className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex items-center gap-2.5 border-b border-border px-6 py-4">
            <h2 className="font-headline text-title-md text-on-surface">Riwayat Harga Beli</h2>
            <span className="rounded bg-sand px-2 py-0.5 font-label text-label-sm text-on-sand">
              Khusus Owner &amp; Admin
            </span>
          </div>
          <Table>
            <TableHeader>
              <TableRow className="bg-surface-muted hover:bg-surface-muted">
                <TableHead className="py-3">Tanggal</TableHead>
                <TableHead className="py-3">Batch</TableHead>
                <TableHead className="py-3">Supplier</TableHead>
                <TableHead className="py-3 text-right">Jumlah Masuk</TableHead>
                <TableHead className="py-3 text-right">Harga Beli / Satuan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="font-body text-body-sm text-secondary-text">
                    Belum ada riwayat harga beli.
                  </TableCell>
                </TableRow>
              ) : (
                prices.map((price) => (
                  <TableRow key={price.id}>
                    <TableCell className="font-mono text-mono-sm tabular-nums text-secondary-text">
                      {formatTanggal(price.date)}
                    </TableCell>
                    <TableCell className="font-mono text-mono-sm tabular-nums text-primary">{price.batchCode}</TableCell>
                    <TableCell className="font-label text-label-md text-on-surface">{price.supplierName ?? "-"}</TableCell>
                    <TableCell className="text-right font-mono text-mono-sm tabular-nums">
                      {formatAngka(price.quantity)} {product.unit.code}
                    </TableCell>
                    <TableCell className="text-right font-mono text-mono-sm font-semibold tabular-nums text-on-surface">
                      {price.purchasePrice === null ? "-" : `Rp ${formatAngka(price.purchasePrice)}`}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-lg border border-border bg-surface-muted px-4 py-3 font-body text-body-sm text-secondary-text">
          <Info className="size-4 shrink-0" aria-hidden="true" />
          Riwayat harga beli hanya dapat dilihat oleh Owner dan Admin.
        </p>
      )}
    </div>
  );
}
