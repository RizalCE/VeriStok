import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { ensureDemoAccounts } from "../lib/demo";
import { seedDemoData, seedUnits } from "../lib/seed-demo";

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter });

  try {
    await seedUnits(db);
    console.log("Seed selesai: satuan dasar.");

    // Akun demo butuh kredensial Supabase + DEMO_PASSWORD. Tanpa keduanya
    // (misalnya di CI) seed dilewati saja supaya pipeline tetap hijau.
    const akun = await ensureDemoAccounts(db);
    if (akun.status === "dilewati") {
      console.log("Akun demo dilewati: DEMO_PASSWORD atau kredensial Supabase belum diisi.");
      console.log("Data demo juga dilewati karena data demo butuh akun demo.");
      return;
    }
    console.log(`Akun demo siap: ${akun.akun.map((a) => `${a.email} (${a.role})`).join(", ")}`);

    await seedDemoData(db);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
