"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  ClipboardList,
  Clock,
  CircleX,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { EVENT_ANTREAN_BERUBAH } from "@/lib/events";
import { labelDelta } from "@/lib/kpi-delta";
import type { DashboardData } from "@/lib/dashboard";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import DashboardSkeleton from "./skeleton";
import { GrafikKesehatan, GrafikPergerakan } from "./grafik";

const BADGE_JENIS: Record<string, string> = {
  IN: "bg-primary-soft text-on-primary-soft border border-primary/20",
  OUT: "bg-warning-soft text-on-warning-soft border border-warning-border",
  ADJUSTMENT: "bg-plum-soft text-on-plum-soft border border-plum/20",
  OPENING: "bg-surface-muted text-secondary-text border border-border",
};

/** Label jenis transaksi khusus dashboard (berbahasa Inggris, seragam dengan navigasi). */
const JENIS_EN: Record<string, string> = {
  OPENING: "Opening Stock",
  IN: "Stock In",
  OUT: "Stock Out",
  ADJUSTMENT: "Stock Adjustment",
};

/**
 * Dashboard hanya menampilkan sampelrepresentatif (sesuai desain 02 Dashboard);
 * daftar penuh tetap bisa dibuka lewat "Lihat Semua".
 */
const BATAS_STOK_MENIPIS = 4;
const BATAS_KEDALUWARSA = 3;
const BATAS_ANTREAN = 3;

/** Tanggal ringkas WIB, mis. "05 Dec 2026". */
function formatTanggal(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

/** Tanggal beserta jam WIB, mis. "05 Dec 2026, 09:12". */
function formatTanggalWaktu(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [role, setRole] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    let ignore = false;

    Promise.all([
      apiFetch<DashboardData>("/api/v1/dashboard"),
      apiFetch<{ user: { role: string } }>("/api/v1/me"),
    ])
      .then(([dashboard, me]) => {
        if (ignore) return;
        setData(dashboard);
        setRole(me.user.role);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (ignore) return;
        setError(caught instanceof Error ? caught.message : "Failed to load dashboard data.");
      });

    return () => {
      ignore = true;
    };
  }, [reload]);

  if (!data && !error) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <section
        aria-label="Failed to Load Data"
        className="mx-auto flex w-full max-w-lg flex-col items-center gap-5 rounded-lg border border-border bg-surface p-8 text-center"
      >
        <span className="flex size-12 items-center justify-center rounded-full border border-danger-border bg-danger-soft text-on-danger-soft">
          <CircleX className="size-6" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="font-headline text-headline-md text-on-surface">Failed to load dashboard data</h2>
          <p className="font-body text-body-md text-pretty text-secondary-text">
            {error ?? "Connection to the server was lost or the request timed out. Check your network, then try reloading."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            onClick={() => {
              setError(null);
              setReload((nilai) => nilai + 1);
            }}
          >
            <RefreshCw className="size-4" />
            Reload
          </Button>
          <Button variant="outline" asChild>
            <Link href="/barang">Open Inventory</Link>
          </Button>
        </div>
      </section>
    );
  }

  const antreanUrl = role === "OWNER" || role === "ADMIN" ? "/persetujuan" : "/transaksi";
  const antreanJudul = role === "OWNER" || role === "ADMIN" ? "Approval Queue" : "My Requests";

  /** Owner memutuskan semua pengajuan, Admin hanya pengajuan milik Staff. */
  function bisaSetujui(item: DashboardData["menunggu"][number]): boolean {
    if (role === "OWNER") return true;
    if (role === "ADMIN") return item.requesterRole === "STAFF";
    return false;
  }

  async function setujui(item: DashboardData["menunggu"][number]) {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/v1/transactions/${item.id}/approve`, { method: "POST" });
      setData((current) =>
        current
          ? {
              ...current,
              menunggu: current.menunggu.filter((row) => row.id !== item.id),
              kpi: { ...current.kpi, menunggu: Math.max(0, current.kpi.menunggu - 1) },
            }
          : current,
      );
      toast.tampil({
        judul: `Transaction ${item.code} approved`,
        pesan: "Stock balance updated and recorded to Audit Log.",
        varian: "sukses",
      });
      window.dispatchEvent(new Event(EVENT_ANTREAN_BERUBAH));
    } catch (caught) {
      toast.tampil({
        judul: "Failed to approve request",
        pesan: caught instanceof Error ? caught.message : undefined,
        varian: "gagal",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-3.5 xl:col-span-8">
        {/* Ringkasan metrik */}
        <section aria-label="Ringkasan Metrik" className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[1.44fr_1fr_1fr]">
          <KartuKpi
            gelap
            label="Low Stock"
            nilai={data.kpi.stokMenipis}
            konteks={`${data.kesehatan.kritis} critical - ${data.kesehatan.menipis} low`}
            ikon={<TriangleAlert className="size-5" />}
            warnaIkon="bg-danger text-on-danger"
            delta={data.deltaKpi.stokMenipis}
            warnaNaik="text-warning"
            warnaTurun="text-sidebar-muted"
            tautan="/barang?status=KRITIS,MENIPIS"
            tautanLabel="Check Stock"
          />
          <KartuKpi
            label="Expiring Soon"
            nilai={data.kpi.hampirKedaluwarsa}
            konteks="≤ 30 days"
            ikon={<Clock className="size-5" />}
            warnaIkon="bg-warning-soft text-on-warning-soft"
            delta={data.deltaKpi.hampirKedaluwarsa}
            warnaNaik="text-on-danger-soft"
            warnaTurun="text-on-success-soft"
          />
          <KartuKpi
            label="Pending"
            nilai={data.kpi.menunggu}
            konteks={
              role === "STAFF"
                ? "your requests"
                : `${data.menunggu.filter((item) => bisaSetujui(item)).length} to review`
            }
            ikon={<ClipboardList className="size-5" />}
            warnaIkon="bg-primary-soft text-on-primary-soft"
            delta={data.deltaKpi.menunggu}
            warnaNaik="text-on-danger-soft"
            warnaTurun="text-on-success-soft"
          />
        </section>

        <GrafikPergerakan data={data.pergerakan} />

        {/* Stok menipis */}
        <section aria-label="Low Stock List" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-title text-title-md text-on-surface">Low Stock</h2>
            <Link
              href="/barang"
              className="inline-flex min-h-[44px] items-center rounded px-3 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              View All
            </Link>
          </div>

          {data.stokMenipis.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">All stock is above the minimum level</p>
              <p className="font-body text-body-sm text-secondary-text">
                No items need restocking right now.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="pl-4 text-right">Stock</TableHead>
                  <TableHead className="pl-4 text-right">Minimum</TableHead>
                  <TableHead className="pr-0 pl-4 text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stokMenipis.slice(0, BATAS_STOK_MENIPIS).map((item) => (
                  <TableRow key={item.productId}>
                    <TableCell>
                      <Link href={`/barang/${item.productId}`} className="hover:text-primary hover:underline">
                        {item.name}
                      </Link>
                    </TableCell>
                    <TableCell
                      className={`pl-4 text-right font-mono text-mono-md tabular-nums ${
                        item.level === "KRITIS" ? "text-on-danger-soft" : "text-on-warning-soft"
                      }`}
                    >
                      {formatAngka(item.availableStock)} {item.unit}
                    </TableCell>
                    <TableCell className="pl-4 text-right font-mono text-mono-md tabular-nums text-secondary-text">
                      {formatAngka(item.minStock)} {item.unit}
                    </TableCell>
                    <TableCell className="pr-0 pl-4 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-label text-label-sm ${
                          item.level === "KRITIS"
                            ? "border-danger-border bg-danger-soft text-on-danger-soft"
                            : "border-warning-border bg-warning-soft text-on-warning-soft"
                        }`}
                      >
                        {item.level === "KRITIS" ? (
                          <CircleX className="size-3" aria-hidden="true" />
                        ) : (
                          <TriangleAlert className="size-3" aria-hidden="true" />
                        )}
                        {item.level === "KRITIS" ? "Critical" : "Low"}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        {/* Hampir kedaluwarsa */}
        <section aria-label="Expiring Soon List" className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-title text-title-md text-on-surface">Expiring Soon</h2>
              <p className="font-body text-body-sm text-secondary-text">
                Nearest batches to prioritize (FEFO)
              </p>
            </div>
            <Link
              href="/barang"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded px-3 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              View All
            </Link>
          </div>

          {data.hampirKedaluwarsa.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">No batches expiring soon</p>
              <p className="font-body text-body-sm text-secondary-text">
                All active batches still have more than 30 days of shelf life.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-3">
              {data.hampirKedaluwarsa.slice(0, BATAS_KEDALUWARSA).map((item) => (
                <div
                  key={item.batchId}
                  className="flex h-full flex-col justify-between gap-2 rounded-md border border-border bg-surface-muted p-3 transition-colors duration-state-change hover:border-primary"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="truncate font-label text-label-sm text-on-surface">
                      {item.productName}{" "}
                      <span className="font-mono text-secondary-text">· {item.batchCode}</span>
                    </p>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 font-label text-label-sm tabular-nums ${
                        item.expired
                          ? "border-danger-border bg-danger-soft text-on-danger-soft"
                          : "border-warning-border bg-warning-soft text-on-warning-soft"
                      }`}
                    >
                      {item.expired ? "Expired" : `${item.daysLeft} days`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="whitespace-nowrap font-body text-body-sm tabular-nums text-secondary-text">
                      {formatTanggal(item.expiryDate)}
                    </span>
                    <span className="whitespace-nowrap font-mono text-mono-sm tabular-nums text-on-surface">
                      {formatAngka(item.quantity)} {item.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-4 xl:col-span-4 lg:h-full lg:min-h-0">
        <GrafikKesehatan kesehatan={data.kesehatan} />

        {/* Antrean */}
        <section aria-label="Approval Queue" className="flex min-h-0 flex-1 flex-col gap-3 rounded-lg border border-border bg-surface p-5">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h2 className="whitespace-nowrap font-title text-title-md text-on-surface">{antreanJudul}</h2>
            <Link
              href={antreanUrl}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded px-2 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              View All
            </Link>
          </div>

          {data.menunggu.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">No pending requests</p>
              <p className="font-body text-body-sm text-secondary-text">
                All inbound, outbound, and adjustment transactions have been processed.
              </p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
              {data.menunggu.slice(0, BATAS_ANTREAN).map((item) => (
                <article
                  key={item.id}
                  className="flex shrink-0 flex-col gap-2.5 rounded-md border border-border bg-surface-muted p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 font-label text-label-sm ${
                        BADGE_JENIS[item.type] ?? "border border-border bg-surface text-on-surface-muted"
                      }`}
                    >
                      {JENIS_EN[item.type] ?? item.type}
                    </span>
                    <span className="whitespace-nowrap font-body text-label-sm tabular-nums text-secondary-text">
                      {formatTanggalWaktu(item.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <p className="font-label text-label-lg text-on-surface">{item.requesterName}</p>
                    <p className="font-mono text-mono-sm tabular-nums text-secondary-text">
                      {item.code} • {item.itemCount} item
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2 border-t border-border pt-2.5">
                    <Link
                      href={`/transaksi/${item.id}`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded px-3 py-2 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
                    >
                      View
                    </Link>
                    {bisaSetujui(item) ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void setujui(item)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {busyId === item.id ? "Saving..." : "Approve"}
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function KartuKpi({
  label,
  nilai,
  konteks,
  ikon,
  warnaIkon,
  delta,
  warnaNaik,
  warnaTurun,
  tautan,
  tautanLabel,
  gelap = false,
}: {
  label: string;
  nilai: number;
  konteks: string;
  ikon: React.ReactNode;
  warnaIkon: string;
  /** Selisih jumlah KPI dibanding kemarin (desain 02 Dashboard). */
  delta: number;
  warnaNaik: string;
  warnaTurun: string;
  tautan?: string;
  tautanLabel?: string;
  gelap?: boolean;
}) {
  const warnaDelta =
    delta === 0 ? (gelap ? "text-sidebar-muted" : "text-secondary-text") : delta > 0 ? warnaNaik : warnaTurun;

  return (
    <article
      className={
        gelap
          ? "flex h-full flex-col justify-between gap-3 rounded-lg bg-sidebar p-4 text-on-sidebar"
          : "flex h-full flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-on-surface"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {/* Judul diberi tinggi dua baris agar baris angka sejajar di semua kartu. */}
          <h2
            className={`min-h-[2lh] font-label text-label-md ${gelap ? "text-sidebar-muted" : "text-secondary-text"}`}
          >
            {label}
          </h2>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className={`font-mono text-mono-display tabular-nums ${gelap ? "text-on-sidebar" : "text-on-surface"}`}>{nilai}</span>
            <span
              className={`font-body text-body-sm tabular-nums ${gelap ? "text-sidebar-muted" : "text-secondary-text"}`}
            >
              {konteks}
            </span>
          </div>
        </div>
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-md ${warnaIkon}`}>{ikon}</span>
      </div>
      <div
        className={`flex min-h-[24px] items-center justify-between gap-3 border-t pt-2.5 ${gelap ? "border-sidebar-hover" : "border-border"}`}
      >
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap font-body text-label-sm tabular-nums ${warnaDelta}`}
        >
          {delta > 0 ? (
            <TrendingUp className="size-4 shrink-0" aria-hidden="true" />
          ) : delta < 0 ? (
            <TrendingDown className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Minus className="size-4 shrink-0" aria-hidden="true" />
          )}
          {labelDelta(delta)}
        </span>
        {tautan ? (
          <Link
            href={tautan}
            className={`relative inline-flex items-center gap-1 whitespace-nowrap font-body text-label-sm transition-opacity duration-state-change hover:opacity-80 after:absolute after:-inset-y-3.5 after:left-0 after:right-0 ${
              gelap ? "text-on-sidebar" : "text-on-surface"
            }`}
          >
            {tautanLabel}
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </article>
  );
}
