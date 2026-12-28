/**
 * Geometri donat bersegmen (busur rounded dengan celah di antara segmen).
 * Port dari referensi Stitch "Kesehatan Stok — Segmented Rounded Donut".
 */

/** Lebar celah antar segmen, dalam derajat. */
const CELAH = 5;
/** Panjang busur minimum, dalam derajat, supaya kategori kecil tetap terlihat. */
const BUSUR_MIN = 4;

export type SegmenDonat = { awal: number; akhir: number };

/**
 * Membagi lingkaran penuh menjadi busur per nilai, dengan celah tetap di
 * antara segmen. Segmen bernilai nol dilewati (tidak digambar).
 */
export function bagiSudut(nilai: number[], celah = CELAH): SegmenDonat[] {
  const total = nilai.reduce((jumlah, v) => jumlah + Math.max(0, v), 0);
  if (total <= 0) return [];

  const aktif = nilai.filter((v) => v > 0);
  const tersedia = 360 - aktif.length * celah;
  const proporsional = aktif.map((v) => (v / total) * tersedia);

  // Segmen sangat kecil diberi panjang minimum; kekurangan diambil dari segmen terbesar.
  const disetim = proporsional.map((s) => (s < BUSUR_MIN ? BUSUR_MIN : s));
  const defisit = disetim.reduce((a, b) => a + b, 0) - tersedia;
  const terbesar = proporsional.indexOf(Math.max(...proporsional));
  if (defisit > 0 && terbesar >= 0) disetim[terbesar] = Math.max(0, disetim[terbesar] - defisit);

  let kursor = 0;
  return disetim.map((panjang) => {
    const awal = kursor + celah / 2;
    const akhir = awal + panjang;
    kursor = akhir + celah / 2;
    return { awal, akhir };
  });
}

function polar(radius: number, derajat: number) {
  const rad = ((derajat - 90) * Math.PI) / 180;
  return { x: 70 + radius * Math.cos(rad), y: 70 + radius * Math.sin(rad) };
}

/**
 * Path SVG untuk satu busur donat dengan kedua ujung membulat.
 * `awal`/`akhir` dalam derajat, 0 di atas dan berputar searah jarum jam.
 */
export function busurSegmen(awal: number, akhir: number, rIn = 41, rOut = 63, cr = 4.5): string {
  const rentang = akhir - awal;
  const radiusSudut = Math.min(cr, (rOut - rIn) * 0.45);
  const sudutLuar = Math.min((radiusSudut / rOut) * (180 / Math.PI), rentang * 0.32);
  const sudutDalam = Math.min((radiusSudut / rIn) * (180 / Math.PI), rentang * 0.32);

  const p1 = polar(rOut - radiusSudut, awal);
  const p2 = polar(rOut, awal);
  const p3 = polar(rOut, awal + sudutLuar);
  const p4 = polar(rOut, akhir - sudutLuar);
  const p5 = polar(rOut, akhir);
  const p6 = polar(rOut - radiusSudut, akhir);
  const p7 = polar(rIn + radiusSudut, akhir);
  const p8 = polar(rIn, akhir);
  const p9 = polar(rIn, akhir - sudutDalam);
  const p10 = polar(rIn, awal + sudutDalam);
  const p11 = polar(rIn, awal);
  const p12 = polar(rIn + radiusSudut, awal);

  const besarLuar = rentang - sudutLuar * 2 > 180 ? 1 : 0;
  const besarDalam = rentang - sudutDalam * 2 > 180 ? 1 : 0;
  const f = (n: number) => n.toFixed(2);

  return [
    `M ${f(p1.x)} ${f(p1.y)}`,
    `Q ${f(p2.x)} ${f(p2.y)} ${f(p3.x)} ${f(p3.y)}`,
    `A ${rOut} ${rOut} 0 ${besarLuar} 1 ${f(p4.x)} ${f(p4.y)}`,
    `Q ${f(p5.x)} ${f(p5.y)} ${f(p6.x)} ${f(p6.y)}`,
    `L ${f(p7.x)} ${f(p7.y)}`,
    `Q ${f(p8.x)} ${f(p8.y)} ${f(p9.x)} ${f(p9.y)}`,
    `A ${rIn} ${rIn} 0 ${besarDalam} 0 ${f(p10.x)} ${f(p10.y)}`,
    `Q ${f(p11.x)} ${f(p11.y)} ${f(p12.x)} ${f(p12.y)}`,
    "Z",
  ].join(" ");
}
