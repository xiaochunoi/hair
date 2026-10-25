const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type ExportRange = {
  startLabel: string;
  endLabel: string;
  start: Date;
  endExclusive: Date;
  days: number;
};

export function parseExportRange(startValue: string | null, endValue: string | null, now = new Date()): ExportRange {
  const defaultEnd = formatShanghaiDate(now);
  const defaultStart = formatShanghaiDate(new Date(parseShanghaiDate(defaultEnd).getTime() - 29 * DAY_MS));
  const startLabel = startValue || defaultStart;
  const endLabel = endValue || defaultEnd;

  if (!DATE_PATTERN.test(startLabel) || !DATE_PATTERN.test(endLabel)) throw new ExportRangeError("日期格式必须为 YYYY-MM-DD。");
  const start = parseShanghaiDate(startLabel);
  const endStart = parseShanghaiDate(endLabel);
  if (Number.isNaN(start.getTime()) || Number.isNaN(endStart.getTime())) throw new ExportRangeError("请选择有效的日期范围。");
  if (start > endStart) throw new ExportRangeError("开始日期不能晚于结束日期。");
  const days = Math.round((endStart.getTime() - start.getTime()) / DAY_MS) + 1;
  if (days > MAX_RANGE_DAYS) throw new ExportRangeError(`单次最多导出 ${MAX_RANGE_DAYS} 天数据。`);

  return {
    startLabel,
    endLabel,
    start,
    endExclusive: new Date(endStart.getTime() + DAY_MS),
    days
  };
}

export function formatShanghaiDate(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(value);
}

export function formatShanghaiDateTime(value: Date | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(value);
}

export function enumerateDates(range: ExportRange) {
  return Array.from({ length: range.days }, (_, index) => formatShanghaiDate(new Date(range.start.getTime() + index * DAY_MS)));
}

function parseShanghaiDate(value: string) {
  return new Date(`${value}T00:00:00.000+08:00`);
}

export class ExportRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportRangeError";
  }
}
