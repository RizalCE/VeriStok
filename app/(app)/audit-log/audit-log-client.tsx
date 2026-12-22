"use client";

import { Fragment, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api-client";

type Baris = {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
  user: { id: string; name: string; email: string; role: string };
};

type Meta = { page: number; pageSize: number; total: number };

const PAGE_SIZE = 20;

const ENTITAS = [
  { value: "all", label: "Semua entitas" },
  { value: "transaction", label: "Transaksi" },
  { value: "product", label: "Barang" },
  { value: "category", label: "Kategori" },
  { value: "supplier", label: "Supplier" },
  { value: "user", label: "User" },
];

function waktu(value: string): string {
  return new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

export default function AuditLogClient() {
  const [data, setData] = useState<Baris[]>([]);
  const [meta, setMeta] = useState<Meta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [entity, setEntity] = useState("all");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [terbuka, setTerbuka] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (entity !== "all") params.set("entity", entity);
    if (action.trim()) params.set("action", action.trim());

    apiFetch<{ data: Baris[]; meta: Meta }>(`/api/v1/audit-logs?${params}`)
      .then((result) => {
        if (ignore) return;
        setData(result.data);
        setMeta(result.meta);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat audit log.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [page, entity, action]);

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-teal-900">Audit Log</h1>
        <p className="text-[13px] text-muted-foreground">Riwayat aktivitas: siapa, aksi, kapan, dan nilai sebelum dan sesudah.</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Cari aksi, mis. transaction.approve"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
        />
        <Select
          value={entity}
          onValueChange={(value) => {
            setEntity(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ENTITAS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50">
              <TableHead>Waktu</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Aksi</TableHead>
              <TableHead>Entitas</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Memuat...
                </TableCell>
              </TableRow>
            ) : data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Belum ada aktivitas.
                </TableCell>
              </TableRow>
            ) : (
              data.map((row) => (
                <Fragment key={row.id}>
                  <TableRow>
                    <TableCell className="whitespace-nowrap">{waktu(row.createdAt)}</TableCell>
                    <TableCell>
                      <span className="font-medium">{row.user.name}</span>
                      <span className="block text-xs text-muted-foreground">{row.user.email}</span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.action}</TableCell>
                    <TableCell>
                      {row.entity}
                      {row.entityId ? (
                        <span className="block font-mono text-xs text-muted-foreground">{row.entityId}</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTerbuka(terbuka === row.id ? null : row.id)}
                      >
                        {terbuka === row.id ? "Tutup" : "Lihat"}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {terbuka === row.id ? (
                    <TableRow>
                      <TableCell colSpan={5} className="bg-cream-50">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground">Sebelum</p>
                            <pre className="mt-1 overflow-x-auto rounded-md bg-surface p-2 text-xs">
                              {row.before === null ? "-" : JSON.stringify(row.before, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground">Sesudah</p>
                            <pre className="mt-1 overflow-x-auto rounded-md bg-surface p-2 text-xs">
                              {row.after === null ? "-" : JSON.stringify(row.after, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Total {meta.total} baris, halaman {meta.page} dari {totalPages}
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
    </main>
  );
}
