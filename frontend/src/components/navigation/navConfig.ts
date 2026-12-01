import type { LucideIcon } from "lucide-react";
import {
  Building2,
  Briefcase,
  ContactRound,
  FolderKanban,
  Home,
  LayoutDashboard,
  Users,
} from "lucide-react";
import { useMemo } from "react";
import type { Role } from "../../types/roles";

export type NavItem = {
  to: string;
  label: string;
  hint: string;
  roles?: readonly Role[];
  icon: LucideIcon;
};

export const APP_NAV: NavItem[] = [
  { to: "/", label: "Home", hint: "Public landing page", icon: Home },
  { to: "/dashboard", label: "Dashboard", hint: "Workspace overview", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", hint: "Project records", roles: ["CONTRACTOR", "CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER"], icon: Building2 },
  { to: "/contractors", label: "Find a Contractor", hint: "Search by contractor name or CRB Registration Number", roles: ["CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER"], icon: Users },
  { to: "/contractors/me/passport", label: "Contractor Passport", hint: "Your recorded identity and history", roles: ["CONTRACTOR"], icon: ContactRound },
  { to: "/contractor/workspace", label: "Contractor Workspace", hint: "Private contractor area", roles: ["CONTRACTOR", "ADMIN"], icon: Briefcase },
  { to: "/passports", label: "Project History", hint: "Project evidence history", roles: ["CONTRACTOR", "CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER"], icon: FolderKanban },
];

export const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/contractors": "Find a Contractor",
  "/contractors/me/passport": "My Contractor Passport",
  "/projects": "Projects",
  "/projects/new": "Create Project",
  "/milestones": "Milestones",
  "/evidence": "Evidence",
  "/verification": "Verification",
  "/passports": "Project Passports",
  "/disputes": "Disputes",
  "/corrections": "Corrections",
  "/variations": "Variations",
  "/audit": "Audit trail",
  "/settings": "Settings",
  "/forbidden": "Access denied",
};

export const PAGE_TITLE_KEYS: Record<string, string> = {
  "/dashboard": "nav.dashboard",
  "/contractors": "nav.contractors",
  "/contractors/me/passport": "nav.contractorPassport",
  "/projects": "nav.projects",
  "/projects/new": "nav.createProject",
  "/milestones": "nav.milestones",
  "/evidence": "nav.evidence",
  "/verification": "nav.verification",
  "/passports": "nav.passports",
  "/disputes": "nav.disputes",
  "/corrections": "nav.corrections",
  "/variations": "nav.variations",
  "/audit": "nav.audit",
  "/settings": "nav.settings",
  "/forbidden": "nav.forbidden",
};

export function visibleNavItems(role: Role | undefined): NavItem[] {
  if (!role) {
    return [];
  }
  return APP_NAV.filter((item) => !item.roles || item.roles.includes(role)).map((item) => {
    if (item.to === "/passports" && role === "CONTRACTOR") {
      return { ...item, label: "Project History", hint: "Project records assigned to you" };
    }
    return item;
  });
}

export function pageTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) {
    return PAGE_TITLES[pathname];
  }
  const match = Object.keys(PAGE_TITLES).find((key) => pathname.startsWith(`${key}/`));
  return match ? PAGE_TITLES[match] : "common.appName";
}

export function pageTitleKey(pathname: string): string {
  if (PAGE_TITLE_KEYS[pathname]) {
    return PAGE_TITLE_KEYS[pathname];
  }
  const match = Object.keys(PAGE_TITLE_KEYS).find((key) => pathname.startsWith(`${key}/`));
  return match ? PAGE_TITLE_KEYS[match] : "common.appName";
}

export function usePageTitle(pathname: string): string {
  return useMemo(() => pageTitle(pathname), [pathname]);
}
