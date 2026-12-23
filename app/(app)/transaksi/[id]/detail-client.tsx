"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { JENIS_TRANSAKSI, OUT_REASON_LABEL, kodeTransaksi } from "@/lib/jenis-transaksi";

type Transaction = {
  id: string;
  type: string;
  status: string;
  supplier: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string };
  approvedBy: { id: string; name: string } | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  items: {
    id: string;
    quantity: number;
    batchCode: string;
    direction: string;
    reason: string | null;
    purchasePrice: number | null;
    expiryDate: string | null;
    product: { name: string; sku: string; unit: { name: string } };
  }[];
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "PENDING",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

const KELAS_STATUS: Record<string, string> = {
  PENDING: "bg-warning-soft text-on-warning-soft",
  APPROVED: "bg-success-soft text-on-success-soft",
  REJECTED: "bg-danger-soft text-on-danger-soft",
  CANCELLED: "bg-surface-muted text-secondary-text",
};

const FORMAT_WAKTU = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

export default function DetailTransaksi({ id }: { id: string }) {
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [myId, setMyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        const [result, me] = await Promise.all([
          apiFetch<{ transaction: Transaction }>(`/api/v1/transactions/${id}`),
          apiFetch<{ user: { id: string } }>("/api/v1/me"),
        ]);
        if (ignore) return;
        setTransaction(result.transaction);
        setMyId(me.user.id);
        setError(null);
      } catch (caught) {
        if (!ignore) setError(caught instanceof Error ? caught.message : "Gagal memuat detail transaksi.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void load();

    return () => {
      ignore = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Memuat detail transaksi">
        <div className="h-32 w-full animate-pulse rounded-lg bg-surface-muted" />
        <div className="h-64 w-full animate-pulse rounded-lg bg-surface-muted" />
      </div>
    );
  }

  if (error || !transaction) {
    return (
      <div className="flex flex-col gap-4">
        <div role="alert" className="flex flex-col gap-1.5 rounded-lg border border-danger-border bg-danger-soft p-4">
          <h2 className="font-label text-label-md text-on-danger-soft">Gagal memuat detail transaksi</h2>
          <p className="font-body text-body-sm text-on-danger-soft">{error ?? "Pengajuan tidak ditemukan."}</p>
        </div>
        <Button asChild variant="outline" className="w-fit">
          <Link href="/transaksi">
            <ArrowLeft className="size-4" />
            Kembali ke daftar transaksi
          </Link>
        </Button>
      </div>
    );
  }

  const totalItem = transaction.items.reduce((sum, item) => sum + item.quantity, 0);
  const alasan = transaction.items[0]?.reason;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/transaksi"
        className="inline-flex w-fit items-center gap-1.5 font-label text-label-sm text-secondary-text hover:text-primary hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Kembali ke Daftar Transaksi
      </Link>

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface-muted px-6 py-5">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-title-md font-bold tabular-nums text-primary">
            {kodeTransaksi(transaction.id)}
          </span>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 font-label text-label-sm ${KELAS_STATUS[transaction.status] ?? ""}`}
          >
            {STATUS_LABEL[transaction.status] ?? transaction.status}
          </span>
        </div>
        <span className="font-body text-label-sm text-secondary-text">
          {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
        </span>
      </header>

      <section className="rounded-lg border border-border bg-surface p-6">
        <div className="grid grid-cols-2 gap-3 text-body-sm">
          <div>
            <span className="text-secondary-text">Jenis: </span>
            <strong className="text-on-surface">
              {JENIS_TRANSAKSI[transaction.type] ?? transaction.type}
              {alasan ? ` (${OUT_REASON_LABEL[alasan] ?? alasan})` : ""}
            </strong>
          </div>
          <div>
            <span className="text-secondary-text">Pengaju: </span>
            <strong className="text-on-surface">{transaction.createdBy.name}</strong>
          </div>
          <div>
            <span className="text-secondary-text">Waktu: </span>
            <strong className="font-mono text-mono-sm text-on-surface">
              {FORMAT_WAKTU.format(new Date(transaction.createdAt))}
            </strong>
          </div>
          <div>
            <span className="text-secondary-text">Supplier: </span>
            <strong className="text-on-surface">{transaction.supplier?.name ?? "-"}</strong>
          </div>
          {transaction.approvedBy ? (
            <div>
              <span className="text-secondary-text">Diputuskan oleh: </span>
              <strong className="text-on-surface">{transaction.approvedBy.name}</strong>
            </div>
          ) : null}
          <div>
            <span className="text-secondary-text">Total unit: </span>
            <strong className="font-mono text-mono-sm tabular-nums text-on-surface">{formatAngka(totalItem)}</strong>
          </div>
        </div>
      </section>

      <section aria-label="Rincian Item" className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-6 py-4">
          <h2 className="font-headline text-title-md text-on-surface">Rincian Item</h2>
        </div>
        <ul className="divide-y divide-border">
          {transaction.items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 px-6 py-4">
              <p className="font-label text-label-md text-on-surface">{item.product.name}</p>
              <p className="font-mono text-mono-sm tabular-nums text-secondary-text">
                {formatAngka(item.quantity)} {item.product.unit.name} · Batch {item.batchCode}
                {item.direction === "DECREASE" ? " · pengurangan" : item.direction === "INCREASE" ? " · penambahan" : ""}
                {item.expiryDate ? ` · kedaluwarsa ${new Date(item.expiryDate).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}` : ""}
              </p>
              {item.purchasePrice !== null ? (
                <p className="font-mono text-mono-sm tabular-nums text-secondary-text">
                  Harga beli: Rp {formatAngka(item.purchasePrice)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {transaction.rejectionReason ? (
        <p className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 font-body text-body-sm text-on-danger-soft">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Ditolak: {transaction.rejectionReason}</span>
        </p>
      ) : null}

      {transaction.cancelReason ? (
        <p className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted px-4 py-3 font-body text-body-sm text-secondary-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Dibatalkan: {transaction.cancelReason}</span>
        </p>
      ) : null}

      {transaction.status === "PENDING" && transaction.createdBy.id === myId ? (
        <Button asChild variant="outline" className="w-fit">
          <Link href="/transaksi">Kembali untuk membatalkan pengajuan</Link>
        </Button>
      ) : null}
    </div>
  );
}
