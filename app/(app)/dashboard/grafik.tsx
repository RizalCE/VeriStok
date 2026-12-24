"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardData } from "@/lib/dashboard";
import { potongGrafik, type RentangGrafik } from "@/lib/grafik-rentang";
import { Dropdown } from "@/components/ui/dropdown";

const MASUK = "#21616A";
const KELUAR = "#EFA00F";
const GRID = "#E8DFD1";
const AMAN = "#2F7A4D";
const MENIPIS = "#EFA00F";
const KRITIS = "#B23A2E";

function TooltipIsi({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="min-w-[172px] rounded-md border border-sidebar-hover bg-sidebar px-3.5 py-2.5 text-on-sidebar shadow-lg">
      <p className="mb-1.5 font-label text-label-sm text-sidebar-muted">{label}</p>
      {payload.map((item) => (
        <div key={item.name} className="mb-1 flex items-center justify-between gap-4 last:mb-0">
          <span className="flex items-center gap-1.5 font-body text-body-sm">
            <span className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.name}
          </span>
          <span className="font-mono text-mono-md font-bold tabular-nums">{item.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Grafik pergerakan stok 7 hari, 30 hari, atau bulan berjalan sesuai desain dashboard. */
export function GrafikPergerakan({ data }: { data: DashboardData["pergerakan"] }) {
  const [rentang, setRentang] = useState<RentangGrafik>("7");
  const chart = potongGrafik(data, rentang);
  const periode =
    chart.length > 0
      ? `Total unit masuk & keluar · ${chart[0].date}–${chart[chart.length - 1].date} ${new Date().getFullYear()}`
      : "Belum ada pergerakan stok";

  return (
    <section aria-label="Grafik Pergerakan Stok" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-title-md text-on-surface">Pergerakan Stok</h2>
          <p className="font-body text-body-sm text-secondary-text">{periode}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full bg-primary" />
            <span className="font-label text-label-sm text-on-surface">Barang Masuk</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full bg-warning" />
            <span className="font-label text-label-sm text-on-surface">Barang Keluar</span>
          </span>
          <Dropdown
            id="chart-range-trigger"
            label="Pilih rentang waktu grafik"
            value={rentang}
            onChange={(value) => setRentang(value as RentangGrafik)}
            align="right"
            variant="pill"
            opsi={[
              { value: "7", label: "7 Hari" },
              { value: "30", label: "30 Hari" },
              { value: "bulan", label: "Bulan Ini" },
            ]}
          />
        </div>
      </div>

      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <defs>
              <linearGradient id="grad-masuk" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={MASUK} stopOpacity={0.12} />
                <stop offset="100%" stopColor={MASUK} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="grad-keluar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={KELUAR} stopOpacity={0.12} />
                <stop offset="100%" stopColor={KELUAR} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={GRID} strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#728184", fontSize: 12, fontFamily: "var(--font-jetbrains-mono)" }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#728184", fontSize: 12, fontFamily: "var(--font-jetbrains-mono)" }}
              width={44}
            />
            <Tooltip content={<TooltipIsi />} cursor={{ stroke: "#95B5BA", strokeDasharray: "3 3" }} />
            <Area
              type="monotone"
              dataKey="masuk"
              name="Barang Masuk"
              stroke={MASUK}
              strokeWidth={2.5}
              fill="url(#grad-masuk)"
              dot={{ r: 3, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 4.5, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="keluar"
              name="Barang Keluar"
              stroke={KELUAR}
              strokeWidth={2.5}
              fill="url(#grad-keluar)"
              dot={{ r: 3, fill: KELUAR, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 4.5, fill: KELUAR, stroke: "#FFFFFF", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/** Donat kesehatan stok (SVG statis, sesuai desain dashboard). */
export function GrafikKesehatan({ kesehatan }: { kesehatan: DashboardData["kesehatan"] }) {
  const total = kesehatan.total;
  const data = [
    { name: "Aman", value: kesehatan.aman, color: AMAN },
    { name: "Menipis", value: kesehatan.menipis, color: MENIPIS },
    { name: "Kritis", value: kesehatan.kritis, color: KRITIS },
  ];
  const keliling = 289.03;
  const persenAman = total === 0 ? 0 : Math.round((kesehatan.aman / total) * 100);
  let offset = 0;

  return (
    <section aria-label="Kesehatan Stok" className="flex shrink-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-title text-title-md text-on-surface">Kesehatan Stok</h2>
          <p className="font-body text-body-sm tabular-nums text-secondary-text">
            Distribusi {total} SKU aktif
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full border border-success-border bg-success-soft px-2.5 py-1 font-label text-label-sm tabular-nums text-on-success-soft">
          {persenAman}% Aman
        </span>
      </div>

      <div className="flex items-center justify-center py-1">
        <div className="relative flex size-28 items-center justify-center">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label="Distribusi kesehatan stok">
            <circle cx="60" cy="60" r="46" fill="none" stroke={GRID} strokeWidth={14} />
            {data.map((entry) => {
              const panjang = total === 0 ? 0 : (entry.value / total) * keliling;
              const geser = -offset;
              offset += panjang;
              return (
                <circle
                  key={entry.name}
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke={entry.color}
                  strokeWidth={14}
                  strokeDasharray={`${panjang} ${keliling}`}
                  strokeDashoffset={geser}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-headline-md leading-none font-bold tabular-nums text-on-surface">
              {total}
            </span>
            <span className="mt-1 font-body text-label-sm text-secondary-text">Total SKU</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-2">
        {data.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-label text-label-md text-on-surface">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
              {entry.value} SKU · {total === 0 ? 0 : Math.round((entry.value / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
