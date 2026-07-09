import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { isSuperAdmin } from "@/lib/auth/privileges";
import { CREDITS_PER_GENERATION } from "@/lib/billing/packages";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { toPublicCreditUser } from "@/lib/services/credit-service";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("query")?.trim() ?? "";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? String(DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE));
    const where = query ? { email: { contains: query, mode: "insensitive" as const } } : {};

    const [users, total] = await Promise.all([
      prisma.sessionUser.findMany({
        where,
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          unlimitedGenerations: true,
          createdAt: true,
          lastLoginAt: true,
          creditAccount: { select: { availableCredits: true, reservedCredits: true } }
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.sessionUser.count({ where })
    ]);

    return Response.json({
      creditsPerGeneration: CREDITS_PER_GENERATION,
      users: users.map((user) => ({ ...toPublicCreditUser(user), isSuperAdmin: isSuperAdmin(user) })),
      pagination: { page, pageSize, total }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    const message = error instanceof Error ? error.message : "读取用户列表失败";
    return jsonError(message, 500, "ADMIN_USERS_READ_FAILED");
  }
}
