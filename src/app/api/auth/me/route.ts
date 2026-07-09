import { prisma } from "@/lib/db/prisma";
import { getCurrentUser, publicUser } from "@/lib/auth/current-user";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ user: null });

  const userWithReferrals = await prisma.sessionUser.findUnique({
    where: { id: user.id },
    include: { creditAccount: true, referredUsers: { select: { id: true } } }
  });

  return Response.json({ user: publicUser(userWithReferrals ?? user) });
}
