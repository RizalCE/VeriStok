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
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-lg font-semibold text-teal-dark">Ajukan barang keluar</h2>
      <p className="text-xs text-muted-foreground">
        Stok dipakai dari batch yang paling cepat kedaluwarsa (FEFO). Stok baru turun setelah pengajuan disetujui.
      </p>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="out-reason">Alasan</Label>
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger id="out-reason">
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

        <div className="flex flex-col gap-1">
          <Label htmlFor="out-product">Barang</Label>
          <Select
            value={productId}
            onValueChange={(value) => {
              setProductId(value);
              setSuggestion(null);
            }}
          >
            <SelectTrigger id="out-product">
              <SelectValue placeholder="Pilih barang" />
            </SelectTrigger>
            <SelectContent>
              {products
                .filter((product) => !product.isArchived)
                .map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name} ({product.unit.name})
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="out-quantity">Jumlah</Label>
          <Input
            id="out-quantity"
            type="text"
            inputMode="decimal"
            placeholder="2 atau 2,5"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
      </div>

      {suggestion ? (
        <div className="rounded-md border border-border bg-cream/40 p-3 text-sm">
          <p className="font-medium text-teal-dark">
            Stok tersedia {suggestion.totalAvailable} ·{" "}
            {suggestion.sufficient ? "cukup" : "tidak cukup untuk jumlah yang diminta"}
          </p>
          {suggestion.batches.length === 0 ? (
            <p className="text-muted-foreground">Tidak ada batch yang bisa dipakai untuk alasan ini.</p>
          ) : (
            <ul className="mt-1 flex flex-col gap-1 text-muted-foreground">
              {suggestion.batches.map((batch) => (
                <li key={batch.batchId}>
                  <span className="font-mono">{batch.batchCode}</span> · ambil {batch.quantity} (tersedia{" "}
                  {batch.availableQuantity}){batch.expiryDate ? ` · kedaluwarsa ${batch.expiryDate}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void lihatSaran()}>
          Lihat saran batch
        </Button>
        <Button type="button" disabled={saving} onClick={() => void submit()}>
          {saving ? "Mengirim..." : "Ajukan barang keluar"}
        </Button>
      </div>
    </section>
  );
}
