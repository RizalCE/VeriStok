"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  TriangleAlert,
  X,
  Zap,
} from "lucide-react";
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
import { JENIS_TRANSAKSI, OUT_REASON_LABEL, kodeTransaksi } from "@/lib/jenis-transaksi";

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
    direction: string;
    product: { name: string; sku: string; unit: { name: string } };
  }[];
  createdAt: string;
};

const SLA_JAM = 24;

const LABEL_ROLE: Record<string, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  STAFF: "Staff",
};

const FORMAT_WAKTU = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

/** Jam sejak pengajuan dibuat, dibulatkan ke bawah. */
function jamMenunggu(createdAt: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / (60 * 60 * 1000)));
}

export default function PersetujuanClient() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [role, setRole] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [rejecting, setRejecting] = useState<Transaction | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [result, me] = await Promise.all([
        apiFetch<{ data: Transaction[] }>("/api/v1/transactions?status=PENDING&pageSize=100"),
        apiFetch<{ user: { id: string; role: string } }>("/api/v1/me"),
      ]);
      setTransactions(result.data);
      setRole(me.user.role);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat antrean persetujuan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    Promise.all([
      apiFetch<{ data: Transaction[] }>("/api/v1/transactions?status=PENDING&pageSize=100"),
      apiFetch<{ user: { id: string; role: string } }>("/api/v1/me"),
    ])
      .then(([result, me]) => {
        if (ignore) return;
        setTransactions(result.data);
        setRole(me.user.role);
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

  async function approve(transaction: Transaction) {
    setBusyId(transaction.id);
    setError(null);
    setSukses(null);
    try {
      await apiFetch(`/api/v1/transactions/${transaction.id}/approve`, { method: "POST" });
      setSukses(`Transaksi ${kodeTransaksi(transaction.id)} disetujui dan stok sudah diperbarui.`);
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

  /** Admin hanya boleh memutuskan pengajuan milik Staff; Owner boleh semua. */
  function bisaPutuskan(transaction: Transaction): boolean {
    if (role === "OWNER") return true;
    if (role === "ADMIN") return transaction.createdBy.role === "STAFF";
    return false;
  }

  const menunggu = transactions;
  const lewatSla = menunggu.filter((item) => jamMenunggu(item.createdAt) > SLA_JAM);
  const khususOwner = menunggu.filter((item) => item.createdBy.role !== "STAFF");
  // Yang paling mendesak harus yang boleh diputuskan pemirsa, kalau tidak tombolnya mati sia-sia.
  const terlama = [...menunggu]
    .filter((item) => bisaPutuskan(item))
    .sort((a, b) => jamMenunggu(b.createdAt) - jamMenunggu(a.createdAt))[0];

  const terfilter = menunggu.filter((item) => {
    if (filter === "all") return true;
    if (filter === "out") return item.type === "OUT";
    if (filter === "in") return item.type === "IN";
    if (filter === "koreksi") return item.type === "ADJUSTMENT" || item.type === "OPENING";
    return true;
  });

  const hitung = (key: string) =>
    menunggu.filter((item) => {
      if (key === "all") return true;
      if (key === "out") return item.type === "OUT";
      if (key === "in") return item.type === "IN";
      return item.type === "ADJUSTMENT" || item.type === "OPENING";
    }).length;

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-busy="true" aria-label="Memuat antrean persetujuan">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-56 animate-pulse rounded-lg bg-surface-muted" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-on-danger-soft">
          {error}
        </p>
      ) : null}
      {sukses ? (
        <p role="status" className="rounded-md border border-success-border bg-success-soft px-3 py-2 text-on-success-soft">
          {sukses}
        </p>
      ) : null}

      {/* Ringkasan antrean */}
      <section aria-label="Ringkasan Terpadu Persetujuan" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex h-full flex-col justify-between gap-5 rounded-lg bg-sidebar p-6 text-on-sidebar lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <span className="font-label text-label-md text-primary-soft">Antrean Persetujuan &amp; SLA</span>
            <span className="shrink-0 rounded-full bg-sidebar-hover px-3 py-1 font-label text-label-sm text-primary-soft">
              {menunggu.length} Pending
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-mono-display tabular-nums text-warning">{lewatSla.length}</span>
            <span className="font-body text-body-sm text-sidebar-muted">
              pengajuan butuh keputusan segera (lewat batas SLA {SLA_JAM} jam)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-sidebar-hover pt-4">
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Lewat SLA (&gt;24j)</span>
              <p className="font-mono text-title-md tabular-nums text-warning">{lewatSla.length} pengajuan</p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Khusus Owner</span>
              <p className="font-mono text-title-md tabular-nums text-on-sidebar">{khususOwner.length} pengajuan</p>
            </div>
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Bentrok Stok (409)</span>
              <p className="font-mono text-title-md tabular-nums text-primary-soft">0 konflik</p>
            </div>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-md text-on-surface">Paling Mendesak Diputuskan</h2>
            {terlama ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-soft px-2.5 py-0.5 font-label text-label-sm tabular-nums text-on-warning-soft">
                {jamMenunggu(terlama.createdAt)} jam
              </span>
            ) : null}
          </div>

          {terlama ? (
            <>
              <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-on-surface">
                    {kodeTransaksi(terlama.id)} · {JENIS_TRANSAKSI[terlama.type] ?? terlama.type}
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                    {terlama.items.length} item
                  </span>
                </div>
                <p className="font-body text-body-sm text-secondary-text">
                  {terlama.items[0]?.batchCode ?? "-"} · {terlama.createdBy.name}
                </p>
              </div>
              <div className="flex items-center justify-end">
                <Button
                  disabled={busyId === terlama.id || !bisaPutuskan(terlama)}
                  onClick={() => void approve(terlama)}
                >
                  <Zap className="size-4" />
                  Setujui {kodeTransaksi(terlama.id)} Sekarang
                </Button>
              </div>
            </>
          ) : (
            <p className="font-body text-body-sm text-secondary-text">Tidak ada pengajuan yang menunggu keputusan.</p>
          )}
        </article>
      </section>

      {/* Filter pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter jenis pengajuan" className="flex flex-wrap items-center gap-2">
          {[
            { key: "all", label: "Semua" },
            { key: "out", label: "Keluar" },
            { key: "in", label: "Masuk" },
            { key: "koreksi", label: "Koreksi" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={`min-h-[44px] rounded-full px-4 font-label text-label-sm transition-colors ${
                filter === item.key
                  ? "bg-sidebar text-on-sidebar"
                  : "border border-border bg-surface text-secondary-text hover:text-on-surface"
              }`}
            >
              {item.label} ({hitung(item.key)})
            </button>
          ))}
        </div>
        <span className="font-body text-body-sm text-secondary-text">
          Menampilkan 1–{terfilter.length} dari {menunggu.length} pengajuan
        </span>
      </div>

      {terfilter.length === 0 ? (
        <section
          aria-label="Antrean Persetujuan Kosong"
          className="flex flex-col items-center gap-5 rounded-lg border border-border bg-surface p-12 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-on-success-soft">
            <Check className="size-7" aria-hidden="true" />
          </span>
          <div className="flex max-w-md flex-col gap-1.5">
            <h2 className="font-headline text-title-md text-on-surface">
              {filter === "all" ? "Tidak ada pengajuan yang menunggu" : "Tidak ada pengajuan pada filter ini"}
            </h2>
            <p className="font-body text-body-sm text-secondary-text">
              {filter === "all"
                ? "Semua transaksi masuk, keluar, dan koreksi sudah diproses."
                : "Coba pilih jenis pengajuan lain."}
            </p>
          </div>
          {filter !== "all" ? (
            <Button variant="outline" onClick={() => setFilter("all")}>
              <RotateCcw className="size-4" />
              Lihat Semua
            </Button>
          ) : null}
        </section>
      ) : (
        <section aria-label="Daftar Antrean Persetujuan" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {terfilter.map((transaction) => {
            const jam = jamMenunggu(transaction.createdAt);
            const boleh = bisaPutuskan(transaction);
            const alasan = transaction.items[0]?.reason;

            return (
              <article
                key={transaction.id}
                className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-6"
              >
                <div className="flex flex-col gap-4">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-label text-label-sm ${
                          jam > SLA_JAM
                            ? "border-warning-border bg-warning-soft text-on-warning-soft"
                            : "border-border bg-plum-soft text-on-plum-soft"
                        }`}
                      >
                        {transaction.createdBy.role !== "STAFF" ? (
                          <ShieldAlert className="size-3.5" aria-hidden="true" />
                        ) : jam > SLA_JAM ? (
                          <TriangleAlert className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Clock className="size-3.5" aria-hidden="true" />
                        )}
                        {transaction.createdBy.role !== "STAFF"
                          ? "Khusus Owner"
                          : jam > SLA_JAM
                            ? `Menunggu ${jam} jam`
                            : "Menunggu"}
                      </span>
                      <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                        {kodeTransaksi(transaction.id)}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
                      {FORMAT_WAKTU.format(new Date(transaction.createdAt))}
                    </span>
                  </header>

                  <div className="flex flex-col gap-1">
                    <h3 className="font-title text-title-md text-on-surface">
                      {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
                      {alasan ? ` · ${OUT_REASON_LABEL[alasan] ?? alasan}` : ""}
                    </h3>
                    <p className="font-body text-body-sm text-secondary-text">
                      Diajukan oleh{" "}
                      <strong className="text-on-surface">
                        {transaction.createdBy.name} ({LABEL_ROLE[transaction.createdBy.role] ?? transaction.createdBy.role})
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-3">
                    {transaction.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3">
                        <span className="font-body text-body-sm text-on-surface">{item.product.name}</span>
                        <span
                          className={`font-mono text-mono-sm font-semibold tabular-nums ${
                            item.direction === "DECREASE" ? "text-on-danger-soft" : "text-on-surface"
                          }`}
                        >
                          {item.direction === "DECREASE" ? "-" : ""}
                          {formatAngka(item.quantity)} {item.product.unit.name}
                        </span>
                      </div>
                    ))}
                    <p className="border-t border-border pt-1 font-mono text-mono-sm tabular-nums text-secondary-text">
                      Batch: {transaction.items.map((item) => item.batchCode).join(", ")}
                    </p>
                  </div>
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1">
                    <Link
                      href={`/transaksi/${transaction.id}`}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded px-2.5 font-label text-label-sm text-primary transition-colors hover:bg-primary-soft"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Detail
                    </Link>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      disabled={!boleh || busyId === transaction.id}
                      onClick={() => {
                        setRejecting(transaction);
                        setReason("");
                      }}
                    >
                      <X className="size-4" />
                      Tolak
                    </Button>
                    <Button
                      disabled={!boleh || busyId === transaction.id}
                      onClick={() => void approve(transaction)}
                    >
                      <Check className="size-4" />
                      Setujui
                    </Button>
                  </div>
                </footer>
              </article>
            );
          })}
        </section>
      )}

      <Dialog open={rejecting !== null} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak pengajuan {rejecting ? kodeTransaksi(rejecting.id) : ""}?</DialogTitle>
            <DialogDescription>
              Pengajuan dari{" "}
              {rejecting ? `${rejecting.createdBy.name} (${LABEL_ROLE[rejecting.createdBy.role] ?? rejecting.createdBy.role})` : ""}{" "}
              akan berstatus ditolak dan booking stok dilepas otomatis.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reason">Alasan penolakan *</Label>
            <Input
              id="reason"
              placeholder="Tuliskan alasan penolakan yang jelas untuk pengaju..."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={busyId !== null || reason.trim() === ""}
              onClick={() => void reject()}
            >
              Tolak pengajuan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
