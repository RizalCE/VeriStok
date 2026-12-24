"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  Ban,
  Check,
  Clock,
  ExternalLink,
  PackageSearch,
  RotateCcw,
  ShieldAlert,
  SquareCheckBig,
  TriangleAlert,
  X,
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
import { konflikItems, type ItemTransaksi, type KonflikItem } from "@/lib/konflik-stok";

type Transaction = {
  id: string;
  type: string;
  status: string;
  supplier: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string };
  items: ItemTransaksi[];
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

/** Persentase bulat untuk ringkasan antrean. */
function persen(jumlah: number, total: number): number {
  return total === 0 ? 0 : Math.round((jumlah / total) * 100);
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

  /** Konflik stok per pengajuan, dihitung dari stok batch saat ini. */
  const konflikPerTransaksi = useMemo(() => {
    const peta = new Map<string, KonflikItem[]>();
    for (const transaction of transactions) {
      peta.set(transaction.id, konflikItems(transaction.items, transaction.type));
    }
    return peta;
  }, [transactions]);

  const menunggu = transactions;
  const lewatSla = menunggu.filter((item) => jamMenunggu(item.createdAt) > SLA_JAM);
  const khususOwner = menunggu.filter((item) => item.createdBy.role !== "STAFF");
  const konflik = menunggu.filter((item) => (konflikPerTransaksi.get(item.id) ?? []).length > 0);
  const reguler = menunggu.filter(
    (item) => item.createdBy.role === "STAFF" && (konflikPerTransaksi.get(item.id) ?? []).length === 0,
  );

  // Yang paling mendesak harus yang boleh diputuskan pemirsa, kalau tidak tombolnya mati sia-sia.
  const terlama = [...menunggu]
    .filter((item) => bisaPutuskan(item))
    .sort((a, b) => jamMenunggu(b.createdAt) - jamMenunggu(a.createdAt))[0];

  const terfilter = menunggu.filter((item) => {
    if (filter === "all") return true;
    if (filter === "out") return item.type === "OUT";
    if (filter === "in") return item.type === "IN";
    if (filter === "koreksi") return item.type === "ADJUSTMENT" || item.type === "OPENING";
    if (filter === "konflik") return (konflikPerTransaksi.get(item.id) ?? []).length > 0;
    return true;
  });

  const hitung = (key: string) =>
    menunggu.filter((item) => {
      if (key === "all") return true;
      if (key === "out") return item.type === "OUT";
      if (key === "in") return item.type === "IN";
      if (key === "koreksi") return item.type === "ADJUSTMENT" || item.type === "OPENING";
      if (key === "konflik") return (konflikPerTransaksi.get(item.id) ?? []).length > 0;
      return true;
    }).length;

  /** Pengajuan yang paling mendesak dan punya konflik, untuk link "Cek Stok". */
  const cekStokTarget =
    konflik[0]?.items[0]?.product.id ??
    (terlama ? (konflikPerTransaksi.get(terlama.id) ?? [])[0]?.productId : undefined) ??
    terlama?.items[0]?.product.id;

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
      <section aria-label="Ringkasan Antrean Persetujuan" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        <article className="flex flex-col justify-between gap-3 rounded-lg bg-sidebar p-4 text-on-sidebar lg:col-span-5 lg:row-span-2 lg:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-label text-label-sm text-sidebar-muted">Antrean Menunggu Keputusan</span>
              <p className="mt-1 font-mono text-headline-lg font-bold tabular-nums text-on-sidebar">{menunggu.length}</p>
              <span className="font-body text-body-sm text-sidebar-muted">pengajuan aktif · Urutan Terlama</span>
            </div>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-sidebar-hover">
              <SquareCheckBig className="size-6 text-accent" aria-hidden="true" />
            </span>
          </div>

          <div className="flex flex-col gap-2 border-t border-sidebar-hover pt-4">
            <div className="flex items-center justify-between rounded border border-danger-border/40 bg-danger-soft/15 px-2.5 py-1.5 text-label-sm">
              <span className="inline-flex items-center gap-2 font-medium text-on-sidebar">
                <span className="size-2.5 shrink-0 rounded-full bg-danger" />
                Konflik Stok (409)
              </span>
              <span className="font-mono font-semibold tabular-nums text-danger-border">
                {konflik.length} ({persen(konflik.length, menunggu.length)}%)
              </span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-0.5 text-label-sm">
              <span className="inline-flex items-center gap-2 text-sidebar-muted">
                <span className="size-2 shrink-0 rounded-full bg-sand" />
                Khusus Owner (Koreksi)
              </span>
              <span className="font-mono tabular-nums text-sand">
                {khususOwner.length} ({persen(khususOwner.length, menunggu.length)}%)
              </span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-0.5 text-label-sm">
              <span className="inline-flex items-center gap-2 text-sidebar-muted">
                <span className="size-2 shrink-0 rounded-full bg-accent" />
                Antrean Reguler
              </span>
              <span className="font-mono tabular-nums text-on-sidebar">
                {reguler.length} ({persen(reguler.length, menunggu.length)}%)
              </span>
            </div>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-lg border border-warning-border bg-surface p-5 sm:flex-row sm:items-center lg:col-span-7">
          <div className="flex items-start gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-warning-soft">
              <TriangleAlert className="size-5 text-warning" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary-text">Lewat Batas SLA (&gt;24 Jam)</span>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-mono text-headline-md font-bold tabular-nums text-on-warning-soft">
                  {lewatSla.length}
                </span>
                <span className="font-body text-body-sm tabular-nums text-secondary-text">
                  {lewatSla[0]
                    ? `${kodeTransaksi(lewatSla[0].id)} menunggu ${jamMenunggu(lewatSla[0].createdAt)} jam · ${
                        JENIS_TRANSAKSI[lewatSla[0].type] ?? lewatSla[0].type
                      }`
                    : "Tidak ada pengajuan yang lewat batas SLA"}
                </span>
              </div>
            </div>
          </div>
          {cekStokTarget ? (
            <Link
              href={`/barang/${cekStokTarget}`}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded border border-warning-border bg-warning-soft px-4 font-label text-label-sm text-on-warning-soft transition-colors hover:bg-warning-soft/80"
            >
              Cek Stok
              <ExternalLink className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </article>

        <article className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4 lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <span className="font-label text-label-sm text-secondary-text">Khusus Owner</span>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-plum-soft text-on-plum-soft">
              <ShieldAlert className="size-4" aria-hidden="true" />
            </span>
          </div>
          <div>
            <p className="font-mono text-headline-md font-bold tabular-nums text-on-surface">{khususOwner.length}</p>
            <span className="font-body text-label-sm text-secondary-text">
              {khususOwner[0]
                ? `${JENIS_TRANSAKSI[khususOwner[0].type] ?? khususOwner[0].type} · ${kodeTransaksi(
                    khususOwner[0].id,
                  )} (${khususOwner[0].createdBy.name})`
                : "Tidak ada pengajuan khusus Owner"}
            </span>
          </div>
        </article>

        <button
          type="button"
          onClick={() => setFilter("konflik")}
          aria-pressed={filter === "konflik"}
          className="flex flex-col justify-between gap-2 rounded-lg border border-danger-border bg-danger-soft p-4 text-left text-on-danger-soft transition-colors hover:border-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-danger lg:col-span-3"
        >
          <div className="flex w-full items-start justify-between gap-2">
            <span className="font-label text-label-sm">Konflik Stok (409)</span>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-danger text-on-danger">
              <AlertOctagon className="size-4" aria-hidden="true" />
            </span>
          </div>
          <div>
            <span className="font-mono text-headline-md font-bold tabular-nums text-danger">{konflik.length}</span>
            <p className="font-body text-label-sm">
              {konflik[0]?.items[0]
                ? `Batch ${konflik[0].items[0].batchCode} · Klik untuk buka`
                : "Tidak ada pengajuan yang konflik"}
            </p>
          </div>
        </button>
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
          <button
            type="button"
            role="tab"
            aria-selected={filter === "konflik"}
            onClick={() => setFilter("konflik")}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 font-label text-label-sm transition-colors ${
              filter === "konflik"
                ? "bg-danger-soft text-on-danger-soft ring-2 ring-danger"
                : "border border-danger-border bg-danger-soft text-on-danger-soft hover:bg-danger/10"
            }`}
          >
            <AlertOctagon className="size-4" aria-hidden="true" />
            Konflik Stok ({hitung("konflik")})
          </button>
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
                : filter === "konflik"
                  ? "Tidak ada pengajuan yang bentrok dengan stok saat ini."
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
            const konflikItemsTransaksi = konflikPerTransaksi.get(transaction.id) ?? [];
            const adaKonflik = konflikItemsTransaksi.length > 0;

            return (
              <article
                key={transaction.id}
                className={`flex flex-col justify-between gap-4 rounded-lg bg-surface p-6 ${
                  adaKonflik ? "border border-danger-border ring-1 ring-danger-border" : "border border-border"
                }`}
              >
                <div className="flex flex-col gap-4">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-label text-label-sm ${
                          adaKonflik
                            ? "border-danger-border bg-danger-soft text-on-danger-soft"
                            : transaction.createdBy.role !== "STAFF"
                              ? "border-border bg-plum-soft text-on-plum-soft"
                              : jam > SLA_JAM
                                ? "border-warning-border bg-warning-soft text-on-warning-soft"
                                : "border-border bg-plum-soft text-on-plum-soft"
                        }`}
                      >
                        {adaKonflik ? (
                          <AlertOctagon className="size-3.5" aria-hidden="true" />
                        ) : transaction.createdBy.role !== "STAFF" ? (
                          <ShieldAlert className="size-3.5" aria-hidden="true" />
                        ) : jam > SLA_JAM ? (
                          <TriangleAlert className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Clock className="size-3.5" aria-hidden="true" />
                        )}
                        {adaKonflik
                          ? "409 Konflik Stok"
                          : transaction.createdBy.role !== "STAFF"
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

                  <div
                    className={`flex flex-col gap-2 rounded-md border p-3 ${
                      adaKonflik ? "border-danger-border bg-danger-soft/50" : "border-border bg-surface-muted"
                    }`}
                  >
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
                    <p
                      className={`border-t pt-1 font-mono text-mono-sm tabular-nums ${
                        adaKonflik ? "border-danger-border/60 text-on-danger-soft" : "border-border text-secondary-text"
                      }`}
                    >
                      Batch: {transaction.items.map((item) => item.batchCode).join(", ")}
                    </p>
                    {konflikItemsTransaksi.map((item) => (
                      <p
                        key={item.itemId}
                        className="font-mono text-mono-sm tabular-nums text-on-danger-soft"
                      >
                        {item.productName}: {formatAngka(item.quantity)} {item.unit} diminta · Tersedia{" "}
                        {formatAngka(item.tersedia)} {item.unit}
                        {item.alasan === "STOK_KURANG" ? ` · Kurang ${formatAngka(item.kurang)} ${item.unit}` : ""}
                        {item.alasan === "BATCH_HILANG" ? " · Batch tidak ditemukan" : ""}
                        {item.alasan === "KEDALUWARSA" ? " · Batch sudah kedaluwarsa" : ""}
                      </p>
                    ))}
                  </div>
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1">
                    {konflikItemsTransaksi[0] ? (
                      <Link
                        href={`/barang/${konflikItemsTransaksi[0].productId}`}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-danger-border bg-danger-soft/60 px-3 font-label text-label-sm text-on-danger-soft transition-colors hover:bg-danger-soft"
                      >
                        <PackageSearch className="size-4" aria-hidden="true" />
                        Cek Stok
                      </Link>
                    ) : null}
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
                    {adaKonflik ? (
                      <span className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-border bg-surface-muted px-4 font-label text-label-md text-secondary-text">
                        <Ban className="size-4" aria-hidden="true" />
                        Stok Kurang
                      </span>
                    ) : (
                      <Button
                        disabled={!boleh || busyId === transaction.id}
                        onClick={() => void approve(transaction)}
                      >
                        <Check className="size-4" />
                        Setujui
                      </Button>
                    )}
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
