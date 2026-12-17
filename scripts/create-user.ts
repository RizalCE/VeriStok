/**
 * Membuat user pertama (Owner) dari terminal.
 * Contoh: npm run user:create -- --email owner@contoh.com --name "Budi" --role OWNER
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function temporaryPassword(length = 12): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(0, ALPHABET.length)];
  return out;
}

async function findAuthUserByEmail(admin: SupabaseClient, email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(`Gagal membaca daftar user Supabase: ${error.message}`);
  return data.users.find((user) => user.email?.toLowerCase() === email) ?? null;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  const role = (arg("role") ?? "STAFF").toUpperCase();
  const ownPassword = arg("password");

  if (!email || !name) {
    console.error('Wajib: --email dan --name. Contoh: npm run user:create -- --email owner@contoh.com --name Budi --role OWNER');
    process.exit(1);
  }

  if (!["OWNER", "ADMIN", "STAFF"].includes(role)) {
    console.error("--role harus OWNER, ADMIN, atau STAFF.");
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diisi di .env.");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter });
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  try {
    const password = ownPassword ?? temporaryPassword();
    const authUser = await findAuthUserByEmail(admin, email);

    let authUserId: string;
    if (authUser) {
      // Akun sudah ada di Supabase Auth: set ulang passwordnya.
      const { error } = await admin.auth.admin.updateUserById(authUser.id, { password });
      if (error) {
        console.error(`Gagal mengatur password di Supabase Auth: ${error.message}`);
        process.exit(1);
      }
      authUserId = authUser.id;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) {
        console.error(`Gagal membuat user di Supabase Auth: ${error?.message ?? "tidak diketahui"}`);
        process.exit(1);
      }
      authUserId = data.user.id;
    }

    const existing = await db.user.findUnique({ where: { email } });
    let user;
    if (existing && existing.id === authUserId) {
      user = await db.user.update({
        where: { id: authUserId },
        data: { name, role: role as "OWNER" | "ADMIN" | "STAFF" },
      });
    } else if (existing) {
      // Baris lama dibuat tanpa akun Auth: samakan id-nya dengan akun Supabase.
      user = await db.user.update({
        where: { id: existing.id },
        data: {
          id: authUserId,
          name,
          role: role as "OWNER" | "ADMIN" | "STAFF",
          mustChangePassword: !ownPassword,
          passwordChangedAt: new Date(),
        },
      });
    } else {
      user = await db.user.create({
        data: {
          id: authUserId,
          name,
          email,
          role: role as "OWNER" | "ADMIN" | "STAFF",
          mustChangePassword: !ownPassword,
          passwordChangedAt: new Date(),
        },
      });
    }

    console.log(`User siap: ${user.email} (${user.role})`);
    if (!ownPassword) {
      console.log(`Password sementara: ${password}`);
      console.log("User harus mengganti password ini saat login pertama.");
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
