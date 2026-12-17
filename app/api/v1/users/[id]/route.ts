import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertOwnerInvariant } from "@/lib/users";

const patchSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "STAFF"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser({ roles: ["OWNER"] });
    const { id } = await context.params;
    const patch = patchSchema.parse(await request.json());

    const before = await assertOwnerInvariant(id, patch);

    const updated = await db.user.update({
      where: { id },
      data: { ...patch },
      select: { id: true, name: true, email: true, role: true, isActive: true, mustChangePassword: true },
    });

    await db.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.update",
        entity: "user",
        entityId: id,
        before: { role: before.role, isActive: before.isActive },
        after: { role: updated.role, isActive: updated.isActive },
      },
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return errorResponse(error);
  }
}
