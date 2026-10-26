import { NextRequest, NextResponse } from "next/server";
import {
  PARTNER_ATTRIBUTION_COOKIE,
  PARTNER_ATTRIBUTION_DAYS,
  PARTNER_VISITOR_COOKIE,
  findActivePartnerLink,
  hashVisitorToken,
  newVisitorToken,
  readAttributionCandidate,
  serializeAttributionCandidate,
  validatePartnerLandingPath
} from "@/lib/partner/affiliate";
import { activePartnerWhere } from "@/lib/partner/lifecycle";
import { prisma } from "@/lib/db/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const link = await findActivePartnerLink(prisma, code);
  if (!link) return NextResponse.redirect(new URL("/", request.url));

  const existingCandidate = await readAttributionCandidate();
  const now = new Date();
  const existingLink = existingCandidate
    ? await prisma.partnerLink.findFirst({
      where: { id: existingCandidate.linkId, status: "active", partner: activePartnerWhere(now) },
      select: { id: true, code: true, landingPath: true }
    })
    : null;
  const attributionLink = existingLink ?? link;
  const visitorToken = request.cookies.get(PARTNER_VISITOR_COOKIE)?.value || newVisitorToken();
  await prisma.partnerClick.create({
    data: { partnerLinkId: link.id, visitorTokenHash: hashVisitorToken(visitorToken) }
  }).catch(() => null);

  const landingPath = validatePartnerLandingPath(attributionLink.landingPath);
  const landingUrl = new URL("/register", process.env.APP_BASE_URL || request.url);
  landingUrl.searchParams.set("partner", attributionLink.code);
  landingUrl.searchParams.set("next", landingPath);
  const response = NextResponse.redirect(landingUrl);
  const expires = new Date(Date.now() + PARTNER_ATTRIBUTION_DAYS * 24 * 60 * 60 * 1000);
  response.cookies.set(PARTNER_VISITOR_COOKIE, visitorToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires
  });

  if (!existingLink) {
    const candidate = serializeAttributionCandidate(link.id);
    response.cookies.set(PARTNER_ATTRIBUTION_COOKIE, candidate.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: candidate.expiresAt
    });
  }

  return response;
}
