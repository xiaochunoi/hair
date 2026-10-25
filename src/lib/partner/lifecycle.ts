import type { PartnerStatus, Prisma } from "@prisma/client";

export type PartnerEffectiveStatus = "pending" | "active" | "paused" | "expired" | "terminated";

type PartnerSchedule = {
  status: PartnerStatus;
  startsAt: Date;
  endsAt: Date | null;
};

export function getPartnerEffectiveStatus(partner: PartnerSchedule, now = new Date()): PartnerEffectiveStatus {
  if (partner.status === "terminated") return "terminated";
  if (partner.startsAt > now) return "pending";
  if (partner.endsAt && partner.endsAt <= now) return "expired";
  if (partner.status === "paused") return "paused";
  return "active";
}

export function isPartnerCooperationActive(partner: PartnerSchedule, now = new Date()) {
  return getPartnerEffectiveStatus(partner, now) === "active";
}

export function activePartnerWhere(now = new Date()): Prisma.PartnerWhereInput {
  return {
    status: "active",
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }]
  };
}

export function validatePartnerSchedule(startsAt: Date, endsAt: Date | null) {
  if (Number.isNaN(startsAt.getTime())) throw new Error("合作开始时间无效");
  if (endsAt && Number.isNaN(endsAt.getTime())) throw new Error("合作到期时间无效");
  if (endsAt && endsAt <= startsAt) throw new Error("合作到期时间必须晚于开始时间");
  return { startsAt, endsAt };
}

export function parsePartnerDate(value: unknown, fieldName: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`请填写${fieldName}`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${fieldName}无效`);
  return date;
}

export function parseOptionalPartnerDate(value: unknown, fieldName: string) {
  if (value === null || value === "") return null;
  return parsePartnerDate(value, fieldName);
}

export function effectiveStatusLabel(status: PartnerEffectiveStatus) {
  return status === "pending" ? "待开始" : status === "active" ? "合作中" : status === "paused" ? "已暂停" : status === "expired" ? "已到期" : "已终止";
}
