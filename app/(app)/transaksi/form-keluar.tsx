"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiFetch } from "@/lib/api-client";
import { adaHuruf, parseAngka } from "@/lib/angka";
import { OUT_REASON_LABEL } from "@/lib/jenis-transaksi";

type Product = {
  id: string;
  name: string;
  isArchived: boolean;
  availableStock: number;
  unit: { name: string };
};

type Suggestion = {
  batchId: string;
  batchCode: string;
  expiryDate: string | null;
  isExpired: boolean;
  availableQuantity: number;
  quantity: number;
};

type SuggestionResult = {
  totalAvailable: number;
  sufficient: boolean;
  batches: Suggestion[];
};

const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

/** Form pengajuan barang keluar (PRD F07): server memilih batch FEFO, klien hanya menyebut barang dan jumlah. */
export default function FormKeluar({
  products,
  onSelesai,
}: {
  products: Product[];
  onSelesai: () => void;
}) {
  const [reason, setReason] = useState("TO_STORE");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [suggestion, setSuggestion] = useState<SuggestionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const produk = products.find((item) => item.id === productId);

  function parseQuantity(): number {
    if (adaHuruf(quantity)) throw new Error("Jumlah harus berupa angka, contoh 2 atau 2,5.");
    const value = parseAngka(quantity);
    if (value === null || value <= 0) throw new Error("Jumlah harus lebih dari nol.");
    return value;
  }

  async function lihatSaran() {
    setError(null);
    try {
      if (!productId) throw new Error("Pilih barang lebih dulu.");
      const value = parseQuantity();
      const params = new URLSearchParams({ productId, quantity: String(value), reason });
      const result = await apiFetch<SuggestionResult>(`/api/v1/transactions/suggest-batches?${params}`);
      setSuggestion(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat saran batch.");
    }
  }

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      if (!productId) throw new Error("Pilih barang.");
      const value = parseQuantity();

      await apiFetch("/api/v1/transactions", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ type: "OUT", reason, items: [{ productId, quantity: value }] }),
      });

      setQuantity("");
      setSuggestion(null);
      setIdempotencyKey(crypto.randomUUID());
      onSelesai();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan pengajuan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor="out-reason">Alasan Pengeluaran *</Label>
        <Select value={reason} onValueChange={setReason}>
          <SelectTrigger id="out-reason" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(OUT_REASON_LABEL).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface-muted p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-label-md text-on-surface">Item #1</span>
          <span className="rounded bg-primary-soft px-2 py-0.5 font-label text-label-sm text-primary">Saran FEFO Aktif</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="flex flex-col gap-1.5 sm:col-span-8">
            <Label htmlFor="out-product">Pilih Barang</Label>
            <Select
              value={productId}
              onValueChange={(value) => {
                setProductId(value);
                setSuggestion(null);
              }}
            >
              <SelectTrigger id="out-product" className="w-full">
                <SelectValue placeholder="Pilih barang" />
              </SelectTrigger>
              <SelectContent>
                {products
                  .filter((product) => !product.isArchived)
                  .map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} (Tersedia: {product.availableStock} {product.unit.name})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-4">
            <Label htmlFor="out-quantity">Jumlah ({produk?.unit.name ?? "satuan"})</Label>
            <Input
              id="out-quantity"
              type="text"
              inputMode="decimal"
              placeholder="2 atau 2,5"
              className="font-mono tabular-nums"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
        </div>

        {suggestion ? (
          <div className="flex flex-col gap-2.5 rounded border border-border bg-surface p-3.5">
            <div className="flex items-center justify-between font-label text-label-sm text-secondary-text">
              <span>Alokasi Batch Otomatis (FEFO)</span>
              <span className="font-mono tabular-nums text-primary">
                Total: {suggestion.batches.reduce((sum, batch) => sum + batch.quantity, 0)}{" "}
                {produk?.unit.name ?? "unit"}
              </span>
            </div>
            {suggestion.batches.length === 0 ? (
              <p className="font-body text-body-sm text-secondary-text">
                Tidak ada batch yang bisa dipakai untuk alasan ini.
              </p>
            ) : (
              suggestion.batches.map((batch) => (
                <div key={batch.batchId} className="flex items-center justify-between gap-2 border-t border-border py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-sm font-semibold tabular-nums text-primary">
                      {batch.batchCode}
                    </span>
                    <span className="text-secondary-text">
                      Exp: {batch.expiryDate ? FORMAT_TANGGAL.format(new Date(batch.expiryDate)) : "-"}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-surface">
                    {batch.quantity} {produk?.unit.name ?? "unit"}{" "}
                    <span className="font-normal text-secondary-text">(sisa {batch.availableQuantity})</span>
                  </span>
                </div>
              ))
            )}
            <p className="border-t border-border pt-2 font-body text-label-sm text-secondary-text">
              Stok tersedia {suggestion.totalAvailable} {produk?.unit.name ?? "unit"} ·{" "}
              {suggestion.sufficient ? "cukup" : "tidak cukup untuk jumlah yang diminta"}
            </p>
          </div>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2.5">
        <Button type="button" variant="outline" onClick={() => void lihatSaran()}>
          Lihat saran batch
        </Button>
        <Button type="button" disabled={saving} onClick={() => void submit()}>
          {saving ? "Mengirim..." : "Ajukan barang keluar"}
        </Button>
      </div>
    </div>
  );
}
