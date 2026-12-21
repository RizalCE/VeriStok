"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { JENIS_TRANSAKSI, OUT_REASON_LABEL } from "@/lib/jenis-transaksi";

type Transaction = {
  id: string;
  type: string;
  status: string;
  supplier: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string };
  items: {
    id: string;
    quantity: number;
    batchCode: string;
    expiryDate: string | null;
    purchasePrice: number | null;
    reason: string | null;
    product: { name: string; sku: string; unit: { name: string } };
  }[];
  createdAt: string;
};

export default function PersetujuanClient() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [rejecting, setRejecting] = useState<Transaction | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch<{ data: Transaction[] }>("/api/v1/transactions?status=PENDING&pageSize=100");
      setTransactions(result.data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat antrean persetujuan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    apiFetch<{ data: Transaction[] }>("/api/v1/transactions?status=PENDING&pageSize=100")
      .then((result) => {
        if (ignore) return;
        setTransactions(result.data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Gagal memuat antrean persetujuan.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  async function approve(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/api/v1/transactions/${id}/approve`, { method: "POST" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyetujui pengajuan.");
    } finally {
      setBusyId(null);
    }
  }

  async function reject() {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    setError(null);
    try {
      await apiFetch(`/api/v1/transactions/${rejecting.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setRejecting(null);
      setReason("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menolak pengajuan.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-teal-dark">Persetujuan</h1>
        <p className="text-muted-foreground">
          Pengajuan yang menunggu keputusan. Stok baru berubah setelah pengajuan disetujui.
        </p>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="text-muted-foreground">Memuat...</p>
      ) : transactions.length === 0 ? (
        <p className="text-muted-foreground">Tidak ada pengajuan yang menunggu.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {transactions.map((transaction) => (
            <article key={transaction.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <p className="font-medium text-teal-dark">
                    {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
                    {transaction.supplier ? ` · ${transaction.supplier.name}` : ""}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Pengaju: {transaction.createdBy.name} ({transaction.createdBy.role}) ·{" "}
                    {new Date(transaction.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}
                  </p>
                </div>
                <Badge variant="secondary">Menunggu</Badge>
              </div>

              <ul className="flex flex-col gap-1 text-sm">
                {transaction.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap gap-x-2">
                    <span className="font-medium">{item.product.name}</span>
                    <span className="font-mono tabular-nums">
                      {item.quantity} {item.product.unit.name}
                    </span>
                    <span className="text-muted-foreground">batch {item.batchCode}</span>
                    {item.reason ? (
                      <span className="text-muted-foreground">
                        alasan {OUT_REASON_LABEL[item.reason] ?? item.reason}
                      </span>
                    ) : null}
                    {item.purchasePrice !== null ? (
                      <span className="font-mono tabular-nums">Rp {formatAngka(item.purchasePrice)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap gap-2">
                <Button disabled={busyId === transaction.id} onClick={() => void approve(transaction.id)}>
                  Setujui
                </Button>
                <Button
                  variant="outline"
                  disabled={busyId === transaction.id}
                  onClick={() => {
                    setRejecting(transaction);
                    setReason("");
                  }}
                >
                  Tolak
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={rejecting !== null} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak pengajuan</DialogTitle>
            <DialogDescription>Alasan wajib diisi dan tercatat di audit log.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1">
            <Label htmlFor="reason">Alasan</Label>
            <Input id="reason" value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              Batal
            </Button>
            <Button disabled={busyId !== null || reason.trim() === ""} onClick={() => void reject()}>
              Tolak pengajuan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
