/**
 * Seed data performa: membuat banyak SKU (default 10.000) untuk mengukur
 * kecepatan halaman daftar barang (target PRD: < 2 detik pada 10.000 SKU).
 *
 * Jalankan:
 *   npm run db:seed:perf              # buat 10.000 SKU + ukur query daftar barang
 *   npm run db:seed:perf -- --sku 5000
 *   npm run db:seed:perf -- --bersihkan   # hapus semua SKU performa
 *
 * PERINGATAN: hanya baris ber-SKU "PERF-" yang dibuat dan dihapus, jadi data
 * lain tidak tersentuh. Jalankan --bersihkan setelah pengukuran supaya data
 * demo tetap bersih.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { listProducts } from "@/lib/master";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const db = new PrismaClient({ adapter });

const argumen = process.argv.slice(2);
const jumlahSku = Number(
  argumen.includes("--sku") ? argumen[argumen.indexOf("--sku") + 1] : (process.env.PERF_SKU ?? 10000),
);
const hanyaBersihkan = argumen.includes("--bersihkan");

async function hapusSkuPerforma() {
  const lama = await db.product.findMany({ where: { sku: { startsWith: "PERF-" } }, select: { id: true } });
  const ids = lama.map((baris) => baris.id);
  if (ids.length === 0) return 0;
  await db.stockBatch.deleteMany({ where: { productId: { in: ids } } });
  await db.product.deleteMany({ where: { id: { in: ids } } });
  return ids.length;
}

async function main() {
  const dihapus = await hapusSkuPerforma();
  if (dihapus > 0) console.log(`Menghapus ${dihapus} SKU performa lama.`);

  if (hanyaBersihkan) {
    console.log("Selesai: data performa dibersihkan.");
    return;
  }

  const unit = await db.unit.findFirst();
  if (!unit) throw new Error("Satuan belum ada. Jalankan npm run db:seed lebih dulu.");

  let kategori = await db.category.findFirst({ where: { name: "Performa" } });
  kategori ??= await db.category.create({ data: { id: randomUUID(), name: "Performa" } });

  const mulai = Date.now();
  const ukuranBatch = 1000;
  for (let offset = 0; offset < jumlahSku; offset += ukuranBatch) {
    const banyak = Math.min(ukuranBatch, jumlahSku - offset);
    const produk: {
      id: string;
      sku: string;
      name: string;
      categoryId: string;
      unitId: string;
      minStock: number;
      expiryWarningDays: number;
      isArchived: boolean;
    }[] = [];
    const batch: { id: string; productId: string; batchCode: string; expiryDate: Date | null; quantity: string }[] = [];

    for (let index = 0; index < banyak; index += 1) {
      const nomor = offset + index + 1;
      const id = randomUUID();
      produk.push({
        id,
        sku: `PERF-${String(nomor).padStart(5, "0")}`,
        name: `Barang Performa ${nomor}`,
        categoryId: kategori.id,
        unitId: unit.id,
        minStock: 10,
        expiryWarningDays: 30,
        isArchived: false,
      });
      batch.push({
        id: randomUUID(),
        productId: id,
        batchCode: `PERF-B${nomor}`,
        expiryDate: null,
        quantity: "100",
      });
    }

    await db.product.createMany({ data: produk });
    await db.stockBatch.createMany({ data: batch });
  }

  console.log(`${jumlahSku} SKU performa dibuat dalam ${((Date.now() - mulai) / 1000).toFixed(1)} detik.`);

  const t0 = Date.now();
  const hasil = await listProducts({ page: 1, pageSize: 20 });
  const durasi = Date.now() - t0;
  console.log(
    `listProducts (${hasil.meta.total} barang): ${durasi} ms — target < 2000 ms: ${durasi < 2000 ? "TERPENUHI" : "TIDAK TERCAPAI"}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
