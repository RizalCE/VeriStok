/**
 * Data dashboard (PRD F09) sesuai desain FigCraft (design/VeriStok.fig).
 *
 * Semua aturan di sini murni database, jadi bisa diuji tanpa Supabase.
 * Staff hanya melihat pengajuan miliknya sendiri.
 */
import { db } from "@/lib/db";
import { kodeTransaksi } from "@/lib/jenis-transaksi";
import { todayWib } from "@/lib/stock";
import type { SessionUser } from "@/lib/auth";

const DAY = 24 * 60 * 60 * 1000;

export type StokMenipisItem = {
  productId: string;
  name: string;
  sku: string;
  availableStock: number;
  minStock: number;
  unit: string;
  level: "MENIPIS" | "KRITIS";
};

export type HampirKedaluwarsaItem = {
  batchId: string;
  productName: string;
  batchCode: string;
  expiryDate: string;
  daysLeft: number;
  quantity: number;
  unit: string;
  expired: boolean;
};

export type PengajuanItem = {
  id: string;
  code: string;
  type: string;
  requesterName: string;
  /** Role pengaju; Admin hanya boleh memutuskan pengajuan Staff. */
  requesterRole: string;
  createdAt: string;
  itemCount: number;
  totalQuantity: number;
  summary: string;
};

export type DashboardData = {
  kpi: { stokMenipis: number; hampirKedaluwarsa: number; menunggu: number };
  /** Selisih KPI dibanding akhir kemarin (positif = jumlahnya bertambah). */
  deltaKpi: { stokMenipis: number; hampirKedaluwarsa: number; menunggu: number };
  stokMenipis: StokMenipisItem[];
  hampirKedaluwarsa: HampirKedaluwarsaItem[];
  menunggu: PengajuanItem[];
  kesehatan: { total: number; aman: number; menipis: number; kritis: number };
  pergerakan: { date: string; masuk: number; keluar: number }[];
};


/** Tanggal "YYYY-MM-DD" di zona WIB. */
function tanggalWib(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

/**
 * Awal hari ini menurut zona WIB, dinyatakan sebagai instants UTC.
 * Midnight WIB = 17:00 UTC hari sebelumnya, dipakai sebagai batas "hari ini"
 * saat membandingkan timestamp transaksi.
 */
export function anchorHariIniWib(now: Date = new Date()): Date {
  return new Date(todayWib(now).getTime() - 7 * 60 * 60 * 1000);
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function labelTanggal(tanggal: string): string {
  const [, bulan, hari] = tanggal.split("-");
  return `${hari} ${BULAN[Number(bulan) - 1]}`;
}

export async function getDashboard(actor: SessionUser, now: Date = new Date()): Promise<DashboardData> {
  const today = todayWib(now);
  const awalHariIni = anchorHariIniWib(now);
  const kemarin = new Date(today.getTime() - DAY);

  // Pergerakan stok 30 hari terakhir, dihitung dari transaksi yang sudah disetujui.
  // Klien memotong 7 atau 30 hari terakhir sesuai filter rentang grafik.
  const HARI_GRAFIK = 30;
  const mulai = new Date(today.getTime() - (HARI_GRAFIK - 1) * DAY);
  const movements = await db.transaction.findMany({
    where: { status: "APPROVED", decidedAt: { gte: mulai } },
    select: {
      type: true,
      decidedAt: true,
      items: { select: { quantity: true, direction: true, productId: true } },
    },
  });

  const hari = new Map<string, { masuk: number; keluar: number }>();
  for (let index = 0; index < HARI_GRAFIK; index += 1) {
    hari.set(tanggalWib(new Date(mulai.getTime() + index * DAY)), { masuk: 0, keluar: 0 });
  }

  /** Net perubahan stok hari ini per produk; dipakai membandingkan stok kemarin. */
  const mutasiHariIni = new Map<string, number>();
  for (const movement of movements) {
    const waktu = movement.decidedAt ?? null;
    if (!waktu) continue;
    const key = tanggalWib(waktu);
    const target = hari.get(key);
    if (target) {
      for (const item of movement.items) {
        const jumlah = item.quantity.toNumber();
        if (movement.type === "IN" || movement.type === "OPENING") target.masuk += jumlah;
        else if (movement.type === "OUT") target.keluar += jumlah;
        else if (item.direction === "DECREASE") target.keluar += jumlah;
      }
    }

    if (waktu < awalHariIni) continue;
    for (const item of movement.items) {
      const jumlah = item.quantity.toNumber();
      const arah =
        movement.type === "OUT" || (movement.type === "ADJUSTMENT" && item.direction === "DECREASE") ? -1 : 1;
      mutasiHariIni.set(item.productId, (mutasiHariIni.get(item.productId) ?? 0) + arah * jumlah);
    }
  }

  const pergerakan = [...hari.entries()].map(([date, nilai]) => ({
    date: labelTanggal(date),
    masuk: nilai.masuk,
    keluar: nilai.keluar,
  }));

  const products = await db.product.findMany({
    where: { isArchived: false },
    select: {
      id: true,
      sku: true,
      name: true,
      minStock: true,
      expiryWarningDays: true,
      unit: { select: { name: true } },
      batches: {
        select: {
          id: true,
          batchCode: true,
          expiryDate: true,
          quantity: true,
          reservedQuantity: true,
        },
      },
    },
  });

  const stokMenipis: StokMenipisItem[] = [];
  const hampirKedaluwarsa: HampirKedaluwarsaItem[] = [];
  let aman = 0;
  let menipis = 0;
  let kritis = 0;
  let stokMenipisKemarin = 0;
  let hampirKedaluwarsaKemarin = 0;

  for (const product of products) {
    let tersedia = 0;
    for (const batch of product.batches) {
      tersedia += batch.quantity.toNumber() - batch.reservedQuantity.toNumber();
    }
    const minimum = product.minStock.toNumber();

    // Stok kemarin = stok sekarang dikurangi mutasi yang disetujui hari ini.
    // shortcut: batch yang diubah di luar transaksi dan perubahan reservedQuantity
    // tidak tercermin, jadi angka kemarin hanya estimasi.
    const tersediaKemarin = tersedia - (mutasiHariIni.get(product.id) ?? 0);
    if (tersediaKemarin <= minimum) stokMenipisKemarin += 1;

    if (tersedia <= 0) {
      kritis += 1;
      stokMenipis.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        availableStock: tersedia,
        minStock: minimum,
        unit: product.unit.name,
        level: "KRITIS",
      });
    } else if (tersedia <= minimum) {
      menipis += 1;
      stokMenipis.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        availableStock: tersedia,
        minStock: minimum,
        unit: product.unit.name,
        level: "MENIPIS",
      });
    } else {
      aman += 1;
    }

    for (const batch of product.batches) {
      if (!batch.expiryDate) continue;
      const daysLeft = Math.round((batch.expiryDate.getTime() - today.getTime()) / DAY);
      const expired = daysLeft < 0;
      if (!expired && daysLeft > product.expiryWarningDays) continue;

      // Jendela peringatan digeser satu hari untuk membandingkan dengan kemarin.
      const daysLeftKemarin = Math.round((batch.expiryDate.getTime() - kemarin.getTime()) / DAY);
      if (daysLeftKemarin <= product.expiryWarningDays) hampirKedaluwarsaKemarin += 1;

      hampirKedaluwarsa.push({
        batchId: batch.id,
        productName: product.name,
        batchCode: batch.batchCode,
        expiryDate: tanggalWib(batch.expiryDate),
        daysLeft,
        quantity: batch.quantity.toNumber() - batch.reservedQuantity.toNumber(),
        unit: product.unit.name,
        expired,
      });
    }
  }

  stokMenipis.sort((a, b) => a.availableStock - b.availableStock);
  hampirKedaluwarsa.sort((a, b) => a.daysLeft - b.daysLeft);

  const pending = await db.transaction.findMany({
    where: {
      status: "PENDING",
      ...(actor.role === "STAFF" ? { createdById: actor.id } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: {
      id: true,
      type: true,
      createdAt: true,
      createdBy: { select: { name: true, role: true } },
      items: {
        select: {
          quantity: true,
          product: { select: { name: true, unit: { select: { name: true } } } },
        },
      },
    },
  });

  const menunggu: PengajuanItem[] = pending.map((transaction) => {
    const totalQuantity = transaction.items.reduce((sum, item) => sum + item.quantity.toNumber(), 0);
    const unit = transaction.items[0]?.product.unit.name ?? "";
    const nama = transaction.items[0]?.product.name ?? "";
    const tambahan = transaction.items.length > 1 ? ` +${transaction.items.length - 1} item` : "";

    return {
      id: transaction.id,
      code: kodeTransaksi(transaction.id),
      type: transaction.type,
      requesterName: transaction.createdBy.name,
      requesterRole: transaction.createdBy.role,
      createdAt: transaction.createdAt.toISOString(),
      itemCount: transaction.items.length,
      totalQuantity,
      summary: `${nama}${tambahan} (${totalQuantity} ${unit})`,
    };
  });

  // Antrean kemarin: sudah dibuat sebelum hari ini dan masih menunggu saat itu
  // (belum diputuskan, atau baru diputuskan hari ini).
  // shortcut: dibatasi 20 baris seperti daftar antrean di atas.
  const pendingKemarin = await db.transaction.findMany({
    where: {
      createdAt: { lt: awalHariIni },
      ...(actor.role === "STAFF" ? { createdById: actor.id } : {}),
      OR: [{ status: "PENDING" }, { decidedAt: { gte: awalHariIni } }],
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { id: true },
  });

  return {
    kpi: {
      stokMenipis: stokMenipis.length,
      hampirKedaluwarsa: hampirKedaluwarsa.length,
      menunggu: menunggu.length,
    },
    deltaKpi: {
      stokMenipis: stokMenipis.length - stokMenipisKemarin,
      hampirKedaluwarsa: hampirKedaluwarsa.length - hampirKedaluwarsaKemarin,
      menunggu: menunggu.length - pendingKemarin.length,
    },
    stokMenipis,
    hampirKedaluwarsa,
    menunggu,
    kesehatan: { total: products.length, aman, menipis, kritis },
    pergerakan,
  };
}
