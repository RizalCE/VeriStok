"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiFetch } from "@/lib/api-client";
import { adaHuruf, parseAngka } from "@/lib/angka";

type Product = {
  id: string;
  name: string;
  isArchived: boolean;
  unit: { name: string };
};

type Batch = {
  id: string;
  batchCode: string;
  expiryDate: string | null;
  quantity: number;
  availableQuantity: number;
  isExpired: boolean;
};

/** Form pengajuan koreksi stok (PRD F08): satu batch, arah tambah atau kurang, alasan wajib. */
export default function FormKoreksi({
  products,
  onSelesai,
}: {
  products: Product[];
  onSelesai: () => void;
}) {
  const [productId, setProductId] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [direction, setDirection] = useState("DECREASE");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!productId) return;

    let ignore = false;
    apiFetch<{ data: Batch[] }>(`/api/v1/products/${productId}/batches`)
      .then((result) => {
        if (ignore) return;
        setBatches(result.data);
        setBatchId("");
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat daftar batch.");
      });

    return () => {
      ignore = true;
    };
  }, [productId]);

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      if (!productId) throw new Error("Pilih barang.");
      if (!batchId) throw new Error("Pilih batch.");
      if (reason.trim() === "") throw new Error("Alasan koreksi wajib diisi.");
      if (adaHuruf(quantity)) throw new Error("Jumlah harus berupa angka, contoh 2 atau 2,5.");
      const value = parseAngka(quantity);
      if (value === null || value <= 0) throw new Error("Jumlah harus lebih dari nol.");

      await apiFetch("/api/v1/transactions", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          type: "ADJUSTMENT",
          reason: reason.trim(),
          items: [{ productId, batchId, quantity: value, direction }],
        }),
      });

      setQuantity("");
      setReason("");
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
      <h2 className="text-lg font-semibold text-teal-dark">Ajukan koreksi stok</h2>
      <p className="text-xs text-muted-foreground">
        Koreksi mengurangi atau menambah satu batch. Alasan wajib diisi. Stok berubah setelah pengajuan disetujui.
      </p>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="adj-product">Barang</Label>
          <Select
            value={productId}
            onValueChange={(value) => {
              setProductId(value);
              setBatches([]);
              setBatchId("");
            }}
          >
            <SelectTrigger id="adj-product">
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
          <Label htmlFor="adj-batch">Batch</Label>
          <Select value={batchId} onValueChange={setBatchId} disabled={batches.length === 0}>
            <SelectTrigger id="adj-batch">
              <SelectValue placeholder={batches.length === 0 ? "Belum ada batch" : "Pilih batch"} />
            </SelectTrigger>
            <SelectContent>
              {batches.map((batch) => (
                <SelectItem key={batch.id} value={batch.id}>
                  {batch.batchCode} · tersedia {batch.availableQuantity}
                  {batch.expiryDate ? ` · ${batch.expiryDate}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="adj-direction">Arah</Label>
          <Select value={direction} onValueChange={setDirection}>
            <SelectTrigger id="adj-direction">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DECREASE">Kurangi stok</SelectItem>
              <SelectItem value="INCREASE">Tambah stok</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="adj-quantity">Jumlah</Label>
          <Input
            id="adj-quantity"
            type="text"
            inputMode="decimal"
            placeholder="2 atau 2,5"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="adj-reason">Alasan (wajib)</Label>
        <Input
          id="adj-reason"
          value={reason}
          placeholder="Contoh: hasil hitung ulang gudang"
          onChange={(event) => setReason(event.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={saving} onClick={() => void submit()}>
          {saving ? "Mengirim..." : "Ajukan koreksi"}
        </Button>
      </div>
    </section>
  );
}
