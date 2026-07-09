import { EmailVerificationPurpose } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { assertValidEmail, normalizeEmail } from "@/lib/auth/password";
import {
  createVerificationCode,
  getEmailVerificationConfig,
  hashVerificationCode,
  passwordResetVerificationPurpose,
  verificationCodeExpiresAt
} from "@/lib/auth/email-verification";
import { sendPasswordResetVerificationCode } from "@/lib/email/mailer";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email ?? ""));
    assertValidEmail(email);

    const now = new Date();
    await prisma.emailVerificationCode.deleteMany({
      where: {
        purpose: EmailVerificationPurpose.password_reset,
        expiresAt: { lt: now }
      }
    });

    const user = await prisma.sessionUser.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
    const config = getEmailVerificationConfig();
    const genericResponse = {
      ok: true,
      expiresAt: verificationCodeExpiresAt(now),
      resendCooldownSeconds: config.resendCooldownSeconds
    };

    if (!user?.passwordHash) return Response.json(genericResponse);

    const pending = await prisma.emailVerificationCode.findUnique({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.password_reset } },
      select: { lastSentAt: true }
    });
    if (pending) {
      const resendAt = pending.lastSentAt.getTime() + config.resendCooldownSeconds * 1000;
      if (resendAt > now.getTime()) {
        return jsonError(`验证码已发送，请 ${Math.ceil((resendAt - now.getTime()) / 1000)} 秒后再试`, 429, "PASSWORD_RESET_CODE_RECENTLY_SENT", {
          retryAfterSeconds: Math.ceil((resendAt - now.getTime()) / 1000)
        });
      }
    }

    const code = createVerificationCode();
    const expiresAt = verificationCodeExpiresAt(now);
    const codeHash = hashVerificationCode(email, code, passwordResetVerificationPurpose);

    await prisma.emailVerificationCode.upsert({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.password_reset } },
      create: {
        email,
        purpose: EmailVerificationPurpose.password_reset,
        codeHash,
        passwordHash: null,
        referralCode: null,
        attempts: 0,
        expiresAt,
        lastSentAt: now
      },
      update: {
        codeHash,
        passwordHash: null,
        referralCode: null,
        attempts: 0,
        expiresAt,
        lastSentAt: now,
        consumedAt: null
      }
    });

    try {
      await sendPasswordResetVerificationCode({ to: email, code, expiresInMinutes: config.ttlMinutes });
    } catch (error) {
      await prisma.emailVerificationCode.deleteMany({
        where: { email, purpose: EmailVerificationPurpose.password_reset, codeHash }
      });
      throw error;
    }

    return Response.json({
      ok: true,
      expiresAt,
      resendCooldownSeconds: config.resendCooldownSeconds,
      ...(config.exposeDevCode ? { devVerificationCode: code } : {})
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "重置密码验证码发送失败";
    return jsonError(message, 400, "SEND_PASSWORD_RESET_CODE_FAILED");
  }
}
