/**
 * Screenshot halaman VeriStok dengan browser sungguhan (Playwright).
 *
 * Contoh:
 *   npx tsx scripts/screenshot.ts /dashboard
 *   npx tsx scripts/screenshot.ts /dashboard --hover "Inventaris Barang"
 *   npx tsx scripts/screenshot.ts /dashboard /barang --full
 *
 * Hasil disimpan ke design/screenshots/ (folder ini tidak di-commit).
 */
import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.SIM_EMAIL ?? "owner@gmail.com";
const PASSWORD = process.env.SIM_PASSWORD ?? "";
const OUT_DIR = "design/screenshots";

type Opsi = { path: string; hover?: string; full: boolean };

function parseArgs(): Opsi[] {
  const args = process.argv.slice(2);
  const paths = args.filter((a) => a.startsWith("/"));
  const full = args.includes("--full");
  const hoverIdx = args.indexOf("--hover");
  const hover = hoverIdx >= 0 ? args[hoverIdx + 1] : undefined;
  const target = paths.length ? paths : ["/dashboard"];
  return target.map((path) => ({ path, hover, full }));
}

async function login(page: Page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

async function main() {
  if (!PASSWORD) {
    throw new Error("Isi SIM_PASSWORD dulu (password akun demo).");
  }
  await mkdir(OUT_DIR, { recursive: true });
  const opsi = parseArgs();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  try {
    await login(page);

    for (const o of opsi) {
      await page.goto(`${BASE_URL}${o.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);

      if (o.hover) {
        await page.getByText(o.hover, { exact: false }).first().hover();
        await page.waitForTimeout(400);
      }

      const nama = o.path.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "home";
      const file = `${OUT_DIR}/${nama}${o.hover ? "-hover" : ""}${o.full ? "-full" : ""}.png`;
      await page.screenshot({ path: file, fullPage: o.full });
      console.log(`tersimpan: ${file}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
