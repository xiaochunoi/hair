const businessHourFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", hourCycle: "h23" });

export function getBusinessHour(date: Date) {
  return Number(businessHourFormatter.format(date));
}
