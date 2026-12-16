import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

const createClient = () => {
  // `sslmode=require&uselibpqcompat=true` di DATABASE_URL: Supabase memakai CA sendiri,
  // jadi `pg` harus memakai semantics libpq (TLS tanpa verifikasi sertifikat).
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
};

// Cegah banyak koneksi saat Next.js memuat ulang modul saat development.
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
