import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { assertValidEmail, normalizeEmail, verifyPassword } from "@/lib/auth/password";
import { createAuthSession, setSessionCookie } from "@/lib/auth/session";
import { publicUser } from "@/lib/auth/current-user";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email ?? ""));
    const password = String(body.password ?? "");
    assertValidEmail(email);

    const user = await prisma.sessionUser.findUnique({ where: { email } });
    if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      return jsonError("邮箱或密码错误", 401, "INVALID_CREDENTIALS");
    }

    await prisma.sessionUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await prisma.userCreditAccount.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
    const { token, expiresAt } = await createAuthSession(user.id);
    await setSessionCookie(token, expiresAt);

    return Response.json({ user: publicUser(user) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "登录失败";
    return jsonError(message, 400, "LOGIN_FAILED");
  }
}
