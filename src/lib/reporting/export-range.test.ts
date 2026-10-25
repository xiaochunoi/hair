import { describe, expect, it } from "vitest";
import { ExportRangeError, parseExportRange } from "./export-range";

describe("operations export range", () => {
  it("uses Shanghai calendar days and includes the whole ending day", () => {
    const range = parseExportRange("2026-10-01", "2026-10-07");
    expect(range.start).toEqual(new Date("2026-09-30T16:00:00.000Z"));
    expect(range.endExclusive).toEqual(new Date("2026-10-07T16:00:00.000Z"));
    expect(range.days).toBe(7);
  });

  it("defaults to the latest thirty Shanghai calendar days", () => {
    const range = parseExportRange(null, null, new Date("2026-10-25T03:00:00.000Z"));
    expect(range.startLabel).toBe("2026-09-26");
    expect(range.endLabel).toBe("2026-10-25");
    expect(range.days).toBe(30);
  });

  it("rejects reversed and oversized ranges", () => {
    expect(() => parseExportRange("2026-10-08", "2026-10-07")).toThrow(ExportRangeError);
    expect(() => parseExportRange("2025-01-01", "2026-10-07")).toThrow("单次最多导出 366 天数据");
  });
});
