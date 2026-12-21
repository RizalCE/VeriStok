"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api-client";
import { adaHuruf, parseAngka } from "@/lib/angka";
import { JENIS_TRANSAKSI } from "@/lib/jenis-transaksi";
import FormKeluar from "./form-keluar";
import FormKoreksi from "./form-koreksi";

type Product = {
  id: string;
  sku: string;
  name: string;
  isArchived: boolean;
  unit: { code: string; name: string; allowDecimal: boolean };
};

type Supplier = { id: string; name: string; isArchived: boolean };

type Transaction = {
  id: string;
  type: string;
  status: string;
  supplier: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string };
  items: { id: string; quantity: number; batchCode: string; product: { name: string; sku: string } }[];
  createdAt: string;
  rejectionReason: string | null;
  cancelReason: string | null;
};

type Meta = { page: number; pageSize: number; total: number };
type Row = { productId: string; quantity: string; batchCode: string; expiryDate: string; purchasePrice: string };

const PAGE_SIZE = 20;

const EMPTY_ROW: Row = { productId: "", quantity: "", batchCode: "", expiryDate: "", purchasePrice: "" };

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Menunggu",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
}

export default function TransaksiPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [role, setRole] = useState<string>("");
  const [myId, setMyId] = useState<string>("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [supplierId, setSupplierId] = useState("");
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY_ROW }]);
  const [openingRows, setOpeningRows] = useState<Row[]>([{ ...EMPTY_ROW }]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      const [list, me] = await Promise.all([
        apiFetch<{ data: Transaction[]; meta: Meta }>(`/api/v1/transactions?${params}`),
        apiFetch<{ user: { id: string; role: string } }>("/api/v1/me"),
      ]);
      setTransactions(list.data);
      setMeta(list.meta);
      setRole(me.user.role);
      setMyId(me.user.id);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat daftar transaksi.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });

    Promise.all([
      apiFetch<{ data: Transaction[]; meta: Meta }>(`/api/v1/transactions?${params}`),
      apiFetch<{ user: { id: string; role: string } }>("/api/v1/me"),
      apiFetch<{ data: Product[] }>("/api/v1/products?pageSize=100"),
      apiFetch<{ data: Supplier[] }>("/api/v1/suppliers"),
    ])
      .then(([list, me, productResult, supplierResult]) => {
        if (ignore) return;
        setTransactions(list.data);
        setMeta(list.meta);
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
  }, [page]);

  function updateRow(setter: typeof setRows, index: number, patch: Partial<Row>) {
    setter((current) => current.map((row, position) => (position === index ? { ...row, ...patch } : row)));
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

  async function submit(event: FormEvent<HTMLFormElement>, mode: "in" | "opening") {
    event.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const items = toItems(mode === "in" ? rows : openingRows);
      if (items.length === 0) throw new Error("Isi minimal satu barang dengan jumlah dan kode batch.");

      if (mode === "in") {
        await apiFetch("/api/v1/transactions", {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({ type: "IN", supplierId, items }),
        });
        setRows([{ ...EMPTY_ROW }]);
        setIdempotencyKey(crypto.randomUUID());
      } else {
        await apiFetch("/api/v1/transactions/opening", {
          method: "POST",
          body: JSON.stringify({ items }),
        });
        setOpeningRows([{ ...EMPTY_ROW }]);
      }

      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan pengajuan.");
    } finally {
      setSaving(false);
    }
  }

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

  const totalPages = Math.max(1, Math.ceil(meta.total / PAGE_SIZE));

  return (
    <main className="flex flex-1 flex-col gap-6 p-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-teal-dark">Transaksi</h1>
        <p className="text-muted-foreground">
          Pengajuan barang masuk, barang keluar, dan koreksi stok. Stok baru berubah setelah pengajuan disetujui.
        </p>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-teal-dark">Ajukan barang masuk</h2>
        <p className="text-xs text-muted-foreground">
          Pisah ribuan dengan titik (contoh 58.000). Desimal pakai koma (contoh 2,5). Harga ditulis tanpa huruf Rp.
        </p>
        <form onSubmit={(event) => void submit(event, "in")} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="supplier">Supplier</Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger id="supplier">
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

          {rows.map((row, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-5">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`product-${index}`}>Barang</Label>
                <Select
                  value={row.productId}
                  onValueChange={(value) => updateRow(setRows, index, { productId: value })}
                >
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
              <div className="flex flex-col gap-1">
                <Label htmlFor={`quantity-${index}`}>Jumlah</Label>
                <Input
                  id={`quantity-${index}`}
                  type="text"
                  inputMode="decimal"
                  placeholder="2 atau 2,5"
                  value={row.quantity}
                  onChange={(event) => updateRow(setRows, index, { quantity: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`batch-${index}`}>Kode batch</Label>
                <Input
                  id={`batch-${index}`}
                  value={row.batchCode}
                  onChange={(event) => updateRow(setRows, index, { batchCode: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`expiry-${index}`}>Kedaluwarsa (opsional)</Label>
                <Input
                  id={`expiry-${index}`}
                  type="date"
                  value={row.expiryDate}
                  onChange={(event) => updateRow(setRows, index, { expiryDate: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`price-${index}`}>Harga Beli (Rp)</Label>
                <Input
                  id={`price-${index}`}
                  type="text"
                  inputMode="numeric"
                  placeholder="58.000"
                  value={row.purchasePrice}
                  onChange={(event) => updateRow(setRows, index, { purchasePrice: event.target.value })}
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
              {saving ? "Mengirim..." : "Ajukan barang masuk"}
            </Button>
          </div>
        </form>
      </section>

      <FormKeluar products={products} onSelesai={() => void load()} />

      {role === "OWNER" || role === "ADMIN" ? (
        <FormKoreksi products={products} onSelesai={() => void load()} />
      ) : null}

      {role === "OWNER" ? (
        <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
          <h2 className="text-lg font-semibold text-teal-dark">Input stok awal</h2>
          <p className="text-sm text-muted-foreground">
            Hanya Owner. Langsung tersimpan dan menambah stok, tanpa perlu persetujuan.
          </p>
          <p className="text-xs text-muted-foreground">
            Pisah ribuan dengan titik (contoh 58.000). Desimal pakai koma (contoh 2,5). Harga ditulis tanpa huruf Rp.
          </p>
          <form onSubmit={(event) => void submit(event, "opening")} className="flex flex-col gap-3">
            {openingRows.map((row, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-5">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`opening-product-${index}`}>Barang</Label>
                  <Select
                    value={row.productId}
                    onValueChange={(value) => updateRow(setOpeningRows, index, { productId: value })}
                  >
                    <SelectTrigger id={`opening-product-${index}`}>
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
                  <Label htmlFor={`opening-quantity-${index}`}>Jumlah</Label>
                  <Input
                    id={`opening-quantity-${index}`}
                    type="text"
                    inputMode="decimal"
                    placeholder="2 atau 2,5"
                    value={row.quantity}
                    onChange={(event) => updateRow(setOpeningRows, index, { quantity: event.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`opening-batch-${index}`}>Kode batch</Label>
                  <Input
                    id={`opening-batch-${index}`}
                    value={row.batchCode}
                    onChange={(event) => updateRow(setOpeningRows, index, { batchCode: event.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`opening-expiry-${index}`}>Kedaluwarsa (opsional)</Label>
                  <Input
                    id={`opening-expiry-${index}`}
                    type="date"
                    value={row.expiryDate}
                    onChange={(event) => updateRow(setOpeningRows, index, { expiryDate: event.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`opening-price-${index}`}>Harga Beli (Rp)</Label>
                  <Input
                    id={`opening-price-${index}`}
                    type="text"
                    inputMode="numeric"
                    placeholder="58.000"
                    value={row.purchasePrice}
                    onChange={(event) => updateRow(setOpeningRows, index, { purchasePrice: event.target.value })}
                  />
                </div>
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpeningRows((current) => [...current, { ...EMPTY_ROW }])}
              >
                Tambah baris
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan stok awal"}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-teal-dark">Daftar pengajuan</h2>
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tanggal</TableHead>
                <TableHead>Jenis</TableHead>
                <TableHead>Pengaju</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">
                    Memuat...
                  </TableCell>
                </TableRow>
              ) : transactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">
                    Belum ada pengajuan.
                  </TableCell>
                </TableRow>
              ) : (
                transactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{formatDate(transaction.createdAt)}</TableCell>
                    <TableCell>{JENIS_TRANSAKSI[transaction.type] ?? transaction.type}</TableCell>
                    <TableCell>{transaction.createdBy.name}</TableCell>
                    <TableCell>{transaction.supplier?.name ?? "-"}</TableCell>
                    <TableCell>
                      {transaction.items.map((item) => (
                        <div key={item.id} className="text-xs">
                          {item.product.name} · <span className="font-mono">{item.quantity}</span> ({item.batchCode})
                        </div>
                      ))}
                    </TableCell>
                    <TableCell>
                      <Badge variant={transaction.status === "APPROVED" ? "default" : "secondary"}>
                        {STATUS_LABEL[transaction.status] ?? transaction.status}
                      </Badge>
                      {transaction.rejectionReason ? (
                        <p className="text-xs text-muted-foreground">Alasan: {transaction.rejectionReason}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {transaction.status === "PENDING" && transaction.createdBy.id === myId ? (
                        <Button variant="outline" size="sm" onClick={() => void cancel(transaction.id)}>
                          Batalkan
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Halaman {meta.page} dari {totalPages} · {meta.total} pengajuan
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
              Sebelumnya
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Berikutnya
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}
