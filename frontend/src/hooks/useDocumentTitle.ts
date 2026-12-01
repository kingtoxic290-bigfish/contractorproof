import { useEffect } from "react";
import { useTranslation } from "react-i18next";

export function useDocumentTitle(titleKey: string, options?: { suffix?: string }) {
  const { t, i18n } = useTranslation();
  const suffix = options?.suffix ?? t("common.tagline");

  useEffect(() => {
    const fullTitle = `${t(titleKey)} — ${suffix}`;
    document.title = fullTitle;
  }, [t, titleKey, suffix, i18n.language]);

  useEffect(() => {
    if (typeof i18n.on !== "function") {
      return;
    }
    const handleLanguageChange = () => {
      const fullTitle = `${t(titleKey)} — ${suffix}`;
      document.title = fullTitle;
    };

    i18n.on("languageChanged", handleLanguageChange);
    return () => {
      i18n.off("languageChanged", handleLanguageChange);
    };
  }, [i18n, t, titleKey, suffix]);
}

export function setDocumentTitle(title: string) {
  document.title = title;
}

export function resetDocumentTitle() {
  document.title = `MjengoSmart — Build Smarter. Deliver Better.`;
}