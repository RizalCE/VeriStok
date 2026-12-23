/** Label jenis transaksi untuk UI (PRD 6.4). */
export const JENIS_TRANSAKSI: Record<string, string> = {
  OPENING: "Stok awal",
  IN: "Barang masuk",
  OUT: "Barang keluar",
  ADJUSTMENT: "Koreksi stok",
};

/** Label alasan barang keluar (PRD bagian 5). */
export const OUT_REASON_LABEL: Record<string, string> = {
  TO_STORE: "Ke toko",
  DAMAGED: "Rusak",
  EXPIRED: "Kedaluwarsa",
  RETURN: "Retur",
};

/** Kode transaksi ringkas untuk ditampilkan di antrean dan daftar. */
export function kodeTransaksi(id: string): string {
  return `TRX-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}
