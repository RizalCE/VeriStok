import { describe, expect, it } from "vitest";
import { labelDelta } from "@/lib/kpi-delta";

describe("label delta KPI dashboard", () => {
  it("menampilkan jumlah bertambah dengan tanda plus", () => {
    expect(labelDelta(2)).toBe("+2 from yesterday");
  });

  it("menampilkan jumlah berkurang tanpa tanda minus ganda", () => {
    expect(labelDelta(-2)).toBe("−2 from yesterday");
  });

  it("menampilkan keterangan bila tidak ada perubahan", () => {
    expect(labelDelta(0)).toBe("Same as yesterday");
  });
});
