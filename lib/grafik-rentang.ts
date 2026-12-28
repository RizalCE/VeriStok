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
export function potongGrafik<T extends { date: string }>(
  data: T[],
  rentang: RentangGrafik,
  now: Date = new Date(),
): T[] {
  const jumlah = rentang === "bulan" ? hariBulanIniWib(now) : Number(rentang);
  return data.slice(-jumlah);
}

const BULAN_ID = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const FORMAT_HARI = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

/**
 * Ubah label ringkas server ("16 Jun") menjadi tanggal lengkap ("Tue, 16 Jun 2026").
 *
 * Server mengirim 30 hari terakhir berurutan dan berakhir hari ini, jadi label
 * terakhir pasti tahun berjalan. Label sebelum itu dihitung mundur; bila bulan
 * naik saat berjalan mundur berarti pergantian tahun.
 */
export function labelTanggalPenuh(labels: string[], tahun: number): string[] {
  const hasil = new Array<string>(labels.length);
  let tahunBerjalan = tahun;
  let bulanBerikutnya = -1;

  for (let index = labels.length - 1; index >= 0; index -= 1) {
    const label = labels[index];
    const [hari, namaBulan] = label.split(" ");
    const bulan = BULAN_ID.indexOf(namaBulan ?? "");
    if (bulan < 0) {
      hasil[index] = label;
      continue;
    }
    if (bulanBerikutnya >= 0 && bulan > bulanBerikutnya) tahunBerjalan -= 1;
    bulanBerikutnya = bulan;
    // UTC dipakai agar pergeseran zona waktu tidak menggeser hari.
    const tanggal = new Date(Date.UTC(tahunBerjalan, bulan, Number(hari)));
    const namaHari = FORMAT_HARI.format(tanggal);
    hasil[index] = `${namaHari}, ${label} ${tahunBerjalan}`;
  }

  return hasil;
}
