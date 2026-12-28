/**
 * Seed data demo gudang (kategori, supplier, barang, batch, transaksi, audit log).
 *
 * Jalankan: npm run db:seed:dummy
 *
 * Logika ada di lib/seed-demo.ts supaya endpoint cron reset-demo bisa memakai
 * data yang sama.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { seedDemoData, seedUnits } from "../lib/seed-demo";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const db = new PrismaClient({ adapter });

seedUnits(db)
  .then(() => seedDemoData(db))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
