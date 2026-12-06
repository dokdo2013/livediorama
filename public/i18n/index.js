import { en } from "./en.js";
import { ko } from "./ko.js";

const DICTS = { en, ko };
const STORAGE_KEY = "livediorama.lang";

function detectInitialLang() {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get("lang") || "").toLowerCase();
    if (q === "ko" || q === "en") return q;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "ko" || saved === "en") return saved;
    } catch {
      // ignore storage errors
    }
  }
  // English is the default language as requested
  return "en";
}

let currentLang = detectInitialLang();
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  if (lang !== "en" && lang !== "ko") return;
  if (lang === currentLang) return;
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
    const url = new URL(window.location.href);
    if (lang === "en") {
      url.searchParams.delete("lang");
    } else {
      url.searchParams.set("lang", lang);
    }
    window.history.replaceState({}, "", url.toString());
  }
  for (const fn of listeners) fn(lang);
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, vars = null) {
  const dict = DICTS[currentLang] || DICTS.en;
  let str = dict[key] ?? DICTS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function pickLocale(enText, koText) {
  return currentLang === "ko" ? koText || enText : enText || koText;
}

export function shipCategoryKey(aisType) {
  const n = Number(aisType) || 0;
  if (n >= 70 && n <= 79) return "cargo";
  if (n >= 80 && n <= 89) return "tanker";
  if (n >= 60 && n <= 69) return "passenger";
  if (n === 31 || n === 32 || (n >= 50 && n <= 59)) return "tug";
  if (n === 30) return "fishing";
  if (n === 36 || n === 37) return "pleasure";
  return "other";
}

export function shipCategoryLabel(aisType) {
  const cat = shipCategoryKey(aisType);
  const map = {
    cargo: "typeCargo",
    tanker: "typeTanker",
    passenger: "typePassenger",
    tug: "typeTug",
    fishing: "typeFishing",
    pleasure: "typePleasure",
    other: "typeOther",
  };
  return t(map[cat] || "typeOther");
}

export function navStatusLabel(code) {
  switch (Number(code)) {
    case 0:
      return t("navUnderway");
    case 1:
      return t("navAnchored");
    case 3:
    case 4:
      return t("navRestricted");
    case 5:
      return t("navMoored");
    case 7:
      return t("navFishing");
    default:
      return t("navUnknown");
  }
}
