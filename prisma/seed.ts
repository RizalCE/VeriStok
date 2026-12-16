import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const db = new PrismaClient({ adapter });

const UNITS = [
  { code: "kg", name: "Kilogram", allowDecimal: true },
  { code: "g", name: "Gram", allowDecimal: true },
  { code: "liter", name: "Liter", allowDecimal: true },
  { code: "ml", name: "Mililiter", allowDecimal: true },
  { code: "pcs", name: "Buah", allowDecimal: false },
  { code: "dus", name: "Dus", allowDecimal: false },
  { code: "bungkus", name: "Bungkus", allowDecimal: false },
  { code: "botol", name: "Botol", allowDecimal: false },
  { code: "karung", name: "Karung", allowDecimal: false },
];

async function main() {
  for (const unit of UNITS) {
    await db.unit.upsert({
      where: { code: unit.code },
      update: { name: unit.name, allowDecimal: unit.allowDecimal },
      create: unit,
    });
  }
  console.log(`Seed selesai: ${UNITS.length} unit.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
