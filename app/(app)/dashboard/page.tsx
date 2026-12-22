"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronRight,
  ClipboardCheck,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatAngka } from "@/lib/angka";
import { JENIS_TRANSAKSI } from "@/lib/jenis-transaksi";
import type { DashboardData } from "@/lib/dashboard";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import DashboardSkeleton from "./skeleton";
import { GrafikKesehatan, GrafikPergerakan } from "./grafik";

const BADGE_JENIS: Record<string, string> = {
  IN: "bg-teal-50 border-teal-200 text-teal-700",
  OUT: "bg-amber-50 border-amber-100 text-amber-dark",
  ADJUSTMENT: "bg-plum-50 border-plum-200 text-plum-700",
  OPENING: "bg-gray-50 border-gray-100 text-gray-600",
};

function formatTanggal(value: string): string {
  return new Date(value).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
}

function formatTanggalPanjang(value: Date): string {
  return value.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [role, setRole] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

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
      <div className="flex flex-col items-start gap-5 rounded-2xl border border-cream-100 bg-white p-6">
        <span className="flex size-12 items-center justify-center rounded-full bg-red-50">
          <AlertTriangle className="size-6 text-red-600" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold text-teal-900">Gagal memuat data</h1>
          <p className="max-w-md text-sm text-gray-600">
            {error ?? "Terjadi kesalahan saat memuat dashboard. Coba muat ulang halaman."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => {
              setError(null);
              setReload((nilai) => nilai + 1);
            }}
          >
            <RefreshCw className="size-4" />
            Coba lagi
          </Button>
          <Button variant="outline" asChild>
            <Link href="/barang">Kembali ke Barang</Link>
          </Button>
        </div>
      </div>
    );
  }

  const antreanUrl = role === "OWNER" || role === "ADMIN" ? "/persetujuan" : "/transaksi";
  const antreanJudul = role === "OWNER" || role === "ADMIN" ? "Antrean Persetujuan" : "Pengajuan Saya";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-teal-900">Dashboard</h1>
        <p className="text-[13px] font-medium text-gray-600">{formatTanggalPanjang(new Date())}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <KartuKpi
              gelap
              label="Stok Menipis"
              nilai={data.kpi.stokMenipis}
              konteks={`dari ${data.kesehatan.total} barang aktif`}
              ikon={<AlertTriangle className="size-5 text-white" />}
              warnaIkon="bg-red-600"
              tautan="/barang"
            />
            <KartuKpi
              label="Hampir Kedaluwarsa"
              nilai={data.kpi.hampirKedaluwarsa}
              konteks="batch perlu ditonton"
              ikon={<AlertTriangle className="size-5 text-amber-400" />}
              warnaIkon="border border-amber-100 bg-amber-50"
              tautan="/barang"
            />
            <KartuKpi
              label="Pengajuan Menunggu"
              nilai={data.kpi.menunggu}
              konteks="menunggu keputusan"
              ikon={<ClipboardCheck className="size-5 text-teal-700" />}
              warnaIkon="border border-teal-100 bg-teal-50"
              tautan={antreanUrl}
            />
          </div>

          <GrafikPergerakan data={data.pergerakan} />

          <section className="rounded-xl border border-cream-100 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-100 px-4 py-4">
              <h2 className="text-xl font-semibold text-teal-900">Stok Menipis</h2>
              <Button variant="outline" className="h-11 px-4 text-base" asChild>
                <Link href="/barang">
                  Lihat semua
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50">
                  <TableHead>Nama Produk</TableHead>
                  <TableHead className="text-right">Stok Tersedia</TableHead>
                  <TableHead className="text-right">Stok Minimum</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stokMenipis.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-muted-foreground">
                      Tidak ada barang dengan stok menipis.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.stokMenipis.map((item) => (
                    <TableRow key={item.productId}>
                      <TableCell>
                        <Link href={`/barang/${item.productId}`} className="font-medium hover:underline">
                          {item.name}
                        </Link>
                        <span className="block font-mono text-xs text-muted-foreground">{item.sku}</span>
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${
                          item.level === "KRITIS" ? "text-red-600" : "text-amber-dark"
                        }`}
                      >
                        {formatAngka(item.availableStock)} {item.unit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatAngka(item.minStock)} {item.unit}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-semibold ${
                            item.level === "KRITIS"
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-amber-100 bg-amber-50 text-amber-dark"
                          }`}
                        >
                          <AlertTriangle className="size-3.5" />
                          {item.level === "KRITIS" ? "Kritis" : "Menipis"}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border border-cream-100 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-100 px-4 py-4">
              <div className="flex flex-col">
                <h2 className="text-xl font-semibold text-teal-900">Hampir Kedaluwarsa</h2>
                <p className="text-[13px] text-gray-600">Batch yang mendekati atau sudah lewat tanggal kedaluwarsa</p>
              </div>
              <Button variant="outline" className="h-11 px-4 text-base" asChild>
                <Link href="/barang">
                  Lihat semua
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {data.hampirKedaluwarsa.length === 0 ? (
                <p className="text-sm text-muted-foreground">Tidak ada batch yang hampir kedaluwarsa.</p>
              ) : (
                data.hampirKedaluwarsa.map((item) => (
                  <div
                    key={item.batchId}
                    className={`flex flex-col gap-2 rounded-lg border border-cream-200 p-3 ${
                      item.expired ? "bg-red-50" : "bg-cream-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-semibold text-teal-900">{item.productName}</span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-semibold ${
                          item.expired
                            ? "border-red-200 bg-red-50 text-red-700"
                            : "border-amber-100 bg-amber-50 text-amber-dark"
                        }`}
                      >
                        <AlertTriangle className="size-3.5" />
                        {item.expired ? "Kedaluwarsa" : `${item.daysLeft} hari`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-gray-600">
                        {formatTanggal(item.expiryDate)} · {item.batchCode}
                      </span>
                      <span className="font-medium text-teal-900">
                        {formatAngka(item.quantity)} {item.unit}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <GrafikKesehatan kesehatan={data.kesehatan} />

          <section className="rounded-xl border border-cream-100 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-100 px-4 py-4">
              <h2 className="text-xl font-semibold text-teal-900">{antreanJudul}</h2>
              <Button variant="outline" className="h-11 px-4 text-base" asChild>
                <Link href={antreanUrl}>
                  Lihat semua
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            </div>
            <div className="flex flex-col gap-3 p-4">
              {data.menunggu.length === 0 ? (
                <p className="text-sm text-muted-foreground">Tidak ada pengajuan yang menunggu.</p>
              ) : (
                data.menunggu.map((item) => (
                  <article key={item.id} className="flex flex-col gap-2 rounded-lg border border-cream-100 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-semibold ${
                          BADGE_JENIS[item.type] ?? "border-gray-100 bg-gray-50 text-gray-600"
                        }`}
                      >
                        {JENIS_TRANSAKSI[item.type] ?? item.type}
                      </span>
                      <span className="text-[13px] font-medium text-gray-600">{formatTanggal(item.createdAt)}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-teal-900">{item.requesterName}</span>
                      <span className="text-[13px] text-gray-600">
                        {item.code} · {item.summary}
                      </span>
                    </div>
                    <div className="border-t border-cream-100 pt-2">
                      <Link
                        href={antreanUrl}
                        className="text-[13px] font-semibold text-teal-700 hover:underline"
                      >
                        Buka pengajuan
                      </Link>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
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
  gelap = false,
}: {
  label: string;
  nilai: number;
  konteks: string;
  ikon: React.ReactNode;
  warnaIkon: string;
  tautan: string;
  gelap?: boolean;
}) {
  return (
    <article
      className={
        gelap
          ? "flex flex-col gap-4 rounded-xl bg-teal-900 p-4"
          : "flex flex-col gap-4 rounded-xl border border-cream-100 bg-white p-4"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className={gelap ? "text-2xl font-semibold text-cream-200" : "text-base font-semibold text-gray-600"}>
            {label}
          </span>
          <span className="flex items-baseline gap-2">
            <span className={`text-[31px] font-bold leading-none ${gelap ? "text-white" : "text-teal-900"}`}>
              {nilai}
            </span>
            <span className={gelap ? "text-[13px] text-cream-200" : "text-[13px] text-gray-600"}>{konteks}</span>
          </span>
        </div>
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-lg ${warnaIkon}`}>{ikon}</span>
      </div>
      <div
        className={`flex items-center justify-between gap-2 border-t pt-3 ${
          gelap ? "border-teal-700" : "border-cream-200"
        }`}
      >
        <span className={`flex items-center gap-1 text-[13px] ${gelap ? "text-cream-200" : "text-gray-500"}`}>
          <TrendingUp className="size-4" />
          {konteks}
        </span>
        <Link href={tautan} className="flex items-center gap-1 text-[13px] font-semibold text-teal-700 hover:underline">
          Lihat detail
          <ChevronRight className="size-4" />
        </Link>
      </div>
    </article>
  );
}
