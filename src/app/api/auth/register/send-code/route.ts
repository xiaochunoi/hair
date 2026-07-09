import { EmailVerificationPurpose } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { assertValidEmail, assertValidPassword, hashPassword, normalizeEmail } from "@/lib/auth/password";
import {
  createVerificationCode,
  getEmailVerificationConfig,
  hashVerificationCode,
  registrationVerificationPurpose,
  verificationCodeExpiresAt
} from "@/lib/auth/email-verification";
import { sendRegistrationVerificationCode } from "@/lib/email/mailer";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email ?? ""));
    const password = String(body.password ?? "");
    const referralCode = String(body.referralCode ?? "").trim().toUpperCase() || null;
    assertValidEmail(email);
    assertValidPassword(password);

    const existing = await prisma.sessionUser.findUnique({ where: { email }, select: { id: true } });
    if (existing) return jsonError("该邮箱已注册", 409, "EMAIL_ALREADY_REGISTERED");

    const now = new Date();
    await prisma.emailVerificationCode.deleteMany({
      where: {
        purpose: EmailVerificationPurpose.register,
        expiresAt: { lt: now }
      }
    });

    const config = getEmailVerificationConfig();
    const pending = await prisma.emailVerificationCode.findUnique({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.register } },
      select: { lastSentAt: true }
    });
    if (pending) {
      const resendAt = pending.lastSentAt.getTime() + config.resendCooldownSeconds * 1000;
      if (resendAt > now.getTime()) {
        return jsonError(`验证码已发送，请 ${Math.ceil((resendAt - now.getTime()) / 1000)} 秒后再试`, 429, "VERIFICATION_CODE_RECENTLY_SENT", {
          retryAfterSeconds: Math.ceil((resendAt - now.getTime()) / 1000)
        });
      }
    }

    const code = createVerificationCode();
    const passwordHash = await hashPassword(password);
    const expiresAt = verificationCodeExpiresAt(now);
    const codeHash = hashVerificationCode(email, code, registrationVerificationPurpose);

    await prisma.emailVerificationCode.upsert({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.register } },
      create: {
        email,
        purpose: EmailVerificationPurpose.register,
        codeHash,
        passwordHash,
        referralCode,
        attempts: 0,
        expiresAt,
        lastSentAt: now
      },
      update: {
        codeHash,
        passwordHash,
        referralCode,
        attempts: 0,
        expiresAt,
        lastSentAt: now,
        consumedAt: null
      }
    });

    try {
      await sendRegistrationVerificationCode({ to: email, code, expiresInMinutes: config.ttlMinutes });
    } catch (error) {
      await prisma.emailVerificationCode.deleteMany({
        where: { email, purpose: EmailVerificationPurpose.register, codeHash }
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
    const message = error instanceof Error ? error.message : "验证码发送失败";
    return jsonError(message, 400, "SEND_VERIFICATION_CODE_FAILED");
  }
}
