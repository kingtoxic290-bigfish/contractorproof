import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { pageTitleKey, usePageTitle } from "./navConfig";

/**
 * Single source of truth for the browser document title. It derives the title
 * from the current route via `navConfig` (i18n keys) so every registered route
 * has a localized title that updates on navigation and on language switching.
 *
 * A page that sets its own title via `useDocumentTitle` takes precedence:
 * RouteTitle only retitles on language change when the document title still
 * matches the route title it last set, so per-page titles are never clobbered.
 * It renders no visible UI.
 */
export function RouteTitle() {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  const title = usePageTitle(pathname);
  const suffix = t("common.tagline");
  const prevPathname = useRef("");
  const lastRouteTitle = useRef("");

  useEffect(() => {
    if (pathname === prevPathname.current) {
      return;
    }
    prevPathname.current = pathname;
    const fullTitle = `${title} — ${suffix}`;
    document.title = fullTitle;
    lastRouteTitle.current = fullTitle;
  }, [pathname, title, suffix]);

  useEffect(() => {
    if (typeof i18n.on !== "function") {
      return undefined;
    }
    const handleLanguageChange = () => {
      if (document.title !== lastRouteTitle.current) {
        return;
      }
      const fullTitle = `${t(pageTitleKey(pathname))} — ${t("common.tagline")}`;
      document.title = fullTitle;
      lastRouteTitle.current = fullTitle;
    };
    i18n.on("languageChanged", handleLanguageChange);
    return () => {
      i18n.off("languageChanged", handleLanguageChange);
    };
  }, [i18n, pathname, t]);

  return null;
}
