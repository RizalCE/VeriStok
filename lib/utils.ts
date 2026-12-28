import { createCn } from "cn/config";

/**
 * Skala huruf kustom proyek (lihat token `--text-*` di app/globals.css).
 *
 * Tanpa daftar ini, `cn` menganggap `text-headline-md` dan `text-on-surface`
 * sebagai dua kelas warna yang sama, lalu membuang salah satunya. Akibatnya
 * judul, tombol, dan badge kehilangan ukuran hurufnya dan tampil seperti teks biasa.
 */
const UKURAN_HURUF = [
  "display-lg",
  "headline-lg",
  "headline-md",
  "title-md",
  "body-md",
  "body-sm",
  "label-lg",
  "label-md",
  "label-sm",
  "mono-display",
  "mono-md",
  "mono-sm",
];

export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: UKURAN_HURUF }],
    },
  },
});
