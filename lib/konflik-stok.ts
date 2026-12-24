/**
 * Perhitungan konflik stok untuk antrean persetujuan (PRD bagian 5).
 *
 * Aturan persetujuan memvalidasi ulang stok batch: kalau stok batch tidak
 * cukup atau batch sudah kedaluwarsa, hasilnya 409 dan pengajuan tetap
 * PENDING. Modul ini menghitung kondisi itu di sisi klien tanpa mengubah
 * skema database.
 */
import { isExpired } from "@/lib/stock";

export type ItemTransaksi = {
  id: string;
  product: { id: string; sku: string; name: string; unit: { name: string } };
  batchCode: string;
  batch: {
    batchCode: string;
    quantity: number;
    reservedQuantity: number;
    expiryDate: string | null;
  } | null;
  quantity: number;
  direction: string;
  reason: string | null;
};

export type AlasanKonflik = "STOK_KURANG" | "BATCH_HILANG" | "KEDALUWARSA";

export type KonflikItem = {
  itemId: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  /** Stok fisik batch saat ini. */
  tersedia: number;
  /** Berapa unit yang kurang. */
  kurang: number;
  batchCode: string;
  alasan: AlasanKonflik;
};

/** Batch kedaluwarsa hanya boleh dipakai untuk alasan kedaluwarsa atau retur. */
function bolehPakaiBatchKedaluwarsa(reason: string | null): boolean {
  return reason === "EXPIRED" || reason === "RETURN";
}

/**
 * Item-item yang membuat pengajuan tidak bisa disetujui sekarang.
 * Hanya item pengurangan stok (barang keluar dan koreksi kurang) yang bisa konflik.
 */
export function konflikItems(items: ItemTransaksi[], type: string): KonflikItem[] {
  const hasil: KonflikItem[] = [];

  for (const item of items) {
    if (item.direction !== "DECREASE") continue;

    const batch = item.batch;
    const tersedia = batch?.quantity ?? 0;
    const dasar = {
      itemId: item.id,
      productId: item.product.id,
      productName: item.product.name,
      unit: item.product.unit.name,
      quantity: item.quantity,
      tersedia,
      batchCode: batch?.batchCode ?? item.batchCode,
    };

    if (!batch) {
      hasil.push({ ...dasar, kurang: item.quantity, alasan: "BATCH_HILANG" });
      continue;
    }

    if (batch.quantity < item.quantity) {
      hasil.push({ ...dasar, kurang: item.quantity - batch.quantity, alasan: "STOK_KURANG" });
      continue;
    }

    if (
      type === "OUT" &&
      batch.expiryDate &&
      isExpired(new Date(batch.expiryDate)) &&
      !bolehPakaiBatchKedaluwarsa(item.reason)
    ) {
      hasil.push({ ...dasar, kurang: 0, alasan: "KEDALUWARSA" });
    }
  }

  return hasil;
}
