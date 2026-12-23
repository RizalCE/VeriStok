/** Tanggal panjang bahasa Indonesia dalam zona waktu WIB, mis. "Rabu, 16 Desember 2026". */
export function tanggalIndonesia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(now);
}
