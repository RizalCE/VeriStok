"use client";

import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardData } from "@/lib/dashboard";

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
    <div className="rounded-lg bg-teal-900 px-3 py-2 text-white shadow-lg">
      <p className="text-[13px] font-semibold text-cream-200">{label}</p>
      {payload.map((item) => (
        <p key={item.name} className="flex items-center gap-2 text-[13px]">
          <span className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
          <span className="text-white/80">{item.name}</span>
          <span className="ml-auto font-medium text-white">{item.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Grafik pergerakan stok 7 hari (line chart) sesuai desain FigCraft. */
export function GrafikPergerakan({ data }: { data: DashboardData["pergerakan"] }) {
  return (
    <section className="rounded-xl border border-cream-100 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-teal-900">Pergerakan Stok 7 Hari</h2>
          <p className="text-[13px] text-gray-600">Jumlah barang masuk dan keluar yang sudah disetujui</p>
        </div>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1 text-[13px] font-medium">
            <span className="size-2 rounded-full" style={{ backgroundColor: MASUK }} />
            Barang Masuk
          </span>
          <span className="flex items-center gap-1 text-[13px] font-medium">
            <span className="size-2 rounded-full" style={{ backgroundColor: KELUAR }} />
            Barang Keluar
          </span>
          <span className="rounded-full border border-cream-100 bg-cream-50 px-3 py-1 text-[13px] font-semibold text-teal-900">
            7 Hari
          </span>
        </div>
      </div>

      <div className="mt-4 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: "#5A6B6F", fontSize: 13 }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#5A6B6F", fontSize: 13 }} width={40} />
            <Tooltip content={<TooltipIsi />} cursor={{ stroke: "#5D8A91" }} />
            <Line
              type="monotone"
              dataKey="masuk"
              name="Barang Masuk"
              stroke={MASUK}
              strokeWidth={2}
              dot={{ r: 3, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 4, fill: MASUK, stroke: "#FFFFFF", strokeWidth: 2 }}
            />
            <Line
              type="monotone"
              dataKey="keluar"
              name="Barang Keluar"
              stroke={KELUAR}
              strokeWidth={2}
              dot={{ r: 3, fill: KELUAR, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 4, fill: KELUAR, stroke: "#FFFFFF", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/** Donat kesehatan stok sesuai desain FigCraft. */
export function GrafikKesehatan({ kesehatan }: { kesehatan: DashboardData["kesehatan"] }) {
  const data = [
    { name: "Aman", value: kesehatan.aman, color: AMAN },
    { name: "Menipis", value: kesehatan.menipis, color: MENIPIS },
    { name: "Kritis", value: kesehatan.kritis, color: KRITIS },
  ];

  return (
    <section className="rounded-xl border border-cream-100 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col">
          <h2 className="text-xl font-semibold text-teal-900">Kesehatan Stok</h2>
          <p className="text-[13px] text-gray-600">Distribusi status barang</p>
        </div>
        <span className="flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-1 text-[13px] font-semibold text-green-700">
          {kesehatan.total} SKU
        </span>
      </div>

      <div className="relative mx-auto mt-2 h-[128px] w-[128px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius={44} outerRadius={64} strokeWidth={0} startAngle={90} endAngle={-270}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[31px] font-bold leading-none text-teal-900">{kesehatan.total}</span>
          <span className="text-[13px] text-gray-500">Total SKU</span>
        </div>
      </div>

      <ul className="mt-2 flex flex-col gap-2 border-t border-cream-100 pt-2">
        {data.map((entry) => (
          <li key={entry.name} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[13px] font-semibold text-teal-900">
              <span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="text-[13px] font-medium text-gray-600">{entry.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
