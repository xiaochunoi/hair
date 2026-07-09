import { promisify } from "node:util";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const scrypt = promisify(scryptCallback);
const keyLength = 64;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function assertValidEmail(email: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("请输入有效邮箱");
  }
}

export function assertValidPassword(password: string) {
  if (password.length < 8) {
    throw new Error("密码至少需要 8 位");
  }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = (await scrypt(password, salt, keyLength)) as Buffer;
  return `scrypt:v1:${salt.toString("base64")}:${key.toString("base64")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  const [algorithm, version, saltText, keyText] = storedHash.split(":");
  if (algorithm !== "scrypt" || version !== "v1" || !saltText || !keyText) return false;

  const salt = Buffer.from(saltText, "base64");
  const expected = Buffer.from(keyText, "base64");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
