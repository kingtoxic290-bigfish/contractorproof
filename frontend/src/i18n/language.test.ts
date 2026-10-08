import { beforeEach, describe, expect, it } from "vitest";
import { resolveInitialLanguage, resolveLanguage } from "./language";

describe("resolveLanguage", () => {
  it.each([
    ["saved sw overrides en-US", "sw", "en-US", "sw"],
    ["saved en overrides sw-TZ", "en", "sw-TZ", "en"],
    ["sw-TZ resolves to sw", null, "sw-TZ", "sw"],
    ["en-US resolves to en", null, "en-US", "en"],
    ["fr-FR falls back to en", null, "fr-FR", "en"],
    ["invalid saved fr uses sw-TZ", "fr", "sw-TZ", "sw"],
    ["invalid saved fr and de-DE resolve to en", "fr", "de-DE", "en"],
    ["missing saved and browser languages resolve to en", null, undefined, "en"],
    ["empty saved language uses sw-TZ", "", "sw-TZ", "sw"],
    ["empty saved language and de-DE resolve to en", "", "de-DE", "en"],
  ] as const)("%s", (_caseName, saved, browser, expected) => {
    expect(resolveLanguage(saved, browser)).toBe(expected);
  });
});

describe("resolveInitialLanguage browser adapter", () => {
  const key = "contractorproof-language";
  let values: Map<string, string>;
  let storage: { getItem: (name: string) => string | null; setItem: (name: string, value: string) => void };

  beforeEach(() => {
    values = new Map();
    storage = {
      getItem: (name) => values.get(name) ?? null,
      setItem: (name, value) => { values.set(name, value); },
    };
  });

  it("normalizes invalid storage to the resolved supported language", () => {
    values.set(key, "fr");

    expect(resolveInitialLanguage(storage, { languages: ["sw-TZ", "en-US"] })).toBe("sw");
    expect(values.get(key)).toBe("sw");
  });

  it("isolates saved storage and browser language between independent calls", () => {
    values.set(key, "sw");
    expect(resolveInitialLanguage(storage, { languages: ["en-US"] })).toBe("sw");

    const nextValues = new Map<string, string>();
    const nextStorage = {
      getItem: (name: string) => nextValues.get(name) ?? null,
      setItem: (name: string, value: string) => { nextValues.set(name, value); },
    };
    expect(resolveInitialLanguage(nextStorage, { languages: ["en-US"] })).toBe("en");
    expect(nextValues.get(key)).toBe("en");
  });

  it("uses the first explicitly supplied navigator language and tolerates absent language APIs", () => {
    expect(resolveInitialLanguage(storage, { languages: ["sw-TZ", "en-US"], language: "en-US" })).toBe("sw");
    values.clear();
    expect(resolveInitialLanguage(storage, {})).toBe("en");
    expect(resolveInitialLanguage(undefined, undefined)).toBe("en");
  });
});