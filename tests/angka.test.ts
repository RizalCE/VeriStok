import { describe, expect, it } from "vitest";
import { adaHuruf, formatAngka, parseAngka } from "@/lib/angka";

describe("parseAngka", () => {
  it("membaca pemisah ribuan titik dan koma", () => {
    expect(parseAngka("58.000")).toBe(58000);
    expect(parseAngka("58,000")).toBe(58000);
    expect(parseAngka("1.234.567")).toBe(1234567);
    expect(parseAngka("58000")).toBe(58000);
    expect(parseAngka("79.000")).toBe(79000);
  });

  it("membaca desimal", () => {
    expect(parseAngka("2,5")).toBe(2.5);
    expect(parseAngka("2.5")).toBe(2.5);
    expect(parseAngka("0.125")).toBe(0.125);
  });

  it("menolak teks yang bukan angka", () => {
    expect(parseAngka("")).toBeNull();
    expect(parseAngka("   ")).toBeNull();
    expect(parseAngka("abc")).toBeNull();
    expect(parseAngka("Rp58.000")).toBeNull();
    expect(parseAngka("5.5.5")).toBeNull();
  });

  it("mendeteksi huruf", () => {
    expect(adaHuruf("Rp58.000")).toBe(true);
    expect(adaHuruf("58.000")).toBe(false);
  });
});

describe("formatAngka", () => {
  it("menampilkan pemisah ribuan Indonesia", () => {
    expect(formatAngka(58000)).toBe("58.000");
    expect(formatAngka(2.5)).toBe("2,5");
    expect(formatAngka(null)).toBe("-");
  });
});
