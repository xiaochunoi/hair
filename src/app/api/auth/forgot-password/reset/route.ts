import { EmailVerificationPurpose } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { assertValidEmail, assertValidPassword, hashPassword, normalizeEmail } from "@/lib/auth/password";
import {
  getEmailVerificationConfig,
  normalizeVerificationCode,
  passwordResetVerificationPurpose,
  verifyVerificationCode
} from "@/lib/auth/email-verification";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email ?? ""));
    const verificationCode = normalizeVerificationCode(String(body.verificationCode ?? ""));
    const password = String(body.password ?? "");
    assertValidEmail(email);
    assertValidPassword(password);

    const config = getEmailVerificationConfig();
    const verification = await prisma.emailVerificationCode.findUnique({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.password_reset } }
    });
    if (!verification || verification.consumedAt) throw new PasswordResetCodeMissingError();
    if (verification.expiresAt.getTime() <= Date.now()) throw new PasswordResetCodeExpiredError();
    if (verification.attempts >= config.maxAttempts) throw new PasswordResetAttemptsExceededError();

    const codeMatches = verifyVerificationCode(email, verificationCode, verification.codeHash, passwordResetVerificationPurpose);
    if (!codeMatches) {
      const updated = await prisma.emailVerificationCode.update({
        where: { id: verification.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true }
      });
      if (updated.attempts >= config.maxAttempts) throw new PasswordResetAttemptsExceededError();
      throw new InvalidPasswordResetCodeError();
    }

    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async (tx) => {
      const latestVerification = await tx.emailVerificationCode.findUnique({
        where: { email_purpose: { email, purpose: EmailVerificationPurpose.password_reset } }
      });
      if (!latestVerification || latestVerification.consumedAt) throw new PasswordResetCodeMissingError();
      if (latestVerification.expiresAt.getTime() <= Date.now()) throw new PasswordResetCodeExpiredError();
      if (!verifyVerificationCode(email, verificationCode, latestVerification.codeHash, passwordResetVerificationPurpose)) {
        throw new InvalidPasswordResetCodeError();
      }

      const user = await tx.sessionUser.findUnique({ where: { email }, select: { id: true, emailVerifiedAt: true } });
      if (!user) throw new PasswordResetCodeMissingError();

      await tx.sessionUser.update({
        where: { id: user.id },
        data: {
          passwordHash,
          emailVerifiedAt: user.emailVerifiedAt ?? new Date()
        }
      });
      await tx.emailVerificationCode.update({
        where: { id: latestVerification.id },
        data: { consumedAt: new Date() }
      });
      await tx.authSession.deleteMany({ where: { userId: user.id } });
    });

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof PasswordResetCodeExpiredError) return jsonError(error.message, 400, "PASSWORD_RESET_CODE_EXPIRED");
    if (error instanceof PasswordResetCodeMissingError) return jsonError(error.message, 400, "PASSWORD_RESET_CODE_REQUIRED");
    if (error instanceof PasswordResetAttemptsExceededError) return jsonError(error.message, 429, "PASSWORD_RESET_ATTEMPTS_EXCEEDED");
    if (error instanceof InvalidPasswordResetCodeError) return jsonError(error.message, 400, "INVALID_PASSWORD_RESET_CODE");
    const message = error instanceof Error ? error.message : "重置密码失败";
    return jsonError(message, 400, "PASSWORD_RESET_FAILED");
  }
}

class PasswordResetCodeMissingError extends Error {
  constructor() {
    super("请先获取邮箱验证码");
    this.name = "PasswordResetCodeMissingError";
  }
}

class PasswordResetCodeExpiredError extends Error {
  constructor() {
    super("验证码已过期，请重新获取");
    this.name = "PasswordResetCodeExpiredError";
  }
}

class PasswordResetAttemptsExceededError extends Error {
  constructor() {
    super("验证码错误次数过多，请重新获取");
    this.name = "PasswordResetAttemptsExceededError";
  }
}

class InvalidPasswordResetCodeError extends Error {
  constructor() {
    super("验证码不正确");
    this.name = "InvalidPasswordResetCodeError";
  }
}
