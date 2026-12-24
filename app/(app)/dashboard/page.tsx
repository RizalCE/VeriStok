"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  ClipboardList,
  Clock,
  CircleX,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { EVENT_ANTREAN_BERUBAH } from "@/lib/events";
import { JENIS_TRANSAKSI } from "@/lib/jenis-transaksi";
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

function formatTanggal(value: string): string {
  return new Date(value).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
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
        setError(caught instanceof Error ? caught.message : "Gagal memuat data dashboard.");
      });

    return () => {
      ignore = true;
    };
  }, [reload]);

  if (!data && !error) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <section
        aria-label="Gagal Memuat Data"
        className="mx-auto flex w-full max-w-lg flex-col items-center gap-5 rounded-lg border border-border bg-surface p-8 text-center"
      >
        <span className="flex size-12 items-center justify-center rounded-full border border-danger-border bg-danger-soft text-on-danger-soft">
          <CircleX className="size-6" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="font-headline text-headline-md text-on-surface">Gagal memuat data dashboard</h2>
          <p className="font-body text-body-md text-pretty text-secondary-text">
            {error ?? "Koneksi ke server terputus atau permintaan melebihi batas waktu. Periksa jaringan Anda, lalu coba muat ulang."}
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
            Muat Ulang
          </Button>
          <Button variant="outline" asChild>
            <Link href="/barang">Buka Daftar Barang</Link>
          </Button>
        </div>
      </section>
    );
  }

  const antreanUrl = role === "OWNER" || role === "ADMIN" ? "/persetujuan" : "/transaksi";
  const antreanJudul = role === "OWNER" || role === "ADMIN" ? "Antrean Persetujuan" : "Pengajuan Saya";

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
        judul: `Transaksi ${item.code} disetujui`,
        pesan: "Saldo stok telah diperbarui dan dicatat ke Audit Log.",
        varian: "sukses",
      });
      window.dispatchEvent(new Event(EVENT_ANTREAN_BERUBAH));
    } catch (caught) {
      toast.tampil({
        judul: "Gagal menyetujui pengajuan",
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
            label="Stok Menipis"
            nilai={data.kpi.stokMenipis}
            konteks={`${data.kesehatan.kritis} kritis · ${data.kesehatan.menipis} min`}
            ikon={<TriangleAlert className="size-5" />}
            warnaIkon="bg-danger text-on-danger"
            tautan="/barang?status=KRITIS,MENIPIS"
            tautanLabel="Lihat barang"
          />
          <KartuKpi
            label="Hampir Kedaluwarsa"
            nilai={data.kpi.hampirKedaluwarsa}
            konteks="batch ≤ 30 hari"
            ikon={<Clock className="size-5" />}
            warnaIkon="bg-warning-soft text-on-warning-soft"
            tautan="/barang"
            tautanLabel="Lihat batch"
          />
          <KartuKpi
            label="Pengajuan Menunggu"
            nilai={data.kpi.menunggu}
            konteks={role === "STAFF" ? "pengajuan Anda" : "antrean menunggu"}
            ikon={<ClipboardList className="size-5" />}
            warnaIkon="bg-primary-soft text-on-primary-soft"
            tautan={antreanUrl}
            tautanLabel="Buka antrean"
          />
        </section>

        <GrafikPergerakan data={data.pergerakan} />

        {/* Stok menipis */}
        <section aria-label="Daftar Stok Menipis" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-title text-title-md text-on-surface">Stok Menipis</h2>
            <Link
              href="/barang"
              className="inline-flex min-h-[44px] items-center rounded px-3 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              Lihat Semua
            </Link>
          </div>

          {data.stokMenipis.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">Semua stok di atas batas minimum</p>
              <p className="font-body text-body-sm text-secondary-text">
                Tidak ada barang yang perlu pengadaan ulang saat ini.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Barang</TableHead>
                  <TableHead className="pl-4 text-right">Stok</TableHead>
                  <TableHead className="pl-4 text-right">Minimum</TableHead>
                  <TableHead className="pr-0 pl-4 text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stokMenipis.map((item) => (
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
                        {item.level === "KRITIS" ? "Kritis" : "Menipis"}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        {/* Hampir kedaluwarsa */}
        <section aria-label="Daftar Hampir Kedaluwarsa" className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-title text-title-md text-on-surface">Hampir Kedaluwarsa</h2>
              <p className="font-body text-body-sm text-secondary-text">
                Batch terdekat yang perlu diprioritaskan (FEFO)
              </p>
            </div>
            <Link
              href="/barang"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded px-3 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              Lihat Semua
            </Link>
          </div>

          {data.hampirKedaluwarsa.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">Tidak ada batch mendekati kedaluwarsa</p>
              <p className="font-body text-body-sm text-secondary-text">
                Semua batch aktif masih memiliki masa simpan lebih dari 30 hari.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-3">
              {data.hampirKedaluwarsa.map((item) => (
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
                      {item.expired ? "Kedaluwarsa" : `${item.daysLeft} hari`}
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
        <section aria-label="Antrean Persetujuan" className="flex min-h-0 flex-1 flex-col gap-3 rounded-lg border border-border bg-surface p-5">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h2 className="whitespace-nowrap font-title text-title-md text-on-surface">{antreanJudul}</h2>
            <Link
              href={antreanUrl}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded px-2 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
            >
              Lihat Semua
            </Link>
          </div>

          {data.menunggu.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-4">
              <p className="font-label text-label-md text-on-surface">Tidak ada pengajuan menunggu</p>
              <p className="font-body text-body-sm text-secondary-text">
                Semua transaksi masuk, keluar, dan koreksi sudah diproses.
              </p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
              {data.menunggu.map((item) => (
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
                      {JENIS_TRANSAKSI[item.type] ?? item.type}
                    </span>
                    <span className="whitespace-nowrap font-body text-label-sm tabular-nums text-secondary-text">
                      {formatTanggal(item.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <p className="font-label text-label-lg text-on-surface">{item.requesterName}</p>
                    <p className="font-mono text-mono-sm tabular-nums text-secondary-text">
                      {item.code} • {item.itemCount} item
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      href={`/transaksi/${item.id}`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded px-3 py-2 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
                    >
                      Lihat
                    </Link>
                    {bisaSetujui(item) ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void setujui(item)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary transition-colors duration-state-change hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {busyId === item.id ? "Menyimpan..." : "Setujui"}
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
  tautan,
  tautanLabel,
  gelap = false,
}: {
  label: string;
  nilai: number;
  konteks: string;
  ikon: React.ReactNode;
  warnaIkon: string;
  tautan: string;
  tautanLabel: string;
  gelap?: boolean;
}) {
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
          <h2 className={`font-label text-label-md ${gelap ? "text-sidebar-muted" : "text-secondary-text"}`}>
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
      <div className={`flex items-center border-t pt-2.5 ${gelap ? "border-sidebar-hover" : "border-border"}`}>
        <Link
          href={tautan}
          className="inline-flex min-h-[44px] items-center gap-1 rounded px-1 font-label text-label-md text-primary transition-colors duration-state-change hover:bg-primary-soft"
        >
          {tautanLabel}
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
