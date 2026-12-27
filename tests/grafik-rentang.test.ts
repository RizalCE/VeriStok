import { describe, expect, it } from "vitest";
import { hariBulanIniWib, labelTanggalPenuh, potongGrafik } from "@/lib/grafik-rentang";

const data = Array.from({ length: 30 }, (_, index) => ({
  date: `2026-06-${String(index + 1).padStart(2, "0")}`,
  masuk: index,
  keluar: 0,
}));

describe("rentang grafik pergerakan stok", () => {
  it("7 hari mengambil tujuh baris terakhir", () => {
    expect(potongGrafik(data, "7")).toHaveLength(7);
  });

  it("30 hari mengambil seluruh baris", () => {
    expect(potongGrafik(data, "30")).toHaveLength(30);
  });

  it("bulan ini mengikuti jumlah hari yang sudah lewat di bulan berjalan", () => {
    // 24 Juni 2026 10:00 WIB.
    const now = new Date("2026-06-24T03:00:00.000Z");
    expect(hariBulanIniWib(now)).toBe(24);
    expect(potongGrafik(data, "bulan", now)).toHaveLength(24);
  });
});

describe("label tanggal lengkap grafik", () => {
  it("menambahkan nama hari dan tahun pada label ringkas", () => {
    expect(labelTanggalPenuh(["16 Jun"], 2026)).toEqual(["Tue, 16 Jun 2026"]);
  });

  it("menyesuaikan tahun saat melintasi pergantian tahun", () => {
    expect(labelTanggalPenuh(["30 Dec", "31 Dec", "01 Jan"], 2027)).toEqual([
      "Wed, 30 Dec 2026",
      "Thu, 31 Dec 2026",
      "Fri, 01 Jan 2027",
    ]);
  });
});
