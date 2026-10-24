import { EmailVerificationPurpose } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { assertValidEmail, normalizeEmail } from "@/lib/auth/password";
import { createAuthSession, setSessionCookie } from "@/lib/auth/session";
import { publicUser } from "@/lib/auth/current-user";
import { privilegeDataForRegistration } from "@/lib/auth/privileges";
import { generateUniqueReferralCode } from "@/lib/auth/referral-code";
import { grantPartnerRegistrationMilestoneCredits, grantReferralRegistrationMilestoneCredits } from "@/lib/services/credit-service";
import { createPartnerAttribution } from "@/lib/partner/affiliate";
import { cookies } from "next/headers";
import { PARTNER_ATTRIBUTION_COOKIE } from "@/lib/partner/affiliate";
import {
  getEmailVerificationConfig,
  normalizeVerificationCode,
  registrationVerificationPurpose,
  verifyVerificationCode
} from "@/lib/auth/email-verification";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email ?? ""));
    const verificationCode = normalizeVerificationCode(String(body.verificationCode ?? ""));
    assertValidEmail(email);

    const config = getEmailVerificationConfig();
    const verification = await prisma.emailVerificationCode.findUnique({
      where: { email_purpose: { email, purpose: EmailVerificationPurpose.register } }
    });
    if (!verification || verification.consumedAt) throw new VerificationCodeMissingError();
    if (verification.expiresAt.getTime() <= Date.now()) throw new VerificationCodeExpiredError();
    if (verification.attempts >= config.maxAttempts) throw new VerificationAttemptsExceededError();

    const codeMatches = verifyVerificationCode(email, verificationCode, verification.codeHash, registrationVerificationPurpose);
    if (!codeMatches) {
      const updated = await prisma.emailVerificationCode.update({
        where: { id: verification.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true }
      });
      if (updated.attempts >= config.maxAttempts) throw new VerificationAttemptsExceededError();
      throw new InvalidVerificationCodeError();
    }

    const user = await prisma.$transaction(async (tx) => {
      const latestVerification = await tx.emailVerificationCode.findUnique({
        where: { email_purpose: { email, purpose: EmailVerificationPurpose.register } }
      });
      if (!latestVerification || latestVerification.consumedAt) throw new VerificationCodeMissingError();
      if (latestVerification.expiresAt.getTime() <= Date.now()) throw new VerificationCodeExpiredError();
      if (!verifyVerificationCode(email, verificationCode, latestVerification.codeHash, registrationVerificationPurpose)) {
        throw new InvalidVerificationCodeError();
      }

      if (!latestVerification.passwordHash) throw new VerificationCodeMissingError();

      const existing = await tx.sessionUser.findUnique({ where: { email } });
      if (existing) throw new EmailAlreadyRegisteredError();

      const inviter = latestVerification.referralCode
        ? await tx.sessionUser.findUnique({ where: { referralCode: latestVerification.referralCode }, select: { id: true } })
        : null;
      const userCount = await tx.sessionUser.count();
      const ownReferralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.sessionUser.create({
        data: {
          email,
          passwordHash: latestVerification.passwordHash,
          emailVerifiedAt: new Date(),
          referralCode: ownReferralCode,
          referredByUserId: inviter?.id,
          ...privilegeDataForRegistration(email, userCount === 0),
          creditAccount: { create: {} }
        },
        include: { creditAccount: true }
      });

      await tx.emailVerificationCode.update({
        where: { id: latestVerification.id },
        data: { consumedAt: new Date() }
      });

      if (inviter?.id) {
        await grantReferralRegistrationMilestoneCredits(tx, {
          inviterUserId: inviter.id,
          inviteeUserId: createdUser.id
        });
      }

      if (latestVerification.partnerLinkId && latestVerification.partnerCandidateExpiresAt && latestVerification.partnerCandidateExpiresAt > new Date()) {
        const attribution = await createPartnerAttribution(tx, {
          userId: createdUser.id,
          partnerLinkId: latestVerification.partnerLinkId,
          candidateExpiresAt: latestVerification.partnerCandidateExpiresAt
        });
        if (attribution) {
          await grantPartnerRegistrationMilestoneCredits(tx, { partnerId: attribution.partnerId, inviteeUserId: createdUser.id });
        }
      }

      return createdUser;
    });
    const { token, expiresAt } = await createAuthSession(user.id);
    await setSessionCookie(token, expiresAt);
    const cookieStore = await cookies();
    cookieStore.set(PARTNER_ATTRIBUTION_COOKIE, "", { path: "/", maxAge: 0 });

    return Response.json({ user: publicUser(user) });
  } catch (error) {
    if (error instanceof EmailAlreadyRegisteredError) return jsonError(error.message, 409, "EMAIL_ALREADY_REGISTERED");
    if (error instanceof VerificationCodeExpiredError) return jsonError(error.message, 400, "VERIFICATION_CODE_EXPIRED");
    if (error instanceof VerificationCodeMissingError) return jsonError(error.message, 400, "VERIFICATION_CODE_REQUIRED");
    if (error instanceof VerificationAttemptsExceededError) return jsonError(error.message, 429, "VERIFICATION_ATTEMPTS_EXCEEDED");
    if (error instanceof InvalidVerificationCodeError) return jsonError(error.message, 400, "INVALID_VERIFICATION_CODE");
    const message = error instanceof Error ? error.message : "注册失败";
    return jsonError(message, 400, "REGISTER_FAILED");
  }
}

class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super("该邮箱已注册");
    this.name = "EmailAlreadyRegisteredError";
  }
}

class VerificationCodeMissingError extends Error {
  constructor() {
    super("请先获取邮箱验证码");
    this.name = "VerificationCodeMissingError";
  }
}

class VerificationCodeExpiredError extends Error {
  constructor() {
    super("验证码已过期，请重新获取");
    this.name = "VerificationCodeExpiredError";
  }
}

class VerificationAttemptsExceededError extends Error {
  constructor() {
    super("验证码错误次数过多，请重新获取");
    this.name = "VerificationAttemptsExceededError";
  }
}

class InvalidVerificationCodeError extends Error {
  constructor() {
    super("验证码不正确");
    this.name = "InvalidVerificationCodeError";
  }
}
