import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const visitorIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function secret() {
  const value = process.env.VISITOR_HEARTBEAT_SECRET || process.env.EMAIL_VERIFICATION_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("生产环境必须配置 VISITOR_HEARTBEAT_SECRET 或 EMAIL_VERIFICATION_SECRET");
  return "visitor-heartbeat-development-secret";
}

function sign(visitorId: string) {
  return createHmac("sha256", secret()).update(visitorId).digest("base64url");
}

export function readVisitorCookie(value: string | undefined) {
  if (!value) return null;
  const [visitorId, signature] = value.split(".");
  if (!visitorIdPattern.test(visitorId) || !signature) return null;
  const expected = Buffer.from(sign(visitorId));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received) ? visitorId : null;
}

export function createVisitorCookie() {
  const visitorId = randomUUID();
  return { visitorId, value: `${visitorId}.${sign(visitorId)}` };
}
