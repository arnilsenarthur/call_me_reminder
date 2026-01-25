"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import enUS from "./en_us";
import ptBR from "./pt_br";
import esES from "./es_es";

const STORAGE_KEY = "cmr_lang";

export type LanguageCode = "en_us" | "pt_br" | "es_es";
export type TranslationKey = keyof typeof enUS;

const dictionaries = {
  en_us: enUS,
  pt_br: ptBR,
  es_es: esES,
} as const satisfies Record<LanguageCode, Record<TranslationKey, string>>;

function getPreferredLanguage(): LanguageCode {
  if (typeof window === "undefined") return "en_us";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "en_us" || stored === "pt_br" || stored === "es_es") return stored;
  const raw = typeof navigator !== "undefined" ? navigator.language : "";
  const lc = raw.toLowerCase();
  if (lc.startsWith("pt")) return "pt_br";
  if (lc.startsWith("es")) return "es_es";
  return "en_us";
}

function normalizeHtmlLang(code: LanguageCode): string {
  if (code === "pt_br") return "pt-BR";
  if (code === "es_es") return "es-ES";
  return "en-US";
}

function flagUrlFromLanguageCode(code: LanguageCode): string {
  const cc = code === "en_us" ? "us" : code === "pt_br" ? "br" : "es";
  return `https://flagcdn.com/20x15/${cc}.png`;
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k) => {
    const v = vars[k];
    return v === undefined || v === null ? m : String(v);
  });
}

type I18nContextValue = {
  language: LanguageCode;
  setLanguage: (next: LanguageCode) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  languageOptions: Array<{ value: LanguageCode; label: ReactNode; flagSrc?: string }>;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => getPreferredLanguage());

  const setLanguage = useCallback((next: LanguageCode) => {
    setLanguageState(next);
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = normalizeHtmlLang(language);
  }, [language]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const dict = dictionaries[language] ?? dictionaries.en_us;
      const template = dict[key] ?? dictionaries.en_us[key] ?? String(key);
      return interpolate(template, vars);
    },
    [language],
  );

  const languageOptions = useMemo(
    () => [
      {
        value: "en_us" as const,
        flagSrc: flagUrlFromLanguageCode("en_us"),
        label: (
          <span>
            <img className="ui-flag-img ui-flag-img-option" src={flagUrlFromLanguageCode("en_us")} alt="US" width={20} height={15} loading="lazy" decoding="async" />{" "}
            {dictionaries.en_us.language_name}
          </span>
        ),
      },
      {
        value: "pt_br" as const,
        flagSrc: flagUrlFromLanguageCode("pt_br"),
        label: (
          <span>
            <img className="ui-flag-img ui-flag-img-option" src={flagUrlFromLanguageCode("pt_br")} alt="BR" width={20} height={15} loading="lazy" decoding="async" />{" "}
            {dictionaries.pt_br.language_name}
          </span>
        ),
      },
      {
        value: "es_es" as const,
        flagSrc: flagUrlFromLanguageCode("es_es"),
        label: (
          <span>
            <img className="ui-flag-img ui-flag-img-option" src={flagUrlFromLanguageCode("es_es")} alt="ES" width={20} height={15} loading="lazy" decoding="async" />{" "}
            {dictionaries.es_es.language_name}
          </span>
        ),
      },
    ],
    [],
  );

  const value = useMemo<I18nContextValue>(() => ({ language, setLanguage, t, languageOptions }), [language, languageOptions, setLanguage, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
