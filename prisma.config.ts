import "dotenv/config";
import { defineConfig } from "prisma/config";

// process.env (bukan env()) supaya `prisma generate` tetap jalan di environment tanpa database,
// misalnya saat `npm ci` di CI atau postinstall.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL ?? "",
  },
});
