import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createUserWithTemporaryPassword, lastSignInByUserId } from "@/lib/users";

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi."),
  email: z.string().trim().toLowerCase().pipe(z.email("Format email tidak valid.")),
  role: z.enum(["OWNER", "ADMIN", "STAFF"]),
});

export async function GET(request: Request) {
  try {
    await requireUser({ roles: ["OWNER"] });

    const url = new URL(request.url);
    const { page, pageSize } = paginationSchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    const [total, data, activeOwners] = await Promise.all([
      db.user.count(),
      db.user.findMany({
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, name: true, email: true, role: true, isActive: true, mustChangePassword: true },
      }),
      db.user.count({ where: { role: "OWNER", isActive: true } }),
    ]);

    // Waktu login terakhir diambil dari Supabase Auth. Kalau tidak bisa dibaca,
    // daftar tetap served tanpa keterangan login.
    const lastSignIn = await lastSignInByUserId(data.map((user) => user.id));

    return NextResponse.json({
      data: data.map((user) => ({
        ...user,
        lastSignInAt: lastSignIn.get(user.id) ?? null,
        isLastOwner: user.role === "OWNER" && user.isActive && activeOwners <= 1,
      })),
      meta: { page, pageSize, total },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser({ roles: ["OWNER"] });
    const body = createSchema.parse(await request.json());

    const { user, temporaryPassword } = await createUserWithTemporaryPassword(body);

    await db.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.create",
        entity: "user",
        entityId: user.id,
        before: Prisma.DbNull,
        after: { name: user.name, email: user.email, role: user.role },
      },
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
        },
        temporaryPassword,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
