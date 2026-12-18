"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { apiFetch } from "@/lib/api-client";
import { parseAngka } from "@/lib/angka";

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
  category: { id: string; name: string };
  unit: { id: string; code: string; name: string };
};
type Meta = { page: number; pageSize: number; total: number };

const PAGE_SIZE = 20;

export default function BarangPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ sku: "", name: "", categoryId: "", unitId: "", minStock: "0", expiryWarningDays: "30" });

  const fetchProducts = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (search.trim()) params.set("search", search.trim());
    if (categoryId !== "all") params.set("categoryId", categoryId);

    return apiFetch<{ data: Product[]; meta: Meta }>(`/api/v1/products?${params}`);
  }, [page, search, categoryId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchProducts();
      setProducts(result.data);
      setMeta(result.meta);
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

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-teal-dark">Barang</h1>
          <p className="text-muted-foreground">Cari barang, lihat stok tersedia, dan kelola master barang.</p>
        </div>
        {canManage ? <Button onClick={openCreate}>Tambah barang</Button> : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Cari nama atau SKU"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
            setLoading(true);
          }}
        />
        <Select
          value={categoryId}
          onValueChange={(value) => {
            setCategoryId(value);
            setPage(1);
            setLoading(true);
          }}
        >
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua kategori</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU</TableHead>
              <TableHead>Nama</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead className="text-right">Stok</TableHead>
              <TableHead>Satuan</TableHead>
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
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  Belum ada barang.
                </TableCell>
              </TableRow>
            ) : (
              products.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="font-mono text-xs">{product.sku}</TableCell>
                  <TableCell>
                    <Link href={`/barang/${product.id}`} className="font-medium underline-offset-4 hover:underline">
                      {product.name}
                    </Link>
                  </TableCell>
                  <TableCell>{product.category.name}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{product.availableStock}</TableCell>
                  <TableCell>{product.unit.name}</TableCell>
                  <TableCell>
                    {product.isArchived ? <Badge variant="secondary">Diarsipkan</Badge> : <Badge>Aktif</Badge>}
                  </TableCell>
                  <TableCell className="space-x-2 text-right">
                    {canManage && !product.isArchived ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => openEdit(product)}>
                          Ubah
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => void handleArchive(product)}>
                          Arsipkan
                        </Button>
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Total {meta.total} barang, halaman {meta.page} dari {totalPages}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => {
              setLoading(true);
              setPage((value) => value - 1);
            }}
          >
            Sebelumnya
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => {
              setLoading(true);
              setPage((value) => value + 1);
            }}
          >
            Berikutnya
          </Button>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{editing ? "Ubah barang" : "Tambah barang"}</DialogTitle>
              <DialogDescription>
                Satu barang memakai satu satuan. SKU harus unik dan tidak bisa diubah ke SKU yang sudah dipakai.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-1">
              <Label htmlFor="sku">SKU</Label>
              <Input id="sku" required value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="name">Nama barang</Label>
              <Input id="name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="categoryId">Kategori</Label>
              <Select value={form.categoryId} onValueChange={(value) => setForm({ ...form, categoryId: value })}>
                <SelectTrigger id="categoryId" className="w-full">
                  <SelectValue placeholder="Pilih kategori" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="unitId">Satuan</Label>
              <Select value={form.unitId} onValueChange={(value) => setForm({ ...form, unitId: value })}>
                <SelectTrigger id="unitId" className="w-full">
                  <SelectValue placeholder="Pilih satuan" />
                </SelectTrigger>
                <SelectContent>
                  {units.map((unit) => (
                    <SelectItem key={unit.id} value={unit.id}>
                      {unit.name} ({unit.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-3">
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="minStock">Stok minimum</Label>
                <Input
                  id="minStock"
                  type="text"
                  inputMode="decimal"
                  placeholder="5"
                  value={form.minStock}
                  onChange={(event) => setForm({ ...form, minStock: event.target.value })}
                />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="expiryWarningDays">Peringatan (hari)</Label>
                <Input
                  id="expiryWarningDays"
                  type="text"
                  inputMode="numeric"
                  placeholder="30"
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
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
