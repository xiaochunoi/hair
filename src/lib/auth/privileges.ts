import { UserRole } from "@prisma/client";
import { normalizeEmail } from "@/lib/auth/password";

export const SUPER_ADMIN_EMAILS = new Set(["2624546145@qq.com"]);

type UserPrivilegeShape = {
  email?: string | null;
  role?: UserRole | string | null;
  unlimitedGenerations?: boolean | null;
} | null | undefined;

export function isConfiguredSuperAdminEmail(email: string | null | undefined) {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.has(normalizeEmail(email));
}

export function isSuperAdmin(user: UserPrivilegeShape) {
  if (!user) return false;
  return Boolean(user.role === UserRole.super_admin || isConfiguredSuperAdminEmail(user.email));
}

export function hasUnlimitedGenerations(user: UserPrivilegeShape) {
  if (!user) return false;
  return Boolean(user.unlimitedGenerations || isSuperAdmin(user));
}

export function privilegeDataForRegistration(email: string, isFirstUser: boolean) {
  const privileged = isFirstUser || isConfiguredSuperAdminEmail(email);
  return {
    role: privileged ? UserRole.super_admin : UserRole.user,
    unlimitedGenerations: privileged
  };
}
