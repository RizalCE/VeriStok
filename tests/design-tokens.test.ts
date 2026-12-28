import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Penjaga agar token app tidak menyimpang dari manifest desain Stitch
 * (config tailwind di design/preview/02_dashboard_veristok/code.html).
 */

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function token(nama: string): string {
  const pola = new RegExp("--" + nama + ":\\s*([^;]+);");
  const hasil = pola.exec(css);
  if (!hasil) throw new Error("Token --" + nama + " tidak ditemukan di app/globals.css");
  return hasil[1].trim();
}

describe("token desain", () => {
  it("skala radius mengikuti config desain", () => {
    expect(token("radius")).toBe("8px");
    expect(token("radius-sm")).toBe("4px");
    expect(token("radius-md")).toBe("12px");
    expect(token("radius-lg")).toBe("16px");
  });

  it("warna inti sama dengan desain", () => {
    expect(token("primary")).toBe("#21616a");
    expect(token("accent")).toBe("#2e9ca0");
    expect(token("sidebar")).toBe("#0f2c33");
    expect(token("sidebar-muted")).toBe("#c6d6d8");
    expect(token("background")).toBe("#fbf7f1");
    expect(token("surface-muted")).toBe("#fcfaf6");
    expect(token("border")).toBe("#e8dfd1");
    expect(token("warning-border")).toBe("#fbca8c");
  });

  it("skala tipografi mengikuti desain", () => {
    expect(token("text-headline-lg")).toBe("24px");
    expect(token("text-headline-md")).toBe("20px");
    expect(token("text-title-md")).toBe("16px");
    expect(token("text-body-md")).toBe("14px");
    expect(token("text-body-sm")).toBe("13px");
    expect(token("text-label-sm")).toBe("12px");
  });
});
