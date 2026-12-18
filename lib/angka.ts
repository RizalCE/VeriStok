/**
 * Parser angka gaya Indonesia untuk input form.
 *
 * Aturan: titik atau koma sebagai pemisah ribuan dihapus kalau polanya
 * `1-3 digit` (tanpa nol di depan) + grup `3 digit` (mis. "58.000" = 58000).
 * Selain itu koma dibaca sebagai desimal (mis. "2,5" = 2.5).
 */

/** Urai teks form menjadi angka, atau null kalau bukan angka yang valid. */
export function parseAngka(nilai: string): number | null {
  const teks = nilai.replace(/\s/g, "").replace(/,/g, ".");
  if (teks === "") return null;

  // Pemisah ribuan hanya kalau kelompok pertama tidak diawali nol,
  // supaya "0.125" tetap dibaca sebagai desimal dan bukan 125.
  const tanpaPemisahRibuan = /^[1-9]\d{0,2}(\.\d{3})+$/.test(teks) ? teks.replace(/\./g, "") : teks;
  const angka = Number(tanpaPemisahRibuan);

  return Number.isFinite(angka) ? angka : null;
}

/** True kalau teks mengandung huruf, misalnya "Rp58.000". */
export function adaHuruf(nilai: string): boolean {
  return /[a-zA-Z]/.test(nilai);
}

/** Tampilkan angka dengan pemisah ribuan Indonesia: 58000 -> "58.000". */
export function formatAngka(nilai: number | null | undefined): string {
  if (nilai === null || nilai === undefined) return "-";
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(nilai);
}
