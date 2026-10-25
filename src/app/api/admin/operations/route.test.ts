import { OrderStatus } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSuperAdminUser: vi.fn(),
  visitorHeartbeatCount: vi.fn(),
  generateJobCount: vi.fn(),
  orderFindMany: vi.fn(),
  creditLedgerFindMany: vi.fn(),
  queryRaw: vi.fn()
}));

vi.mock("@/lib/auth/current-user", () => ({
  isAuthRequiredError: () => false,
  isForbiddenError: () => false,
  requireSuperAdminUser: mocks.requireSuperAdminUser
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    visitorHeartbeat: { count: mocks.visitorHeartbeatCount },
    generateJob: { count: mocks.generateJobCount },
    order: { findMany: mocks.orderFindMany },
    creditLedger: { findMany: mocks.creditLedgerFindMany },
    $queryRaw: mocks.queryRaw
  }
}));

import { GET } from "./route";

describe("admin operations generation analytics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-25T15:00:00Z"));
    mocks.requireSuperAdminUser.mockResolvedValue({ id: "admin" });
    mocks.visitorHeartbeatCount.mockResolvedValue(2);
    mocks.generateJobCount.mockResolvedValue(0);
    mocks.queryRaw.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("excludes the previous Shanghai calendar day from today's hourly distribution", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        id: "previous-day-order",
        userId: "user-previous",
        paidAt: new Date("2026-10-24T15:30:00Z"),
        completedAt: null,
        status: OrderStatus.paid,
        creditCaptured: 0
      },
      {
        id: "today-order",
        userId: "user-today",
        paidAt: new Date("2026-10-24T16:30:00Z"),
        completedAt: null,
        status: OrderStatus.paid,
        creditCaptured: 0
      }
    ]);
    mocks.creditLedgerFindMany.mockResolvedValue([]);
    mocks.queryRaw.mockResolvedValue([
      { visitorId: "previous-visitor", userId: null, occurredAt: new Date("2026-10-24T15:30:00Z") },
      { visitorId: "today-visitor", userId: null, occurredAt: new Date("2026-10-24T16:30:00Z") }
    ]);

    const response = await GET();
    const data = await response.json();

    expect(data.usersByWindow.twentyFourHours).toBe(2);
    expect(data.generationUsers24h).toBe(2);
    expect(data.hourly[23]).toMatchObject({ users: 0, generationBatches: 0 });
    expect(data.hourly[0]).toMatchObject({ users: 1, generationBatches: 1 });
  });

  it("keeps cleaned generation batches and images in today's report", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        id: "cleaned-order",
        userId: "user-1",
        paidAt: new Date("2026-10-25T08:00:00Z"),
        completedAt: new Date("2026-10-25T08:05:00Z"),
        status: OrderStatus.completed,
        creditCaptured: 20
      },
      {
        id: "cancelled-order",
        userId: "user-2",
        paidAt: new Date("2026-10-25T09:00:00Z"),
        completedAt: null,
        status: OrderStatus.paid,
        creditCaptured: 0
      }
    ]);
    mocks.creditLedgerFindMany.mockResolvedValue([]);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.generationUsers24h).toBe(2);
    expect(data.hourly[16]).toMatchObject({ generationBatches: 1, generatedImages: 5 });
    expect(data.hourly[17]).toMatchObject({ generationBatches: 1, generatedImages: 0 });
  });

  it("fills only the missing image events for orders spanning the ledger rollout", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        id: "transition-order",
        userId: "user-1",
        paidAt: new Date("2026-10-25T10:00:00Z"),
        completedAt: new Date("2026-10-25T10:10:00Z"),
        status: OrderStatus.completed,
        creditCaptured: 0
      }
    ]);
    mocks.creditLedgerFindMany.mockResolvedValue([
      {
        orderId: "transition-order",
        createdAt: new Date("2026-10-25T10:09:00Z")
      }
    ]);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.hourly[18]).toMatchObject({ generationBatches: 1, generatedImages: 5 });
  });

  it("counts persistent image capture events without double-counting completed orders", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        id: "live-order",
        userId: "user-1",
        paidAt: new Date("2026-10-25T10:00:00Z"),
        completedAt: new Date("2026-10-25T10:10:00Z"),
        status: OrderStatus.completed,
        creditCaptured: 20
      }
    ]);
    mocks.creditLedgerFindMany.mockResolvedValue(Array.from({ length: 5 }, (_, index) => ({
      orderId: "live-order",
      createdAt: new Date(`2026-10-25T10:0${index + 1}:00Z`)
    })));

    const response = await GET();
    const data = await response.json();

    expect(data.hourly[18]).toMatchObject({ generationBatches: 1, generatedImages: 5 });
    expect(data.timeZones[3]).toMatchObject({ generationBatches: 1, generatedImages: 5 });
  });
});
