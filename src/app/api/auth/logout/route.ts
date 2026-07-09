import { hashSessionToken, clearSessionCookie, destroySessionByToken, readSessionToken } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { invalidateActiveGenerationJobsForUser } from "@/lib/services/order-service";

export async function POST() {
  const token = await readSessionToken();

  if (token) {
    const session = await prisma.authSession.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      select: { userId: true }
    });
    if (session) {
      await invalidateActiveGenerationJobsForUser({
        userId: session.userId,
        reason: "用户退出登录，本次生成已失效"
      });
    }
  }

  await destroySessionByToken(token);
  await clearSessionCookie();
  return Response.json({ ok: true });
}
