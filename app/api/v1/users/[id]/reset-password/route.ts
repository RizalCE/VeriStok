import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { resetUserPassword } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser({ roles: ["OWNER"] });
    const { id } = await context.params;

    const { temporaryPassword } = await resetUserPassword(id);

    await db.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.reset_password",
        entity: "user",
        entityId: id,
        before: Prisma.DbNull,
        // Password tidak boleh masuk audit log, jadi hanya ditandai bahwa
        // password pengguna ini sudah diganti (PRD bagian 8).
        after: { passwordReset: true } as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ temporaryPassword });
  } catch (error) {
    return errorResponse(error);
  }
}
