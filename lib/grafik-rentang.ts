/**
 * Rentang grafik pergerakan stok (desain 02 Dashboard): 7 hari, 30 hari,
 * atau bulan berjalan.
 */
export type RentangGrafik = "7" | "30" | "bulan";

/** Jumlah hari yang sudah lewat di bulan berjalan (WIB). */
export function hariBulanIniWib(now: Date = new Date()): number {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.getUTCDate();
}

/**
 * Potong data pergerakan sesuai rentang terpilih.
 * shortcut: server hanya mengirim 30 hari terakhir, jadi "Bulan Ini" kehilangan
 * 1 hari pertama bulan bila tanggal berjalan adalah tanggal 31.
 */
export function potongGrafik<T extends { date: string }>(data: T[], rentang: RentangGrafik): T[] {
  const jumlah = rentang === "bulan" ? hariBulanIniWib() : Number(rentang);
  return data.slice(-jumlah);
}
