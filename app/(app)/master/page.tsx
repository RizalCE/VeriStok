"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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
import { apiFetch } from "@/lib/api-client";

type Supplier = { id: string; name: string; contact: string | null; isArchived: boolean };
type Category = { id: string; name: string; isArchived: boolean };

type Tab = "supplier" | "kategori";

export default function MasterPage() {
  const [tab, setTab] = useState<Tab>("supplier");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");

  const fetchMaster = useCallback(async () => {
    const [supplierResult, categoryResult] = await Promise.all([
      apiFetch<{ data: Supplier[] }>("/api/v1/suppliers"),
      apiFetch<{ data: Category[] }>("/api/v1/categories"),
    ]);
    return { suppliers: supplierResult.data, categories: categoryResult.data };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchMaster();
      setSuppliers(result.suppliers);
      setCategories(result.categories);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat data master.");
    } finally {
      setLoading(false);
    }
  }, [fetchMaster]);

  useEffect(() => {
    let ignore = false;

    fetchMaster()
      .then((result) => {
        if (ignore) return;
        setSuppliers(result.suppliers);
        setCategories(result.categories);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat data master.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    apiFetch<{ user: { role: string } }>("/api/v1/me")
      .then((result) => {
        if (ignore) return;
        setCanManage(result.user.role === "OWNER" || result.user.role === "ADMIN");
      })
      .catch(() => undefined);

    return () => {
      ignore = true;
    };
  }, [fetchMaster]);

  function openSupplier(supplier: Supplier | null) {
    setEditingSupplier(supplier);
    setEditingCategory(null);
    setName(supplier?.name ?? "");
    setContact(supplier?.contact ?? "");
    setDialogOpen(true);
  }

  function openCategory(category: Category | null) {
    setEditingCategory(category);
    setEditingSupplier(null);
    setName(category?.name ?? "");
    setContact("");
    setDialogOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      if (editingSupplier) {
        await apiFetch(`/api/v1/suppliers/${editingSupplier.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name, contact: contact || null }),
        });
      } else if (editingCategory) {
        await apiFetch(`/api/v1/categories/${editingCategory.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
      } else if (tab === "supplier") {
        await apiFetch("/api/v1/suppliers", { method: "POST", body: JSON.stringify({ name, contact: contact || undefined }) });
      } else {
        await apiFetch("/api/v1/categories", { method: "POST", body: JSON.stringify({ name }) });
      }
      setDialogOpen(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan data.");
    } finally {
      setSaving(false);
    }
  }

  async function archive(kind: "supplier" | "kategori", id: string, isArchived: boolean) {
    setError(null);
    try {
      const url = kind === "supplier" ? `/api/v1/suppliers/${id}` : `/api/v1/categories/${id}`;
      await apiFetch(url, { method: "PATCH", body: JSON.stringify({ isArchived: !isArchived }) });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengubah status data.");
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-teal-dark">Master data</h1>
          <p className="text-muted-foreground">Supplier dan kategori. Data yang sudah dipakai diarsipkan, tidak dihapus.</p>
        </div>
        {canManage ? (
          <Button onClick={() => (tab === "supplier" ? openSupplier(null) : openCategory(null))}>
            {tab === "supplier" ? "Tambah supplier" : "Tambah kategori"}
          </Button>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button variant={tab === "supplier" ? "default" : "outline"} size="sm" onClick={() => setTab("supplier")}>
          Supplier
        </Button>
        <Button variant={tab === "kategori" ? "default" : "outline"} size="sm" onClick={() => setTab("kategori")}>
          Kategori
        </Button>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        {tab === "supplier" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Kontak</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground">
                    Memuat...
                  </TableCell>
                </TableRow>
              ) : suppliers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground">
                    Belum ada supplier.
                  </TableCell>
                </TableRow>
              ) : (
                suppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">{supplier.name}</TableCell>
                    <TableCell>{supplier.contact ?? "-"}</TableCell>
                    <TableCell>
                      {supplier.isArchived ? <Badge variant="secondary">Diarsipkan</Badge> : <Badge>Aktif</Badge>}
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
                      {canManage ? (
                        <>
                          <Button variant="outline" size="sm" onClick={() => openSupplier(supplier)}>
                            Ubah
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void archive("supplier", supplier.id, supplier.isArchived)}
                          >
                            {supplier.isArchived ? "Aktifkan" : "Arsipkan"}
                          </Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={3} className="text-muted-foreground">
                    Memuat...
                  </TableCell>
                </TableRow>
              ) : categories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="text-muted-foreground">
                    Belum ada kategori.
                  </TableCell>
                </TableRow>
              ) : (
                categories.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell className="font-medium">{category.name}</TableCell>
                    <TableCell>
                      {category.isArchived ? <Badge variant="secondary">Diarsipkan</Badge> : <Badge>Aktif</Badge>}
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
                      {canManage ? (
                        <>
                          <Button variant="outline" size="sm" onClick={() => openCategory(category)}>
                            Ubah
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void archive("kategori", category.id, category.isArchived)}
                          >
                            {category.isArchived ? "Aktifkan" : "Arsipkan"}
                          </Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>
                {editingSupplier
                  ? "Ubah supplier"
                  : editingCategory
                    ? "Ubah kategori"
                    : tab === "supplier"
                      ? "Tambah supplier"
                      : "Tambah kategori"}
              </DialogTitle>
              <DialogDescription>Nama harus unik dan belum dipakai data lain.</DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-1">
              <Label htmlFor="name">Nama</Label>
              <Input id="name" required value={name} onChange={(event) => setName(event.target.value)} />
            </div>

            {tab === "supplier" ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="contact">Kontak</Label>
                <Input
                  id="contact"
                  placeholder="Telepon atau email"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Boleh telepon atau email. Supaya konsisten, tulis dengan format yang sama, contoh 0812 3456 789.
                </p>
              </div>
            ) : null}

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
