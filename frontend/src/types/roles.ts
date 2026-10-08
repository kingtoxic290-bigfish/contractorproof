import type { TFunction } from "i18next";

export const ROLES = [
  "CONTRACTOR",
  "CLIENT",
  "CONSULTANT_ENGINEER",
  "PROCUREMENT_OFFICER",
  "AUDITOR",
  "ADMIN",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  CONTRACTOR: "roles.CONTRACTOR",
  CLIENT: "roles.CLIENT",
  CONSULTANT_ENGINEER: "roles.CONSULTANT_ENGINEER",
  PROCUREMENT_OFFICER: "roles.PROCUREMENT_OFFICER",
  AUDITOR: "roles.AUDITOR",
  ADMIN: "roles.ADMIN",
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function roleLabel(role: Role, t: TFunction): string {
  return t(ROLE_LABELS[role]);
}
