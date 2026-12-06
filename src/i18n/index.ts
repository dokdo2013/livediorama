import { en, type MessageKey } from "./en";
import { ko } from "./ko";
import type { Locale, ShipCategory } from "../types/diorama";

export type { MessageKey };

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, ko };
const STORAGE_KEY = "livediorama.lang";

function detectInitialLang(): Locale {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get("lang") ?? "").toLowerCase();
    if (q === "ko" || q === "en") return q;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "ko" || saved === "en") return saved;
    } catch {
      // ignore storage errors
    }
  }
  return "en";
}

let currentLang: Locale = detectInitialLang();
const listeners = new Set<(lang: Locale) => void>();

export function getLang(): Locale {
  return currentLang;
}

export function setLang(lang: Locale): void {
  if (lang !== "en" && lang !== "ko") return;
  currentLang = lang;
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    try {
      const url = new URL(window.location.href);
      if (lang === "en") {
        url.searchParams.delete("lang");
      } else {
        url.searchParams.set("lang", lang);
      }
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore in non-http contexts
    }
  }
  for (const fn of listeners) fn(lang);
}

export function onLangChange(fn: (lang: Locale) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function t(
  key: MessageKey,
  vars: Record<string, string | number> | null = null,
  locale: Locale = currentLang
): string {
  const dict = DICTS[locale] ?? DICTS.en;
  let str: string = dict[key] ?? DICTS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function pickLocale(enText: string, koText: string, locale: Locale = currentLang): string {
  return locale === "ko" ? koText || enText : enText || koText;
}

export function shipCategoryKey(aisType: number | undefined): ShipCategory {
  const n = Number(aisType) || 0;
  if (n >= 70 && n <= 79) return "cargo";
  if (n >= 80 && n <= 89) return "tanker";
  if (n >= 60 && n <= 69) return "passenger";
  if (n === 31 || n === 32 || (n >= 50 && n <= 59)) return "tug";
  if (n === 30) return "fishing";
  if (n === 36 || n === 37) return "pleasure";
  return "other";
}

const CATEGORY_TO_KEY: Record<ShipCategory, MessageKey> = {
  cargo: "typeCargo",
  tanker: "typeTanker",
  passenger: "typePassenger",
  tug: "typeTug",
  fishing: "typeFishing",
  pleasure: "typePleasure",
  other: "typeOther",
};

export function shipCategoryLabel(aisType: number | undefined, locale: Locale = currentLang): string {
  const cat = shipCategoryKey(aisType);
  return t(CATEGORY_TO_KEY[cat], null, locale);
}

export function navStatusLabel(code: number | null | undefined, locale: Locale = currentLang): string {
  switch (Number(code)) {
    case 0:
      return t("navUnderway", null, locale);
    case 1:
      return t("navAnchored", null, locale);
    case 3:
    case 4:
      return t("navRestricted", null, locale);
    case 5:
      return t("navMoored", null, locale);
    case 7:
      return t("navFishing", null, locale);
    default:
      return t("navUnknown", null, locale);
  }
}
