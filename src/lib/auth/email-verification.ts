import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const registrationVerificationPurpose = "register";
export const passwordResetVerificationPurpose = "password_reset";
const fallbackSecret = "dev-email-verification-secret";
const codePattern = /^\d{6}$/;

export function createVerificationCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function normalizeVerificationCode(code: string) {
  const normalized = code.trim();
  if (!codePattern.test(normalized)) {
    throw new Error("请输入 6 位邮箱验证码");
  }
  return normalized;
}

export function getEmailVerificationConfig() {
  return {
    ttlMinutes: positiveIntegerFromEnv("EMAIL_VERIFICATION_CODE_TTL_MINUTES", 10),
    resendCooldownSeconds: positiveIntegerFromEnv("EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", 60),
    maxAttempts: positiveIntegerFromEnv("EMAIL_VERIFICATION_MAX_ATTEMPTS", 5),
    exposeDevCode: process.env.NODE_ENV !== "production" && process.env.EMAIL_DEV_EXPOSE_CODE === "true"
  };
}

export function verificationCodeExpiresAt(now = new Date()) {
  const { ttlMinutes } = getEmailVerificationConfig();
  return new Date(now.getTime() + ttlMinutes * 60 * 1000);
}

export function hashVerificationCode(email: string, code: string, purpose = registrationVerificationPurpose) {
  return createHmac("sha256", emailVerificationSecret())
    .update(`${purpose}:${email}:${code}`)
    .digest("hex");
}

export function verifyVerificationCode(email: string, code: string, storedHash: string, purpose = registrationVerificationPurpose) {
  const actual = Buffer.from(hashVerificationCode(email, code, purpose), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function positiveIntegerFromEnv(name: string, fallback: number) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function emailVerificationSecret() {
  const secret = process.env.EMAIL_VERIFICATION_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("缺少 EMAIL_VERIFICATION_SECRET 配置");
  }
  return fallbackSecret;
}
