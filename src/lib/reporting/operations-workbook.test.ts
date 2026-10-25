import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildOperationsWorkbook } from "./operations-workbook";
import type { OperationsExportData } from "./operations-export-data";

const data: OperationsExportData = {
  report: {
    exportedAt: new Date("2026-10-25T12:00:00.000Z"),
    exportedBy: "admin@example.com",
    range: { startLabel: "2026-10-25", endLabel: "2026-10-25", start: new Date("2026-10-24T16:00:00.000Z"), endExclusive: new Date("2026-10-25T16:00:00.000Z"), days: 1 },
    timeZone: "Asia/Shanghai"
  },
  sections: { operations: true, partners: true, finance: true },
  operations: {
    snapshot: { generatedAt: new Date("2026-10-25T12:00:00.000Z"), onlineVisitors: 2, activeGenerating: 1, oneMinuteUsers: 1, thirtyMinutesUsers: 2, oneHourUsers: 2, twentyFourHourUsers: 5, generationUsers24h: 3 },
    summaries: [{ label: "今日", start: new Date("2026-10-24T16:00:00.000Z"), endExclusive: new Date("2026-10-25T16:00:00.000Z"), activeUsers: 5, newUsers: 2, generationUsers: 3, generationBatches: 4, generatedImages: 19, failedTasks: 1, rechargeOrders: 2, rechargeUsers: 2, rechargeFen: 19800, partnerGmvFen: 9900 }],
    daily: [{ date: "2026-10-25", activeUsers: 5, newUsers: 2, generationUsers: 3, generationBatches: 4, generatedImages: 19, failedTasks: 1, rechargeOrders: 2, rechargeUsers: 2, rechargeFen: 19800, partnerClicks: 10, partnerRegistrations: 4, partnerOrders: 1, partnerGmvFen: 9900 }],
    hourly: [{ hour: 0, label: "00:00–01:00", activeUsers: 1, generationUsers: 1, generationBatches: 1, generatedImages: 5, failedTasks: 0 }]
  },
  partners: {
    summary: [{ id: "partner-1", name: "=主播", platform: "抖音", contactInfo: null, userEmail: "partner@example.com", status: "合作中", startsAt: new Date("2026-10-01T00:00:00.000Z"), endsAt: null, commissionMode: "fixed", fixedCommissionFen: 1000, commissionRateBasisPts: 1000, links: 1, clicks: 10, registrations: 4, customers: 2, orders: 3, gmvFen: 29700, pendingCommissionFen: 2000, settledCommissionFen: 1000, reversedCommissionFen: 0 }],
    daily: [{ date: "2026-10-25", partnerId: "partner-1", partnerName: "=主播", platform: "抖音", clicks: 10, registrations: 4, customers: 2, orders: 3, gmvFen: 29700, commissionFen: 3000, reversedCommissionFen: 0 }]
  },
  finance: { commissions: [], settlements: [] }
};

describe("operations workbook", () => {
  it("creates all selected worksheets with numeric currency and guarded formulas", async () => {
    const buffer = await buildOperationsWorkbook(data);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "报表说明", "当前运营快照", "运营汇总", "每日趋势", "小时分布", "主播汇总", "主播每日数据", "主播佣金明细", "提现与打款明细"
    ]);
    expect(workbook.getWorksheet("运营汇总")?.getCell("J2").value).toBe(198);
    expect(workbook.getWorksheet("运营汇总")?.getCell("L2").value).toEqual(expect.objectContaining({ formula: expect.stringContaining("IFERROR") }));
    expect(workbook.getWorksheet("主播汇总")?.getCell("B2").value).toBe("'=主播");
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
  });
});
