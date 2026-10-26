import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findActivePartnerLink: vi.fn(),
  hashVisitorToken: vi.fn(() => "visitor-hash"),
  newVisitorToken: vi.fn(() => "visitor-token"),
  readAttributionCandidate: vi.fn(),
  serializeAttributionCandidate: vi.fn(() => ({ value: "candidate", expiresAt: new Date("2026-11-25T00:00:00Z") })),
  validatePartnerLandingPath: vi.fn((value: string) => value),
  createClick: vi.fn()
}));

vi.mock("@/lib/partner/affiliate", () => ({
  PARTNER_ATTRIBUTION_COOKIE: "partner_attribution",
  PARTNER_ATTRIBUTION_DAYS: 30,
  PARTNER_VISITOR_COOKIE: "partner_visitor",
  findActivePartnerLink: mocks.findActivePartnerLink,
  hashVisitorToken: mocks.hashVisitorToken,
  newVisitorToken: mocks.newVisitorToken,
  readAttributionCandidate: mocks.readAttributionCandidate,
  serializeAttributionCandidate: mocks.serializeAttributionCandidate,
  validatePartnerLandingPath: mocks.validatePartnerLandingPath
}));

vi.mock("@/lib/partner/lifecycle", () => ({ activePartnerWhere: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    partnerLink: { findFirst: vi.fn() },
    partnerClick: { create: mocks.createClick }
  }
}));

import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_BASE_URL", "https://image.cckey.net");
  mocks.findActivePartnerLink.mockResolvedValue({ id: "link-1", code: "8TQGPAP9", landingPath: "/recharge" });
  mocks.readAttributionCandidate.mockResolvedValue(null);
  mocks.createClick.mockResolvedValue({});
});

describe("partner promotion redirect", () => {
  it("uses the public base URL instead of the internal request origin", async () => {
    const request = new NextRequest("http://localhost:3000/r/8TQGPAP9");
    const response = await GET(request, { params: Promise.resolve({ code: "8TQGPAP9" }) });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://image.cckey.net/register?partner=8TQGPAP9&next=%2Frecharge");
  });
});
