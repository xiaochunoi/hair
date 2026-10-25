const businessHourFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", hourCycle: "h23" });
const businessDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

export function getBusinessHour(date: Date) {
  return Number(businessHourFormatter.format(date));
}

export function getBusinessDayStart(date: Date) {
  const parts = Object.fromEntries(
    businessDateFormatter.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  );

  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day) - SHANGHAI_OFFSET_MS);
}
