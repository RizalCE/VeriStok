import { describe, expect, it } from "vitest";
import { bagiSudut, busurSegmen } from "@/lib/grafik-donat";

describe("pembagian sudut donat bersegmen", () => {
  it("menyisakan celah 5 derajat di antara setiap segmen", () => {
    const busur = bagiSudut([85, 13, 2]);
    expect(busur).toHaveLength(3);
    // Jarak antar segmen = celah (5 derajat).
    expect(busur[1].awal - busur[0].akhir).toBeCloseTo(5, 6);
    expect(busur[2].awal - busur[1].akhir).toBeCloseTo(5, 6);
    // Celah penutup di awal/akhir lingkaran juga 5 derajat.
    expect(busur[0].awal).toBeCloseTo(2.5, 6);
    expect(360 - busur[2].akhir).toBeCloseTo(2.5, 6);
  });

  it("membagi busur sesuai proporsi nilai data", () => {
    const busur = bagiSudut([80, 20]);
    const panjang = busur.map((s) => s.akhir - s.awal);
    expect(panjang[0] / panjang[1]).toBeCloseTo(4, 6);
  });

  it("melewati segmen bernilai nol dan aman saat total kosong", () => {
    expect(bagiSudut([0, 0, 0])).toEqual([]);
    expect(bagiSudut([10, 0, 0])).toHaveLength(1);
  });

  it("menjaga segmen terkecil tetap terlihat", () => {
    const busur = bagiSudut([1000, 1, 1]);
    const panjang = busur.map((s) => s.akhir - s.awal);
    expect(panjang[1]).toBeGreaterThanOrEqual(4);
    expect(panjang[2]).toBeGreaterThanOrEqual(4);
  });
});

describe("path busur rounded", () => {
  it("menghasilkan path SVG yang valid tanpa NaN", () => {
    const d = busurSegmen(2.5, 290.5);
    expect(d.startsWith("M ")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).not.toContain("NaN");
    expect(d).toContain("A 63 63");
    expect(d).toContain("A 41 41");
  });
});
