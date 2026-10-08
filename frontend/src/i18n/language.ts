export const SUPPORTED_LANGUAGES = ["en", "sw"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export function resolveLanguage(
  savedLanguage: string | null | undefined,
  browserLanguage: string | null | undefined,
): SupportedLanguage {
  if (savedLanguage === "en" || savedLanguage === "sw") {
    return savedLanguage;
  }
  if (browserLanguage?.toLowerCase().startsWith("sw")) {
    return "sw";
  }
  return "en";
}

export type LanguageStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type BrowserLanguages = {
  languages?: readonly string[] | null;
  language?: string | null;
};

/** Reads controlled environment inputs, resolves one supported language, and normalizes saved storage. */
export function resolveInitialLanguage(
  storage: LanguageStorage | null | undefined,
  browser: BrowserLanguages | null | undefined,
): SupportedLanguage {
  let savedLanguage: string | null = null;
  try {
    savedLanguage = storage?.getItem("contractorproof-language") ?? null;
  } catch {
    savedLanguage = null;
  }

  const browserLanguage = browser?.languages?.[0] || browser?.language || undefined;
  const resolved = resolveLanguage(savedLanguage, browserLanguage);
  try {
    storage?.setItem("contractorproof-language", resolved);
  } catch {
    // The active language can still resolve if browser storage is unavailable.
  }
  return resolved;
}