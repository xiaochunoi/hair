import { clearSessionCookie, destroySessionByToken, readSessionToken } from "@/lib/auth/session";

export async function POST() {
  const token = await readSessionToken();
  await destroySessionByToken(token);
  await clearSessionCookie();
  return Response.json({ ok: true });
}
