import { useTranslation } from "react-i18next";
import type { NavItem } from "./navConfig";

const NAVIGATION_KEYS: Record<string, { label: string; hint?: string }> = {
  "/": { label: "navigation.home" },
  "/dashboard": { label: "navigation.dashboard", hint: "navigation.hints.dashboard" },
  "/projects": { label: "navigation.projects", hint: "navigation.hints.projects" },
  "/contractors": { label: "navigation.contractors", hint: "navigation.hints.contractors" },
  "/contractors/me/passport": {
    label: "navigation.contractorPassport",
    hint: "navigation.hints.contractorPassport",
  },
  "/passports": { label: "navigation.projectHistory", hint: "navigation.hints.projectHistory" },
};

export function useTranslatedNav() {
  const { t } = useTranslation();

  function translateItem(item: NavItem): NavItem {
    const keys = NAVIGATION_KEYS[item.to];
    return {
      ...item,
      label: keys ? t(keys.label, { defaultValue: item.label }) : item.label,
      hint: keys?.hint ? t(keys.hint, { defaultValue: item.hint }) : item.hint,
    };
  }

  function translateItems(items: NavItem[]): NavItem[] {
    return items.map(translateItem);
  }

  return { translateItem, translateItems };
}
