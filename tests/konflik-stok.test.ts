import { describe, expect, it } from "vitest";
import { konflikItems, type ItemTransaksi } from "@/lib/konflik-stok";

function item(sebagian: Partial<ItemTransaksi> = {}): ItemTransaksi {
  return {
    id: "item-1",
    product: { id: "p1", sku: "SKU-1", name: "Susu UHT", unit: { name: "btl" } },
    batchCode: "MNM-2611",
    batch: { batchCode: "MNM-2611", quantity: 8, reservedQuantity: 0, expiryDate: null },
    quantity: 12,
    direction: "DECREASE",
    reason: "TO_STORE",
    ...sebagian,
  };
}

describe("konflik stok antrean persetujuan", () => {
  it("menandai barang keluar yang melebihi stok batch", () => {
    const hasil = konflikItems([item()], "OUT");

    expect(hasil).toHaveLength(1);
    expect(hasil[0].alasan).toBe("STOK_KURANG");
    expect(hasil[0].kurang).toBe(4);
    expect(hasil[0].productId).toBe("p1");
  });

  it("tidak menandai pengajuan yang stoknya masih cukup", () => {
    expect(konflikItems([item({ quantity: 5 })], "OUT")).toHaveLength(0);
  });

  it("tidak menandai barang masuk dan item penambahan stok", () => {
    expect(konflikItems([item({ direction: "INCREASE", quantity: 100 })], "IN")).toHaveLength(0);
  });

  it("menandai batch kedaluwarsa untuk alasan selain kedaluwarsa dan retur", () => {
    const kedaluwarsa = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    expect(konflikItems([item({ quantity: 1, batch: { batchCode: "LAMA", quantity: 100, reservedQuantity: 0, expiryDate: kedaluwarsa } })], "OUT")).toHaveLength(1);
    expect(konflikItems([item({ quantity: 1, reason: "EXPIRED", batch: { batchCode: "LAMA", quantity: 100, reservedQuantity: 0, expiryDate: kedaluwarsa } })], "OUT")).toHaveLength(0);
    expect(konflikItems([item({ quantity: 1, reason: "RETURN", batch: { batchCode: "LAMA", quantity: 100, reservedQuantity: 0, expiryDate: kedaluwarsa } })], "OUT")).toHaveLength(0);
  });

  it("menandai batch yang sudah hilang", () => {
    const hasil = konflikItems([item({ batch: null })], "OUT");

    expect(hasil[0].alasan).toBe("BATCH_HILANG");
  });
});
