import { expect, test, type Page } from "@playwright/test";

/**
 * Uji E2E alur utama (PRD bagian 8): Staff mengajukan barang keluar, Admin
 * menyetujui, dan stok barang berkurang.
 *
 * Butuh aplikasi yang sudah berjalan (playwright.config.ts menyalakan dev
 * server bila belum ada) dan database yang sudah diisi akun demo lewat
 * `npm run db:seed`.
 */
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "";
const EMAIL = {
  staff: process.env.E2E_STAFF_EMAIL ?? process.env.DEMO_STAFF_EMAIL ?? "staff@gmail.com",
  admin: process.env.E2E_ADMIN_EMAIL ?? process.env.DEMO_ADMIN_EMAIL ?? "admin@gmail.com",
};

test.skip(!PASSWORD, "Isi DEMO_PASSWORD (atau E2E_PASSWORD) untuk menjalankan uji E2E.");

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

test("halaman yang dilindungi mengarahkan pengunjung ke halaman masuk", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("staf mengajukan barang keluar, admin menyetujui, stok berkurang", async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage();
  await login(staff, EMAIL.staff);

  // Tunggu daftar barang selesai dimuat sebelum membuka form.
  await Promise.all([
    staff.waitForResponse((r) => r.url().includes("/api/v1/products?pageSize=100") && r.status() === 200),
    staff.goto("/transaksi"),
  ]);
  await staff.getByRole("button", { name: "Keluar", exact: true }).click();

  // Pilih barang yang stoknya masih tersedia. Daftar produk mungkin belum
  // ter-render saat form dibuka, jadi dropdown dibuka ulang sampai ada isi.
  let namaBarang = "";
  let stokSebelum = 0;
  for (let percobaan = 0; percobaan < 3 && namaBarang === ""; percobaan += 1) {
    await staff.locator("#out-product").click();
    const opsi = staff.getByRole("option");
    await opsi.first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined);
    const jumlahOpsi = await opsi.count();
    for (let index = 0; index < jumlahOpsi; index += 1) {
      const teks = (await opsi.nth(index).textContent()) ?? "";
      const cocok = teks.match(/^(.*?)\s*\(Tersedia:\s*([\d.,]+)/);
      if (!cocok) continue;
      const stok = Number(cocok[2].replace(/\./g, "").replace(",", "."));
      if (stok <= 0) continue;
      namaBarang = cocok[1].trim();
      stokSebelum = stok;
      break;
    }
    if (namaBarang === "") {
      await staff.keyboard.press("Escape");
      await staff.waitForTimeout(1_000);
    }
  }
  expect(namaBarang, "harus ada barang dengan stok tersedia").not.toBe("");
  await staff.getByRole("option").filter({ hasText: namaBarang }).first().click();

  await staff.fill("#out-quantity", "1");

  const [respons] = await Promise.all([
    staff.waitForResponse(
      (r) => r.url().includes("/api/v1/transactions") && r.request().method() === "POST",
    ),
    staff.getByRole("button", { name: "Ajukan barang keluar" }).click(),
  ]);
  expect(respons.status()).toBe(201);
  const idTransaksi = ((await respons.json()) as { transaction: { id: string } }).transaction.id;

  // Admin menyetujui pengajuan yang sama.
  const admin = await (await browser.newContext()).newPage();
  await login(admin, EMAIL.admin);
  await admin.goto("/persetujuan");

  const kartu = admin.locator("article").filter({ has: admin.locator(`a[href="/transaksi/${idTransaksi}"]`) });
  await expect(kartu).toHaveCount(1);
  await kartu.getByRole("button", { name: "Setujui" }).click();
  await expect(admin.getByRole("status").filter({ hasText: /disetujui/i })).toBeVisible();

  // Stok barang berkurang satu.
  const setelah = await staff.evaluate(async (nama) => {
    const responsApi = await fetch(`/api/v1/products?search=${encodeURIComponent(nama)}&pageSize=100`);
    const json = (await responsApi.json()) as { data: { name: string; availableStock: number }[] };
    return json.data.find((item) => item.name === nama)?.availableStock ?? null;
  }, namaBarang);

  expect(setelah).toBe(stokSebelum - 1);
});
