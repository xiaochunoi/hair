import { randomBytes } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

const REFERRAL_CODE_LENGTH = 10;
const REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

type ReferralCodeClient = PrismaClient | Prisma.TransactionClient;

export function createReferralCode() {
  const bytes = randomBytes(REFERRAL_CODE_LENGTH);
  return Array.from(bytes, (byte) => REFERRAL_ALPHABET[byte % REFERRAL_ALPHABET.length]).join("");
}

export async function generateUniqueReferralCode(client: ReferralCodeClient) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const referralCode = createReferralCode();
    const existing = await client.sessionUser.findUnique({ where: { referralCode }, select: { id: true } });
    if (!existing) return referralCode;
  }
  throw new Error("邀请码生成失败，请重试");
}

export async function ensureUserReferralCode(client: ReferralCodeClient, userId: string) {
  const user = await client.sessionUser.findUnique({ where: { id: userId }, select: { referralCode: true } });
  if (!user) return null;
  if (user.referralCode) return user.referralCode;

  const referralCode = await generateUniqueReferralCode(client);
  const updated = await client.sessionUser.update({ where: { id: userId }, data: { referralCode }, select: { referralCode: true } });
  return updated.referralCode ?? referralCode;
}
