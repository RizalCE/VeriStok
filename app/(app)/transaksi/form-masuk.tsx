"use client";

import { useState, type FormEvent } from "react";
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

type Supplier = { id: string; name: string; isArchived: boolean };

type Row = { productId: string; quantity: string; batchCode: string; expiryDate: string; purchasePrice: string };

const EMPTY_ROW: Row = { productId: "", quantity: "", batchCode: "", expiryDate: "", purchasePrice: "" };

/**
 * Form pengajuan barang masuk (mode "in") dan stok awal (mode "opening").
 * Stok awal langsung tersimpan tanpa persetujuan dan hanya boleh dibuat Owner.
 */
export default function FormMasuk({
  products,
  suppliers,
  mode,
  onSelesai,
}: {
  products: Product[];
  suppliers: Supplier[];
  mode: "in" | "opening";
  onSelesai: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY_ROW }]);
  const [supplierId, setSupplierId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  function updateRow(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  }

  function toItems(list: Row[]) {
    const items: {
      productId: string;
      quantity: number;
      batchCode: string;
      expiryDate: string | null;
      purchasePrice: number | null;
    }[] = [];

    for (const row of list) {
      // Baris yang belum lengkap diabaikan; baris yang tidak valid akan ditolak.
      if (!row.productId || row.quantity.trim() === "" || row.batchCode.trim() === "") continue;

      if (adaHuruf(row.quantity)) throw new Error("Jumlah harus berupa angka, contoh 2 atau 2,5.");
      const quantity = parseAngka(row.quantity);
      if (quantity === null || quantity <= 0) throw new Error("Jumlah harus lebih dari nol.");

      let purchasePrice: number | null = null;
      if (row.purchasePrice.trim() !== "") {
        if (adaHuruf(row.purchasePrice)) throw new Error("Harga beli harus berupa angka, contoh 58.000.");
        const parsed = parseAngka(row.purchasePrice);
        if (parsed === null || parsed < 0) throw new Error("Harga beli harus berupa angka, contoh 58.000.");
        purchasePrice = parsed;
      }

      items.push({
        productId: row.productId,
        quantity,
        batchCode: row.batchCode.trim(),
        expiryDate: row.expiryDate || null,
        purchasePrice,
      });
    }

    return items;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const items = toItems(rows);
      if (items.length === 0) throw new Error("Isi minimal satu barang dengan jumlah dan kode batch.");

      if (mode === "in") {
        await apiFetch("/api/v1/transactions", {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({ type: "IN", supplierId, items }),
        });
        setIdempotencyKey(crypto.randomUUID());
      } else {
        await apiFetch("/api/v1/transactions/opening", {
          method: "POST",
          body: JSON.stringify({ items }),
        });
      }

      setRows([{ ...EMPTY_ROW }]);
      onSelesai();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan pengajuan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 p-6">
      <p className="font-body text-label-sm text-secondary-text">
        Pisah ribuan dengan titik (contoh 58.000). Desimal pakai koma (contoh 2,5). Harga ditulis tanpa huruf Rp.
      </p>

      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}

      {mode === "in" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="supplier">Supplier</Label>
          <Select value={supplierId} onValueChange={setSupplierId}>
            <SelectTrigger id="supplier" className="w-full sm:max-w-sm">
              <SelectValue placeholder="Pilih supplier" />
            </SelectTrigger>
            <SelectContent>
              {suppliers
                .filter((supplier) => !supplier.isArchived)
                .map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {rows.map((row, index) => (
        <div key={index} className="grid gap-3 sm:grid-cols-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`product-${index}`}>Barang</Label>
            <Select value={row.productId} onValueChange={(value) => updateRow(index, { productId: value })}>
              <SelectTrigger id={`product-${index}`}>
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
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`quantity-${index}`}>Jumlah</Label>
            <Input
              id={`quantity-${index}`}
              type="text"
              inputMode="decimal"
              placeholder="2 atau 2,5"
              className="font-mono tabular-nums"
              value={row.quantity}
              onChange={(event) => updateRow(index, { quantity: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`batch-${index}`}>Kode batch</Label>
            <Input
              id={`batch-${index}`}
              className="font-mono"
              value={row.batchCode}
              onChange={(event) => updateRow(index, { batchCode: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`expiry-${index}`}>Kedaluwarsa (opsional)</Label>
            <Input
              id={`expiry-${index}`}
              type="date"
              value={row.expiryDate}
              onChange={(event) => updateRow(index, { expiryDate: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`price-${index}`}>Harga Beli (Rp)</Label>
            <Input
              id={`price-${index}`}
              type="text"
              inputMode="numeric"
              placeholder="58.000"
              className="font-mono tabular-nums"
              value={row.purchasePrice}
              onChange={(event) => updateRow(index, { purchasePrice: event.target.value })}
            />
          </div>
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, { ...EMPTY_ROW }])}>
          Tambah baris
        </Button>
        {rows.length > 1 ? (
          <Button type="button" variant="outline" onClick={() => setRows((current) => current.slice(0, -1))}>
            Hapus baris terakhir
          </Button>
        ) : null}
        <Button type="submit" disabled={saving}>
          {saving ? "Mengirim..." : mode === "in" ? "Ajukan barang masuk" : "Simpan stok awal"}
        </Button>
      </div>
    </form>
  );
}
