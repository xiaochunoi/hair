import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSuperAdminUser: vi.fn(),
  collectOperationsExportData: vi.fn(),
  buildOperationsWorkbook: vi.fn()
}));

vi.mock("@/lib/auth/current-user", () => ({
  requireSuperAdminUser: mocks.requireSuperAdminUser,
  isAuthRequiredError: () => false,
  isForbiddenError: () => false
}));

vi.mock("@/lib/reporting/operations-export-data", () => ({
  collectOperationsExportData: mocks.collectOperationsExportData
}));

vi.mock("@/lib/reporting/operations-workbook", () => ({
  buildOperationsWorkbook: mocks.buildOperationsWorkbook
}));

import { GET } from "./route";

describe("admin report export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSuperAdminUser.mockResolvedValue({ id: "admin", email: "admin@example.com" });
    mocks.collectOperationsExportData.mockResolvedValue({ report: {} });
    mocks.buildOperationsWorkbook.mockResolvedValue(Buffer.from("PK-test-workbook"));
  });

  it("returns an Excel attachment without caching", async () => {
    const response = await GET(new NextRequest("http://localhost/api/admin/reports/export?start=2026-10-01&end=2026-10-07"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toContain("filename*=UTF-8''");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("PK-test-workbook");
    expect(mocks.collectOperationsExportData).toHaveBeenCalledWith(
      expect.objectContaining({ startLabel: "2026-10-01", endLabel: "2026-10-07", days: 7 }),
      { operations: true, partners: true, finance: true },
      { id: "admin", email: "admin@example.com" }
    );
  });

  it("rejects invalid ranges and empty section choices", async () => {
    const invalidRange = await GET(new NextRequest("http://localhost/api/admin/reports/export?start=2026-10-08&end=2026-10-07"));
    expect(invalidRange.status).toBe(400);

    const emptySections = await GET(new NextRequest("http://localhost/api/admin/reports/export?start=2026-10-01&end=2026-10-07&operations=false&partners=false&finance=false"));
    expect(emptySections.status).toBe(400);
  });
});
