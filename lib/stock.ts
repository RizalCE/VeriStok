/** Utilitas stok yang dipakai bersama oleh master data dan transaksi. */

/** Tanggal hari ini di WIB (Asia/Jakarta) sebagai midnight UTC. */
export function todayWib(): Date {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
}

/** Batch dianggap kedaluwarsa bila tanggal kedaluwarsanya sudah lewat hari ini WIB. */
export function isExpired(expiryDate: Date | null, today: Date = todayWib()): boolean {
  return expiryDate !== null && expiryDate < today;
}
