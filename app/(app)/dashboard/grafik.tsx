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
import { bagiSudut, busurSegmen } from "@/lib/grafik-donat";
import { labelTanggalPenuh, potongGrafik, type RentangGrafik } from "@/lib/grafik-rentang";
import { todayWib } from "@/lib/stock";
import { Dropdown } from "@/components/ui/dropdown";

const MASUK = "#21616A";
const KELUAR = "#EFA00F";
const GRID = "#E8DFD1";
const TRACK = "#EFE8DC";
const AMAN = "#2F7A4D";
const MENIPIS = "#EFA00F";
const KRITIS = "#B23A2E";

function TooltipIsi({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string; payload?: { tanggalLengkap?: string } }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  const tanggalLengkap = payload[0]?.payload?.tanggalLengkap ?? label;

  return (
    <div className="min-w-[172px] rounded-md border border-sidebar-hover bg-sidebar px-3.5 py-2.5 text-on-sidebar shadow-lg">
      <p className="mb-1.5 font-label text-label-sm text-sidebar-muted">{tanggalLengkap}</p>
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
  const potongan = potongGrafik(data, rentang);
  const tanggalLengkap = labelTanggalPenuh(
    potongan.map((baris) => baris.date),
    todayWib().getUTCFullYear(),
  );
  const chart = potongan.map((baris, index) => ({ ...baris, tanggalLengkap: tanggalLengkap[index] }));
  /** Sumbu X dirapatkan agar label tidak bertumpuk pada rentang panjang. */
  const intervalTick = rentang === "7" ? 0 : Math.max(1, Math.floor(chart.length / 6));
  const periode =
    chart.length > 0
      ? `Total inbound & outbound units · ${chart[0].date}–${chart[chart.length - 1].date} ${todayWib().getUTCFullYear()}`
      : "No stock movement yet";

  return (
    <section aria-label="Stock Movement Chart" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-title-md text-on-surface">Stock Movement</h2>
          <p className="font-body text-body-sm text-secondary-text">{periode}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full bg-primary" />
            <span className="font-label text-label-sm text-on-surface">Stock In</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full bg-warning" />
            <span className="font-label text-label-sm text-on-surface">Stock Out</span>
          </span>
          <Dropdown
            id="chart-range-trigger"
            label="Select chart range"
            value={rentang}
            onChange={(value) => setRentang(value as RentangGrafik)}
            align="right"
            variant="pill"
            opsi={[
              { value: "7", label: "7 Days" },
              { value: "30", label: "30 Days" },
              { value: "bulan", label: "This Month" },
            ]}
          />
        </div>
      </div>

      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <defs>
              <linearGradient id="grad-masuk" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={MASUK} stopOpacity={0.18} />
                <stop offset="50%" stopColor={MASUK} stopOpacity={0.09} />
                <stop offset="75%" stopColor={MASUK} stopOpacity={0.03} />
                <stop offset="100%" stopColor={MASUK} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="grad-keluar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={KELUAR} stopOpacity={0.18} />
                <stop offset="50%" stopColor={KELUAR} stopOpacity={0.09} />
                <stop offset="75%" stopColor={KELUAR} stopOpacity={0.03} />
                <stop offset="100%" stopColor={KELUAR} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={GRID} strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              interval={intervalTick}
              minTickGap={12}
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
              name="Stock In"
              stroke={MASUK}
              strokeWidth={2.5}
              fill="url(#grad-masuk)"
              dot={{ r: 3, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 4.5, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="keluar"
              name="Stock Out"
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

/** Donat kesehatan stok (busur bersegmen dengan celah, sesuai desain dashboard). */
export function GrafikKesehatan({ kesehatan }: { kesehatan: DashboardData["kesehatan"] }) {
  const [sorot, setSorot] = useState<string | null>(null);
  const total = kesehatan.total;
  const data = [
    { key: "aman", name: "Safe", value: kesehatan.aman, color: AMAN },
    { key: "menipis", name: "Low", value: kesehatan.menipis, color: MENIPIS },
    { key: "kritis", name: "Critical", value: kesehatan.kritis, color: KRITIS },
  ];
  const persenAman = total === 0 ? 0 : Math.round((kesehatan.aman / total) * 100);
  const busur = bagiSudut(data.map((entry) => entry.value));
  const aktif = data.filter((entry) => entry.value > 0);
  /** Segmen yang sedang disorot: angka tengah mengikuti nilainya (referensi Stitch). */
  const disorot = data.find((entry) => entry.key === sorot);
  const persen = (nilai: number) => (total === 0 ? 0 : Math.round((nilai / total) * 100));

  return (
    <section aria-label="Stock Health" className="flex shrink-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-title text-title-md text-on-surface">Stock Health</h2>
          <p className="font-body text-body-sm tabular-nums text-secondary-text">
            Distribution of {total} active SKUs
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full border border-success-border bg-success-soft px-2.5 py-1 font-label text-label-sm tabular-nums text-on-success-soft">
          {persenAman}% Safe
        </span>
      </div>

      <div className="flex items-center justify-center py-1">
        <div className="relative flex size-32 items-center justify-center">
          <svg viewBox="0 0 140 140" className="size-full" role="img" aria-label="Stock health distribution">
            <circle cx="70" cy="70" r="52" fill="none" stroke={TRACK} strokeWidth={22} />
            {aktif.map((entry, index) => (
              <path
                key={entry.key}
                d={busurSegmen(busur[index].awal, busur[index].akhir)}
                fill={entry.color}
                data-health-key={entry.key}
                onMouseEnter={() => setSorot(entry.key)}
                onMouseLeave={() => setSorot(null)}
                style={{
                  opacity: sorot && sorot !== entry.key ? 0.28 : 1,
                  transform: sorot === entry.key ? "scale(1.035)" : "scale(1)",
                  transformBox: "view-box",
                  transformOrigin: "50% 50%",
                  cursor: "pointer",
                  transition: "opacity 180ms ease, transform 180ms ease",
                }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-headline-md leading-none font-bold tabular-nums text-on-surface">
              {disorot ? disorot.value : total}
            </span>
            <span className="mt-1 font-body text-label-sm text-secondary-text">
              {disorot ? `${disorot.name} · ${persen(disorot.value)}%` : "Total SKU"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1 border-t border-border pt-2">
        {data.map((entry) => (
          <div
            key={entry.key}
            onMouseEnter={() => setSorot(entry.key)}
            onMouseLeave={() => setSorot(null)}
            className="flex cursor-pointer items-center justify-between gap-3 rounded px-2 py-1 transition-[opacity,background-color] duration-[180ms] ease-[cubic-bezier(0.25,0.1,0.25,1)] hover:bg-surface-muted"
            style={{ opacity: sorot && sorot !== entry.key ? 0.4 : 1 }}
          >
            <span className="flex items-center gap-2 font-label text-label-md text-on-surface">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-secondary-text">
              {entry.value} SKU · {persen(entry.value)}%
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
