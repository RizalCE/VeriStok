/**
 * Seed data dummy gudang: kategori, supplier, barang varied, batch, transaksi, dan audit log.
 *
 * Jalankan: npm run db:seed:dummy
 *
 * PERINGATAN: seed menghapus baris miliknya sendiri (transaksi ber-key "demo-",
 * barang ber-SKU "BRG-", kategori/supplier bernama sama dengan daftar seed yang
 * sudah tidak dipakai) lalu membuat ulang. Data lain dan akun user tidak
 * disentuh.
 *
 * Semua penulisan memakai createMany dengan id buatan sendiri supaya seed hanya
 * butuh sedikit запрос ke database (database dev berada di luar jaringan).
 */
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma } from "./generated/prisma/client";
import { demoEmail } from "./demo";

/* ------------------------------ angka acak ------------------------------ */

/** PRNG deterministik supaya hasil seed selalu sama. */
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const acak = mulberry32(20261224);
const antara = (min: number, max: number) => min + Math.floor(acak() * (max - min + 1));
const pilih = <T,>(daftar: T[]): T => daftar[Math.floor(acak() * daftar.length)];

const HARI = 24 * 60 * 60 * 1000;
const hariIni = new Date();
const hariLalu = (hari: number) => new Date(hariIni.getTime() - hari * HARI);
const tanggal = (offsetHari: number) => new Date(hariIni.getTime() + offsetHari * HARI);

/* -------------------------------- data --------------------------------- */

export const UNITS = [
  { code: "kg", name: "Kilogram", allowDecimal: true },
  { code: "g", name: "Gram", allowDecimal: true },
  { code: "liter", name: "Liter", allowDecimal: true },
  { code: "ml", name: "Mililiter", allowDecimal: true },
  { code: "pcs", name: "Buah", allowDecimal: false },
  { code: "dus", name: "Dus", allowDecimal: false },
  { code: "bungkus", name: "Bungkus", allowDecimal: false },
  { code: "botol", name: "Botol", allowDecimal: false },
  { code: "karung", name: "Karung", allowDecimal: false },
];

type Baris = [nama: string, satuan: string, min: number, harga: number];

/** Kategori beserta umur simpan (hari) dan ambang peringatan kedaluwarsa. */
const KATEGORI: { nama: string; umur: number | null; warn: number; barang: Baris[] }[] = [
  {
    nama: "Sembako",
    umur: 180,
    warn: 60,
    barang: [
      ["Beras Premium 5kg", "karung", 5, 68000],
      ["Beras Medium 10kg", "karung", 4, 125000],
      ["Gula Pasir Kristal 1kg", "bungkus", 20, 16000],
      ["Gula Pasir Premium 2kg", "bungkus", 12, 29000],
      ["Tepung Terigu Segitiga 1kg", "bungkus", 15, 13500],
      ["Tepung Terigu Serbaguna 2kg", "bungkus", 8, 26000],
      ["Mie Instan Goreng", "dus", 10, 115000],
      ["Mie Instan Kuah", "dus", 8, 98000],
      ["Kentang Beku 1kg", "bungkus", 10, 22000],
      ["Bawang Merah 1kg", "kg", 6, 32000],
      ["Bawang Putih 1kg", "kg", 6, 28000],
      ["Cabai Merah 1kg", "kg", 5, 45000],
      ["Cabai Rawit 1kg", "kg", 5, 38000],
      ["Tomat 1kg", "kg", 5, 18000],
      ["Wortel 1kg", "kg", 5, 15000],
      ["Jagung Pipil 1kg", "kg", 8, 24000],
      ["Kacang Merah 1kg", "kg", 5, 27000],
      ["Kacang Hijau 1kg", "kg", 4, 21000],
      ["Kelapa 1pcs", "pcs", 10, 25000],
    ],
  },
  {
    nama: "Minuman & Susu",
    umur: 90,
    warn: 30,
    barang: [
      ["Susu UHT Full Cream 1L", "botol", 24, 18500],
      ["Susu UHT Chocolate 1L", "botol", 18, 18500],
      ["Susu Kental Manis 400g", "pcs", 12, 12000],
      ["Air Mineral 600ml", "dus", 15, 32000],
      ["Air Mineral 1.5L", "botol", 20, 6000],
      ["Teh Kotak Melati 250ml", "dus", 8, 42000],
      ["Kopi Kapal Sachet 25s", "dus", 10, 78000],
      ["Teh Celup Melati 25s", "bungkus", 15, 6500],
      ["Sirup Markisa 630ml", "botol", 6, 28000],
      ["Jus Buah 1L", "botol", 12, 14500],
    ],
  },
  {
    nama: "Bumbu Dapur",
    umur: 365,
    warn: 90,
    barang: [
      ["Kaldu Instan 4x50g", "bungkus", 30, 12500],
      ["Garam Halus 250g", "bungkus", 20, 3500],
      ["Garam Kasar 500g", "bungkus", 10, 6000],
      ["Kecap Manis 520ml", "botol", 18, 21000],
      ["Kecap Asin 520ml", "botol", 10, 16500],
      ["Saus Sambal 340ml", "botol", 12, 14500],
      ["Saus Tiram 250ml", "botol", 8, 19000],
      ["Minyak Goreng 2L", "botol", 15, 38000],
      ["Margarine 250g", "bungkus", 12, 5500],
      ["Biskuit Crackers 300g", "bungkus", 20, 12000],
      ["Cokelat Batang 250g", "bungkus", 15, 27000],
    ],
  },
  {
    nama: "Olahan & Konservasi",
    umur: 540,
    warn: 120,
    barang: [
      ["Sardine Konservas 425g", "pcs", 24, 18500],
      ["Tongteng Kental 400g", "pcs", 18, 14000],
      ["Kaleng Tuna 185g", "pcs", 20, 16000],
      ["Sambal Botol 340g", "pcs", 15, 12500],
      ["Selai Cokelat 350g", "bungkus", 10, 26000],
      ["Marmalade Jeruk 340g", "bungkus", 8, 24000],
      ["Susu Kental Manis Murni 400g", "bungkus", 10, 31000],
    ],
  },
  {
    nama: "Snack & Roti",
    umur: 90,
    warn: 30,
    barang: [
      ["Roti Tawar 10s", "bungkus", 10, 18500],
      ["Roti Isi Cokelat 6s", "bungkus", 8, 16000],
      ["Biskuit Kelapa 300g", "bungkus", 12, 11000],
      ["Wafer Cokelat 300g", "bungkus", 10, 12500],
      ["Keripik Kentang 68g", "bungkus", 15, 9500],
      ["Keripik Jagung 68g", "bungkus", 12, 9800],
      ["Krim Crackers 300g", "bungkus", 10, 13500],
      ["Bola Snack Udang 60g", "bungkus", 8, 12000],
    ],
  },
  {
    nama: "Produk Beku",
    umur: 120,
    warn: 45,
    barang: [
      ["Frozen Chicken Nugget 1kg", "bungkus", 8, 52000],
      ["Frozen Fish 500g", "bungkus", 6, 38000],
      ["Es Krim Vanila 1L", "bungkus", 10, 46000],
      ["Frozen Sayur Campur 1kg", "bungkus", 8, 28000],
      ["Wortel Beku 500g", "bungkus", 6, 15000],
    ],
  },
  {
    nama: "Kebersihan",
    umur: 720,
    warn: 180,
    barang: [
      ["Sabun Cair Piring 450ml", "botol", 12, 14500],
      ["Detergen Cair 1L", "botol", 15, 22000],
      ["Pewangi Pakaian 800ml", "botol", 10, 19500],
      ["Pembersih Lantai 1L", "botol", 12, 17000],
      ["Spons Cuci Piring", "pcs", 20, 3500],
      ["Sapu Kayu", "pcs", 8, 18500],
      ["Lap Serbaguna", "pcs", 15, 6500],
      ["Kantong Sampah 30L", "pcs", 10, 12000],
      ["Penghapus Piring", "pcs", 12, 5500],
      ["Sabun Cuci Piring 250g", "bungkus", 15, 4800],
    ],
  },
  {
    nama: "Perawatan Diri",
    umur: 730,
    warn: 180,
    barang: [
      ["Pasta Gigi 190g", "bungkus", 15, 16500],
      ["Sabun Mandi Cair 450ml", "botol", 12, 17500],
      ["Shampoo 250ml", "botol", 10, 21000],
      ["Sikat Gigi", "pcs", 20, 12500],
      ["Tisu Wajah 50s", "bungkus", 12, 13500],
      ["Pewangi Kamar 250ml", "pcs", 10, 28000],
      ["Kapas Cotton 100s", "bungkus", 8, 14500],
      ["Cukur Razor 5s", "pcs", 12, 19000],
      ["Bedak Wajah 40g", "pcs", 10, 22000],
      ["Lipstik 3.5g", "pcs", 8, 24500],
    ],
  },
  {
    nama: "Alat Dapur",
    umur: null,
    warn: 0,
    barang: [
      ["Wajan Anti Lengket 26cm", "pcs", 3, 145000],
      ["Panci 24cm", "pcs", 3, 89000],
      ["Kompor Gas 1 Burner", "pcs", 2, 175000],
      ["Pisau Dapur Stainless", "pcs", 4, 65000],
      ["Talenan Kayu", "pcs", 4, 55000],
      ["Mangkuk Keramik", "pcs", 8, 28000],
      ["Sendok Kayu", "pcs", 10, 12000],
      ["Botol Minum 600ml", "pcs", 20, 8500],
      ["Termos 1L", "pcs", 6, 72000],
      ["Timbangan Dapur 5kg", "pcs", 3, 135000],
    ],
  },
];

const SUPPLIER: [nama: string, kontak: string][] = [
  ["PT Sumber Pangan", "0812 3456 7890"],
  ["CV Tani Makmur", "0813 2211 4455"],
  ["PT Susu Sejahtera", "0812 7788 9900"],
  ["Grosir Bumbu Nusantara", "0857 3344 5566"],
  ["Distributor Bersih Higienis", "0815 9090 1212"],
  ["CV Sumber Fresh", "0812 5050 7070"],
  ["PT Logistik Nusantara", "0821 4321 8765"],
  ["Toko Grosir Dapur", "0813 6543 2100"],
];

/**
 * Kondisi stok khusus per indeks barang (urutan data di atas):
 * - TANPA_BATCH: barang tanpa batch -> stok kosong (KRITIS)
 * - MENIPIS: stok di bawah minimum
 * - SEGERA_KEDALUWARSA: batch kedaluwarsa < 30 hari
 * - SUDAH_KEDALUWARSA: batch lewat tanggal kedaluwarsa
 * - DIARSIPKAN: barang diarsipkan
 */
const TANPA_BATCH = new Set([12, 33, 52, 66, 84]);
const MENIPIS = new Set([3, 14, 25, 36, 47, 70]);
const SEGERA_KEDALUWARSA = new Set([7, 26, 44, 63]);
const SUDAH_KEDALUWARSA = new Set([17, 38, 58, 71]);
const DIARSIPKAN = new Set([55, 76]);

/* --------------------------------- main --------------------------------- */

type BatchDb = { id: string; batchCode: string; expiryDate: Date | null; quantity: number };
type BarangDb = {
  id: string;
  sku: string;
  name: string;
  min: number;
  harga: number;
  batch: BatchDb[];
};

type ItemAntrean = {
  barang: BarangDb;
  jumlah: number;
  arah: "INCREASE" | "DECREASE";
  alasan?: string | null;
  batchId?: string | null;
  batchCode?: string | null;
  expiryDate?: Date | null;
};

type TransaksiDb = {
  id: string;
  type: "IN" | "OUT" | "ADJUSTMENT" | "OPENING";
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  supplierId: string | null;
  createdById: string;
  approvedById: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  kunci: string;
  item: ItemAntrean[];
};

/** Isi satuan dasar (kg, pcs, dus, ...). Dipanggil sekali sebelum data demo. */
export async function seedUnits(db: Pick<PrismaClient, "unit">) {
  for (const unit of UNITS) {
    await db.unit.upsert({
      where: { code: unit.code },
      update: { name: unit.name, allowDecimal: unit.allowDecimal },
      create: unit,
    });
  }
}

/** Klien yang dipakai pembersihan: bisa PrismaClient atau klien transaksi. */
type DbPembersih = Pick<
  PrismaClient,
  "product" | "stockBatch" | "transactionItem" | "transaction" | "auditLog"
>;

/**
 * Hapus barang ber-SKU `prefixSku` beserta batch-nya dan transaksi yang
 * menyentuhnya.
 *
 * Transaksi yang dihapus bukan hanya yang ber-key "demo-": transaksi yang
 * dibuat lewat aplikasi memakai idempotency key acak, dan itemnya masih
 * menunjuk barang seed. Tanpa dihapus, barang seed tidak bisa dihapus karena
 * foreign key.
 */
export async function hapusBarangSeed(db: DbPembersih, prefixSku: string) {
  const barangSeed = await db.product.findMany({
    where: { sku: { startsWith: prefixSku } },
    select: { id: true },
  });
  const barangSeedIds = barangSeed.map((row) => row.id);
  if (barangSeedIds.length === 0) return;

  const batchSeed = await db.stockBatch.findMany({
    where: { productId: { in: barangSeedIds } },
    select: { id: true },
  });
  const batchSeedIds = batchSeed.map((row) => row.id);

  const itemSeed = await db.transactionItem.findMany({
    where: {
      OR: [
        { productId: { in: barangSeedIds } },
        ...(batchSeedIds.length > 0 ? [{ batchId: { in: batchSeedIds } }] : []),
      ],
    },
    select: { transactionId: true },
  });
  const transaksiTersentuh = [...new Set(itemSeed.map((row) => row.transactionId))];

  if (transaksiTersentuh.length > 0) {
    await db.transactionItem.deleteMany({ where: { transactionId: { in: transaksiTersentuh } } });
    await db.transaction.deleteMany({ where: { id: { in: transaksiTersentuh } } });
    await db.auditLog.deleteMany({ where: { entity: "transaction", entityId: { in: transaksiTersentuh } } });
  }

  await db.auditLog.deleteMany({ where: { entity: "product", entityId: { in: barangSeedIds } } });
  await db.stockBatch.deleteMany({ where: { productId: { in: barangSeedIds } } });
  await db.product.deleteMany({ where: { id: { in: barangSeedIds } } });
}

/**
 * Bersihkan baris milik seed: transaksi ber-key "demo-", barang ber-SKU
 * `prefixSku`, dan kategori/supplier bernama sama dengan daftar seed yang
 * sudah tidak dipakai. User tidak disentuh.
 */
export async function bersihkanDataSeed(db: PrismaClient, prefixSku = "BRG-") {
  // Semua penghapusan dalam satu transaksi: kalau salah satu langkah gagal,
  // database tidak tertinggal dalam keadaan setengah jadi.
  await db.$transaction(async (tx) => {
    const transaksiSeed = await tx.transaction.findMany({
      where: { idempotencyKey: { startsWith: "demo-" } },
      select: { id: true },
    });
    const transaksiSeedIds = transaksiSeed.map((row) => row.id);
    if (transaksiSeedIds.length > 0) {
      await tx.transactionItem.deleteMany({ where: { transactionId: { in: transaksiSeedIds } } });
      await tx.transaction.deleteMany({ where: { id: { in: transaksiSeedIds } } });
      await tx.auditLog.deleteMany({ where: { entity: "transaction", entityId: { in: transaksiSeedIds } } });
    }

    await hapusBarangSeed(tx, prefixSku);

    const namaKategoriSeed = KATEGORI.map((kategori) => kategori.nama);
    const kategoriSeed = await tx.category.findMany({
      where: { name: { in: namaKategoriSeed } },
      select: { id: true },
    });
    const kategoriSeedIds = kategoriSeed.map((row) => row.id);
    if (kategoriSeedIds.length > 0) {
      await tx.auditLog.deleteMany({ where: { entity: "category", entityId: { in: kategoriSeedIds } } });
      // Kategori yang masih dipakai barang lain tetap dibiarkan.
      await tx.category.deleteMany({ where: { id: { in: kategoriSeedIds }, products: { none: {} } } });
    }

    const namaSupplierSeed = SUPPLIER.map(([nama]) => nama);
    const supplierSeed = await tx.supplier.findMany({
      where: { name: { in: namaSupplierSeed } },
      select: { id: true },
    });
    const supplierSeedIds = supplierSeed.map((row) => row.id);
    if (supplierSeedIds.length > 0) {
      await tx.auditLog.deleteMany({ where: { entity: "supplier", entityId: { in: supplierSeedIds } } });
      // Supplier yang masih dipakai transaksi lain tetap dibiarkan.
      await tx.supplier.deleteMany({ where: { id: { in: supplierSeedIds }, transactions: { none: {} } } });
    }
  });
}

export async function seedDemoData(db: PrismaClient) {
  const owner = await db.user.findUnique({ where: { email: demoEmail("OWNER") } });
  const admin = await db.user.findUnique({ where: { email: demoEmail("ADMIN") } });
  const staff = await db.user.findUnique({ where: { email: demoEmail("STAFF") } });
  if (!owner || !admin || !staff) {
    throw new Error(
      `User ${demoEmail("OWNER")}, ${demoEmail("ADMIN")}, dan ${demoEmail("STAFF")} wajib ada. Jalankan npm run db:seed lebih dulu.`,
    );
  }

  await bersihkanDataSeed(db);

  const unitByCode = new Map((await db.unit.findMany()).map((unit) => [unit.code, unit]));

  /* ------------------------------ kategori ------------------------------ */

  const kategoriRows = KATEGORI.map((kategori) => ({ id: randomUUID(), name: kategori.nama }));
  await db.category.createMany({ data: kategoriRows });

  /* ------------------------------ supplier ------------------------------ */

  const supplierRows = SUPPLIER.map(([name, contact]) => ({ id: randomUUID(), name, contact }));
  await db.supplier.createMany({ data: supplierRows });

  /* -------------------------- barang dan batch -------------------------- */

  const productRows: {
    id: string;
    sku: string;
    name: string;
    categoryId: string;
    unitId: string;
    minStock: number;
    expiryWarningDays: number;
    isArchived: boolean;
  }[] = [];
  const batchRows: {
    id: string;
    productId: string;
    batchCode: string;
    expiryDate: Date | null;
    quantity: string;
  }[] = [];
  const barangDb: BarangDb[] = [];

  let nomorSku = 0;
  for (let k = 0; k < KATEGORI.length; k += 1) {
    const kategori = KATEGORI[k];

    for (const [nama, kodeSatuan, min, harga] of kategori.barang) {
      const unit = unitByCode.get(kodeSatuan);
      if (!unit) throw new Error(`Satuan ${kodeSatuan} belum di-seed.`);

      const indeks = nomorSku;
      nomorSku += 1;
      const sku = `BRG-${String(nomorSku).padStart(3, "0")}`;
      const produkId = randomUUID();

      productRows.push({
        id: produkId,
        sku,
        name: nama,
        categoryId: kategoriRows[k].id,
        unitId: unit.id,
        minStock: min,
        expiryWarningDays: kategori.warn,
        isArchived: DIARSIPKAN.has(indeks),
      });

      const batchList: BatchDb[] = [];
      const jumlahBatch =
        DIARSIPKAN.has(indeks) || TANPA_BATCH.has(indeks)
          ? 0
          : MENIPIS.has(indeks)
            ? 1
            : antara(1, 3);
      const totalTarget = Math.max(1, Math.round(min * (1.8 + acak() * 2.2)));

      for (let t = 0; t < jumlahBatch; t += 1) {
        const prefiks = `${pilih(["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M"])}${pilih([
          "N",
          "R",
          "S",
          "T",
          "W",
          "X",
          "Y",
          "Z",
        ])}${pilih(["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M"])}`;
        const kodeBatch = `${prefiks}-${String(hariIni.getFullYear()).slice(2)}${String(hariIni.getMonth() + 1).padStart(2, "0")}${
          t > 0 ? String.fromCharCode(65 + t) : ""
        }`;

        let expiryDate: Date | null = null;
        if (kategori.umur !== null) {
          if (SUDAH_KEDALUWARSA.has(indeks)) expiryDate = hariLalu(antara(3, 20));
          else if (SEGERA_KEDALUWARSA.has(indeks)) expiryDate = tanggal(antara(3, 25));
          else expiryDate = tanggal(Math.round(kategori.umur * (0.75 + acak() * 0.5)));
        }

        let jumlah = Math.max(1, Math.round(totalTarget / jumlahBatch));
        if (MENIPIS.has(indeks)) jumlah = Math.max(1, min - antara(1, Math.max(1, min - 1)));
        if (unit.allowDecimal && acak() > 0.6) jumlah += 0.5;

        const batchId = randomUUID();
        batchRows.push({
          id: batchId,
          productId: produkId,
          batchCode: kodeBatch,
          expiryDate,
          quantity: jumlah.toString(),
        });
        batchList.push({ id: batchId, batchCode: kodeBatch, expiryDate, quantity: jumlah });
      }

      barangDb.push({ id: produkId, sku, name: nama, min, harga, batch: batchList });
    }
  }

  await db.product.createMany({ data: productRows });

  // Batch demo konflik stok: stok fisik 8, pengajuan keluar 12 (lolos approve).
  const barangStokKurang = barangDb.find((barang) => barang.name === "Susu UHT Full Cream 1L");
  if (!barangStokKurang || barangStokKurang.batch.length === 0) {
    throw new Error("Barang Susu UHT Full Cream 1L tidak punya batch untuk simulasi konflik stok.");
  }
  barangStokKurang.batch[0].quantity = 8;
  const barisBatchStokKurang = batchRows.find((row) => row.id === barangStokKurang.batch[0].id);
  if (barisBatchStokKurang) barisBatchStokKurang.quantity = "8";

  await db.stockBatch.createMany({ data: batchRows });

  /* ----------------------------- transaksi ----------------------------- */

  const transaksiRows: {
    id: string;
    type: "IN" | "OUT" | "ADJUSTMENT" | "OPENING";
    status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
    supplierId: string | null;
    createdById: string;
    approvedById: string | null;
    rejectionReason: string | null;
    cancelReason: string | null;
    idempotencyKey: string;
    requestHash: string;
    createdAt: Date;
    decidedAt: Date | null;
  }[] = [];
  const itemRows: {
    id: string;
    transactionId: string;
    productId: string;
    batchId: string | null;
    batchCode: string;
    expiryDate: Date | null;
    quantity: string;
    direction: "INCREASE" | "DECREASE";
    purchasePrice: string | null;
    reason: string | null;
  }[] = [];

  const tambahTransaksi = (
    transaksi: Omit<TransaksiDb, "id"> & { id?: string },
  ): string => {
    const id = transaksi.id ?? randomUUID();
    transaksiRows.push({
      id,
      type: transaksi.type,
      status: transaksi.status,
      supplierId: transaksi.supplierId,
      createdById: transaksi.createdById,
      approvedById: transaksi.approvedById,
      rejectionReason: transaksi.rejectionReason,
      cancelReason: transaksi.cancelReason,
      idempotencyKey: `demo-${transaksi.kunci}`,
      requestHash: `demo-${transaksi.kunci}`,
      createdAt: transaksi.createdAt,
      decidedAt: transaksi.decidedAt,
    });

    for (const item of transaksi.item) {
      itemRows.push({
        id: randomUUID(),
        transactionId: id,
        productId: item.barang.id,
        batchId: item.batchId ?? null,
        batchCode: item.batchCode ?? item.barang.batch[0]?.batchCode ?? `DEMO-${item.barang.sku}`,
        expiryDate: item.expiryDate ?? item.barang.batch[0]?.expiryDate ?? null,
        quantity: item.jumlah.toString(),
        direction: item.arah,
        purchasePrice: item.arah === "INCREASE" ? item.barang.harga.toString() : null,
        reason: item.alasan ?? null,
      });
    }
    return id;
  };

  // Riwayat 30 hari terakhir supaya grafik dashboard terisi.
  const denganBatch = barangDb.filter((barang) => barang.batch.length > 0);
  let urut = 0;
  for (let hari = 29; hari >= 0; hari -= 1) {
    for (let t = 0; t < antara(2, 4); t += 1) {
      urut += 1;
      const dibuat = new Date(hariLalu(hari).getTime() + antara(7, 17) * 60 * 60 * 1000);
      const barang = pilih(denganBatch);
      const pengaju = pilih([staff, staff, admin]);
      const jumlah = Math.max(1, Math.round(barang.min * (0.4 + acak())));
      const diputuskan = new Date(dibuat.getTime() + antara(3, 40) * 60 * 1000);

      if (urut % 2 === 0) {
        tambahTransaksi({
          type: "IN",
          status: "APPROVED",
          supplierId: pilih(supplierRows).id,
          createdById: pengaju.id,
          approvedById: pilih([owner, admin]).id,
          rejectionReason: null,
          cancelReason: null,
          createdAt: dibuat,
          decidedAt: diputuskan,
          kunci: `in-${urut}`,
          item: [{ barang, jumlah, arah: "INCREASE" }],
        });
      } else {
        const batch = pilih(barang.batch);
        tambahTransaksi({
          type: "OUT",
          status: "APPROVED",
          supplierId: null,
          createdById: pengaju.id,
          approvedById: pilih([owner, admin]).id,
          rejectionReason: null,
          cancelReason: null,
          createdAt: dibuat,
          decidedAt: diputuskan,
          kunci: `out-${urut}`,
          item: [
            {
              barang,
              jumlah,
              arah: "DECREASE",
              alasan: pilih(["TO_STORE", "TO_STORE", "DAMAGED"]),
              batchId: batch.id,
              batchCode: batch.batchCode,
              expiryDate: batch.expiryDate,
            },
          ],
        });
      }
    }
  }

  /* --------------------- antrean menunggu persetujuan ------------------ */

  /** Batch dengan stok terbesar, supaya pengajuan normal tidak konflik. */
  const batchTerbesar = (barang: BarangDb): BatchDb | undefined =>
    barang.batch.length === 0
      ? undefined
      : barang.batch.reduce((terbesar, batch) => (batch.quantity > terbesar.quantity ? batch : terbesar));

  const batchStokKurang = barangStokKurang.batch[0];

  const barangKedaluwarsa = barangDb.find((barang) => barang.name === "Kacang Hijau 1kg");
  if (!barangKedaluwarsa || barangKedaluwarsa.batch.length === 0) {
    throw new Error("Barang Kacang Hijau 1kg tidak punya batch untuk simulasi batch kedaluwarsa.");
  }
  const batchKedaluwarsa = barangKedaluwarsa.batch[0];

  const barangTanpaBatch = barangDb.find((barang) => barang.name === "Cabai Rawit 1kg");
  if (!barangTanpaBatch) {
    throw new Error("Barang Cabai Rawit 1kg tidak ditemukan untuk simulasi batch hilang.");
  }

  /** Pengajuan keluar normal: pakai batch terbesar dan jumlah di bawah stok. */
  const pengajuanKeluar = (
    barang: BarangDb,
    jumlahDiminta: number,
    alasan: string | null,
  ): ItemAntrean => {
    const batch = batchTerbesar(barang);
    return {
      barang,
      jumlah: Math.min(jumlahDiminta, batch ? batch.quantity : jumlahDiminta),
      arah: "DECREASE",
      alasan,
      batchId: batch?.id ?? null,
      batchCode: batch?.batchCode ?? null,
      expiryDate: batch?.expiryDate ?? null,
    };
  };

  const antrean: {
    type: "IN" | "OUT" | "ADJUSTMENT";
    pembuat: typeof staff;
    supplierId: string | null;
    alasan: string | null;
    dibuat: Date;
    item: ItemAntrean[];
  }[] = [
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 30 * 60 * 60 * 1000),
      item: [pengajuanKeluar(barangDb[3], 4, "TO_STORE"), pengajuanKeluar(barangDb[9], 6, "TO_STORE")],
    },
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "DAMAGED",
      dibuat: new Date(hariIni.getTime() - 3 * 24 * 60 * 60 * 1000),
      item: [pengajuanKeluar(barangDb[24], 3, "DAMAGED")],
    },
    {
      type: "IN",
      pembuat: staff,
      supplierId: supplierRows[1].id,
      alasan: null,
      dibuat: new Date(hariIni.getTime() - 2 * 60 * 60 * 1000),
      item: [
        { barang: barangDb[30], jumlah: 24, arah: "INCREASE" },
        { barang: barangDb[31], jumlah: 18, arah: "INCREASE" },
      ],
    },
    {
      type: "ADJUSTMENT",
      pembuat: admin,
      supplierId: null,
      alasan: "Karung sobek saat pemindahan rak",
      dibuat: new Date(hariIni.getTime() - 5 * 60 * 60 * 1000),
      item: [pengajuanKeluar(barangDb[2], 2, null)],
    },
    {
      type: "OUT",
      pembuat: admin,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 8 * 60 * 60 * 1000),
      item: [pengajuanKeluar(barangDb[15], 5, "TO_STORE")],
    },
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 20 * 60 * 60 * 1000),
      item: [pengajuanKeluar(barangDb[20], 2, "TO_STORE")],
    },
    // Konflik: batch kedaluwarsa dipakai untuk barang keluar.
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 11 * 60 * 60 * 1000),
      item: [
        {
          barang: barangKedaluwarsa,
          jumlah: Math.min(4, batchKedaluwarsa.quantity),
          arah: "DECREASE",
          alasan: "TO_STORE",
          batchId: batchKedaluwarsa.id,
          batchCode: batchKedaluwarsa.batchCode,
          expiryDate: batchKedaluwarsa.expiryDate,
        },
      ],
    },
    // Konflik: stok batch tidak cukup.
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 5 * 60 * 60 * 1000),
      item: [
        {
          barang: barangStokKurang,
          jumlah: 12,
          arah: "DECREASE",
          alasan: "TO_STORE",
          batchId: batchStokKurang.id,
          batchCode: batchStokKurang.batchCode,
          expiryDate: batchStokKurang.expiryDate,
        },
      ],
    },
    // Konflik: batch tidak ditemukan.
    {
      type: "OUT",
      pembuat: staff,
      supplierId: null,
      alasan: "TO_STORE",
      dibuat: new Date(hariIni.getTime() - 90 * 60 * 60 * 1000),
      item: [
        {
          barang: barangTanpaBatch,
          jumlah: 3,
          arah: "DECREASE",
          alasan: "TO_STORE",
          batchId: null,
          batchCode: `DEMO-${barangTanpaBatch.sku}`,
          expiryDate: null,
        },
      ],
    },
  ];

  for (let a = 0; a < antrean.length; a += 1) {
    const pengajuan = antrean[a];
    tambahTransaksi({
      type: pengajuan.type,
      status: "PENDING",
      supplierId: pengajuan.supplierId,
      createdById: pengajuan.pembuat.id,
      approvedById: null,
      rejectionReason: null,
      cancelReason: null,
      createdAt: pengajuan.dibuat,
      decidedAt: null,
      kunci: `pending-${a}`,
      item: pengajuan.item,
    });
  }

  // Pengajuan ditolak dan dibatalkan.
  tambahTransaksi({
    type: "OUT",
    status: "REJECTED",
    supplierId: null,
    createdById: staff.id,
    approvedById: admin.id,
    rejectionReason: "Stok tidak cukup untuk pesanan toko.",
    cancelReason: null,
    createdAt: hariLalu(4),
    decidedAt: hariLalu(3),
    kunci: "tolak-1",
    item: [pengajuanKeluar(barangDb[7], 5, "TO_STORE")],
  });
  tambahTransaksi({
    type: "IN",
    status: "REJECTED",
    supplierId: supplierRows[2].id,
    createdById: admin.id,
    approvedById: owner.id,
    rejectionReason: "Dokumen purchase order belum lengkap.",
    cancelReason: null,
    createdAt: hariLalu(9),
    decidedAt: hariLalu(8),
    kunci: "tolak-2",
    item: [{ barang: barangDb[40], jumlah: 10, arah: "INCREASE" }],
  });
  tambahTransaksi({
    type: "OUT",
    status: "CANCELLED",
    supplierId: null,
    createdById: staff.id,
    approvedById: null,
    rejectionReason: null,
    cancelReason: "Toko membatalkan pesanan.",
    createdAt: hariLalu(6),
    decidedAt: hariLalu(5),
    kunci: "batal-1",
    item: [pengajuanKeluar(barangDb[45], 3, "TO_STORE")],
  });

  await db.transaction.createMany({ data: transaksiRows });
  await db.transactionItem.createMany({ data: itemRows });

  /* ----------------------------- audit log ----------------------------- */

  const auditRows: {
    userId: string;
    action: string;
    entity: string;
    entityId: string;
    after: object;
  }[] = [];

  for (const transaksi of transaksiRows) {
    auditRows.push({
      userId: transaksi.createdById,
      action: "transaction.create",
      entity: "transaction",
      entityId: transaksi.id,
      after: { type: transaksi.type, status: transaksi.status },
    });
    if (transaksi.status === "APPROVED") {
      auditRows.push({
        userId: transaksi.approvedById ?? transaksi.createdById,
        action: "transaction.approve",
        entity: "transaction",
        entityId: transaksi.id,
        after: { status: transaksi.status },
      });
    } else if (transaksi.status === "REJECTED") {
      auditRows.push({
        userId: transaksi.approvedById ?? transaksi.createdById,
        action: "transaction.reject",
        entity: "transaction",
        entityId: transaksi.id,
        after: { status: transaksi.status },
      });
    } else if (transaksi.status === "CANCELLED") {
      auditRows.push({
        userId: transaksi.createdById,
        action: "transaction.cancel",
        entity: "transaction",
        entityId: transaksi.id,
        after: { status: transaksi.status },
      });
    }
  }
  for (const kategori of kategoriRows) {
    auditRows.push({
      userId: owner.id,
      action: "category.create",
      entity: "category",
      entityId: kategori.id,
      after: { name: kategori.name },
    });
  }
  for (const supplier of supplierRows) {
    auditRows.push({
      userId: owner.id,
      action: "supplier.create",
      entity: "supplier",
      entityId: supplier.id,
      after: { name: supplier.name },
    });
  }
  for (const barang of barangDb) {
    auditRows.push({
      userId: admin.id,
      action: "product.create",
      entity: "product",
      entityId: barang.id,
      after: { sku: barang.sku, name: barang.name, minStock: barang.min },
    });
  }

  await db.auditLog.createMany({
    data: auditRows.map((row) => ({
      userId: row.userId,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      before: Prisma.DbNull,
      after: row.after,
    })),
  });

  console.log("Seed data dummy selesai:");
  console.log(`- ${kategoriRows.length} kategori, ${supplierRows.length} supplier`);
  console.log(`- ${productRows.length} barang, ${batchRows.length} batch`);
  console.log(`- ${transaksiRows.length} transaksi (${antrean.length} menunggu keputusan)`);
  console.log(`- ${auditRows.length} audit log`);
}
