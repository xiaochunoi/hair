import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSuperAdminUser: vi.fn(), queryRaw: vi.fn(), findUnique: vi.fn(),
  update: vi.fn(), createEvent: vi.fn(), transaction: vi.fn()
}));
vi.mock("@/lib/auth/current-user", () => ({
  requireSuperAdminUser: mocks.requireSuperAdminUser,
  isAuthRequiredError: (error: Error) => error.message === "AUTH_REQUIRED",
  isForbiddenError: (error: Error) => error.message === "FORBIDDEN"
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  partner: { findUnique: mocks.findUnique }, $transaction: mocks.transaction
} }));
import { PATCH } from "./route";

const terminatedPartner = {
  id: "partner-1", userId: "user-1", name: "合作主播", platform: "直播", contactInfo: null,
  status: "terminated" as const, startsAt: new Date("2026-10-01T00:00:00Z"),
  endsAt: new Date("2026-11-01T00:00:00Z"), terminatedAt: new Date("2026-10-25T10:15:30Z"),
  terminationReason: "结束旧合作", updatedAt: new Date("2026-10-25T10:15:30Z"),
  commissionMode: "fixed" as const, fixedCommissionFen: 1000, commissionRateBasisPts: 1000,
  payoutInstructions: "原收款账号", notes: "保留资料"
};
const restart = {
  action: "restart_cooperation", status: "active", startsAt: "2026-10-26T12:00:00Z",
  endsAt: "2026-12-01T00:00:00Z", lifecycleReason: "重新签约"
};
async function patch(body: Record<string, unknown>) {
  return PATCH(new NextRequest("http://localhost/api/admin/partners/partner-1", {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  }), { params: Promise.resolve({ partnerId: "partner-1" }) });
}

describe("partner cooperation restart", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T12:00:00Z"));
    mocks.requireSuperAdminUser.mockResolvedValue({ id: "admin-1" });
    mocks.queryRaw.mockResolvedValue([{ id: "partner-1" }]);
    mocks.findUnique.mockResolvedValue({ ...terminatedPartner });
    mocks.update.mockImplementation(async ({ data }) => ({ ...terminatedPartner, ...data }));
    mocks.createEvent.mockResolvedValue({ id: "event-1" });
    mocks.transaction.mockImplementation(async (fn) => fn({
      $queryRaw: mocks.queryRaw, partner: { findUnique: mocks.findUnique, update: mocks.update },
      partnerLifecycleEvent: { create: mocks.createEvent }
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

  it.each([["AUTH_REQUIRED", 401], ["FORBIDDEN", 403]] as const)("rejects %s before accessing the partner", async (message, status) => {
    mocks.requireSuperAdminUser.mockRejectedValue(new Error(message));
    expect((await patch(restart)).status).toBe(status);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects direct restoration without the restart action", async () => {
    const response = await patch({ status: "active" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PARTNER_TERMINATION_FINAL" });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("restarts the existing profile with an auditable lifecycle event", async () => {
    const response = await patch(restart);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ partner: { id: "partner-1", userId: "user-1", status: "active", effectiveStatus: "active", terminatedAt: null, terminationReason: null } });
    expect(mocks.queryRaw).toHaveBeenCalledBefore(mocks.findUnique);
    expect(mocks.findUnique).toHaveBeenCalledBefore(mocks.update);
    expect(mocks.update.mock.calls[0][0].data).toMatchObject({ payoutInstructions: "原收款账号", fixedCommissionFen: 1000, startsAt: new Date(restart.startsAt), endsAt: new Date(restart.endsAt) });
    expect(mocks.update.mock.calls[0][0].data).not.toHaveProperty("userId");
    expect(mocks.createEvent).toHaveBeenCalledWith({ data: {
      partnerId: "partner-1", action: "restarted", fromStatus: "terminated", toStatus: "active",
      previousStartsAt: terminatedPartner.startsAt, newStartsAt: new Date(restart.startsAt),
      previousEndsAt: terminatedPartner.endsAt, newEndsAt: new Date(restart.endsAt), reason: "重新签约", actorUserId: "admin-1"
    } });
  });

  it("supports a new long-term cycle", async () => {
    expect((await patch({ action: restart.action, status: restart.status, startsAt: restart.startsAt, lifecycleReason: restart.lifecycleReason, isLongTerm: true })).status).toBe(200);
    expect(mocks.update.mock.calls[0][0].data.endsAt).toBeNull();
    expect(mocks.createEvent.mock.calls[0][0].data.newEndsAt).toBeNull();
  });

  it("supports a future scheduled cycle", async () => {
    const response = await patch({ ...restart, startsAt: "2026-11-01T00:00:00Z" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ partner: { effectiveStatus: "pending" } });
  });

  it.each([
    { ...restart, startsAt: "not-a-date" },
    { ...restart, startsAt: "2026-10-25T10:15:00Z" },
    { ...restart, startsAt: "2026-10-25T11:00:00Z", endsAt: "2026-10-26T11:00:00Z" },
    { ...restart, endsAt: restart.startsAt }, { ...restart, lifecycleReason: " " },
    { action: "restart_cooperation", status: "active", lifecycleReason: "重新签约" },
    { ...restart, status: "paused" }
  ])("rejects invalid restart input %#", async (body) => {
    expect((await patch(body)).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.createEvent).not.toHaveBeenCalled();
  });

  it("rechecks the locked profile and rejects an already restarted cycle", async () => {
    mocks.findUnique.mockResolvedValue({ ...terminatedPartner, status: "active" });
    const response = await patch(restart);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PARTNER_RESTART_STATE_INVALID" });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("keeps account binding immutable", async () => {
    const response = await patch({ ...restart, userId: "other-user" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PARTNER_ACCOUNT_IMMUTABLE" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("allows editing notes on a terminated profile without reopening it", async () => {
    expect((await patch({ notes: "已结清待重新签约" })).status).toBe(200);
    expect(mocks.update.mock.calls[0][0].data).toMatchObject({ status: "terminated", terminatedAt: terminatedPartner.terminatedAt, terminationReason: "结束旧合作" });
    expect(mocks.createEvent).not.toHaveBeenCalled();
  });

  it("allows expired cooperation to renew into a long-term schedule", async () => {
    mocks.findUnique.mockResolvedValue({ ...terminatedPartner, status: "active", endsAt: new Date("2026-10-25T00:00:00Z"), terminatedAt: null, terminationReason: null });
    expect((await patch({ status: "active", isLongTerm: true })).status).toBe(200);
    expect(mocks.update.mock.calls[0][0].data.endsAt).toBeNull();
    expect(mocks.createEvent.mock.calls[0][0].data.action).toBe("renewed");
  });
});
