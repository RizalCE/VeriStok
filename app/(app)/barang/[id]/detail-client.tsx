"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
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

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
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
      <main className="flex flex-1 items-center justify-center p-4 text-muted-foreground">Memuat...</main>
    );
  }

  if (error || !product) {
    return (
      <main className="flex flex-1 flex-col gap-3 p-4">
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error ?? "Barang tidak ditemukan."}
        </p>
        <Button asChild variant="outline" className="w-fit">
          <Link href="/barang">Kembali ke daftar barang</Link>
        </Button>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Link href="/barang" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            ← Barang
          </Link>
          <h1 className="text-2xl font-semibold text-teal-dark">{product.name}</h1>
          <p className="text-muted-foreground">
            SKU <span className="font-mono">{product.sku}</span> · {product.category.name} · {product.unit.name}
          </p>
        </div>
        {product.isArchived ? <Badge variant="secondary">Diarsipkan</Badge> : <Badge>Aktif</Badge>}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-muted-foreground">Stok tersedia</p>
          <p className="font-mono text-2xl tabular-nums">{product.availableStock}</p>
          <p className="text-xs text-muted-foreground">{product.unit.name}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-muted-foreground">Stok minimum</p>
          <p className="font-mono text-2xl tabular-nums">{product.minStock}</p>
          <p className="text-xs text-muted-foreground">Peringatan stok menipis</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-muted-foreground">Peringatan kedaluwarsa</p>
          <p className="font-mono text-2xl tabular-nums">{product.expiryWarningDays}</p>
          <p className="text-xs text-muted-foreground">Hari sebelum kedaluwarsa</p>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-teal-dark">Stok per batch</h2>
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kode batch</TableHead>
                <TableHead>Kedaluwarsa</TableHead>
                <TableHead className="text-right">Jumlah</TableHead>
                <TableHead className="text-right">Dibooking</TableHead>
                <TableHead className="text-right">Tersedia</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground">
                    Belum ada batch.
                  </TableCell>
                </TableRow>
              ) : (
                batches.map((batch) => (
                  <TableRow key={batch.id}>
                    <TableCell className="font-mono text-xs">{batch.batchCode}</TableCell>
                    <TableCell>{formatDate(batch.expiryDate)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{batch.quantity}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{batch.reservedQuantity}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{batch.availableQuantity}</TableCell>
                    <TableCell>
                      {batch.isExpired ? <Badge variant="destructive">Kedaluwarsa</Badge> : <Badge>Layak</Badge>}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {canSeePrices ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-teal-dark">Riwayat harga beli</h2>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead className="text-right">Harga per satuan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {prices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-muted-foreground">
                      Belum ada riwayat harga beli.
                    </TableCell>
                  </TableRow>
                ) : (
                  prices.map((price) => (
                    <TableRow key={price.id}>
                      <TableCell>{formatDate(price.date)}</TableCell>
                      <TableCell>{price.transactionType}</TableCell>
                      <TableCell>{price.supplierName ?? "-"}</TableCell>
                      <TableCell className="font-mono text-xs">{price.batchCode}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{price.quantity}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {price.purchasePrice === null ? "-" : formatAngka(price.purchasePrice)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </main>
  );
}
