import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "sw", label: "Kiswahili" },
] as const;

export function LanguageSelector() {
  const { i18n, t } = useTranslation();

  return (
    <div className="flex items-center gap-2">
      <Globe className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true" />
      <label htmlFor="language-select" className="sr-only">
        {t("common.selectLanguage")}
      </label>
      <select
        id="language-select"
        value={i18n.language ?? "en"}
        onChange={(event) => i18n.changeLanguage(event.target.value)}
        className="h-8 rounded-md border border-stone-300 bg-white px-2 pr-6 text-sm text-stone-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
      >
        {LANGUAGES.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label}
          </option>
        ))}
      </select>
    </div>
  );
}
