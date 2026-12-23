import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import {
  assertCanManageMaster,
  createProduct,
  listProducts,
  paginationSchema,
  productCreateSchema,
  type ProductLevel,
} from "@/lib/master";

export async function GET(request: Request) {
  try {
    await requireUser();

    const url = new URL(request.url);
    const { page, pageSize } = paginationSchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    const search = url.searchParams.get("search")?.trim() || undefined;
    const categoryId = url.searchParams.get("categoryId")?.trim() || undefined;
    const statusParam = url.searchParams.get("status");
    const status =
      statusParam === null
        ? undefined
        : (statusParam.split(",").filter((value): value is ProductLevel =>
            ["AMAN", "MENIPIS", "KRITIS", "ARSIP"].includes(value),
          ) as ProductLevel[]);

    const result = await listProducts({ page, pageSize, search, categoryId, status });

    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireUser();
    assertCanManageMaster(actor);

    const body = productCreateSchema.parse(await request.json());
    const product = await createProduct(actor, body);

    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
