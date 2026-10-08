import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "./locales/en/common.json";
import sw from "./locales/sw/common.json";
import { resolveInitialLanguage, SUPPORTED_LANGUAGES } from "./language";

const LANGUAGE_STORAGE_KEY = "contractorproof-language";

const DETECTOR_OPTIONS = {
  order: ["navigator"],
  caches: ["localStorage"],
  lookupLocalStorage: LANGUAGE_STORAGE_KEY,
  fallbackLng: "en",
  supportedLngs: [...SUPPORTED_LANGUAGES],
};

const initialLanguage = resolveInitialLanguage(
  typeof localStorage === "undefined" ? undefined : localStorage,
  typeof navigator === "undefined" ? undefined : navigator,
);

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    ...DETECTOR_OPTIONS,
    detection: DETECTOR_OPTIONS,
    lng: initialLanguage,
    load: "languageOnly",
    nonExplicitSupportedLngs: false,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    resources: {
      en: { common: en },
      sw: { common: sw },
    },
    defaultNS: "common",
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

export { i18n };
