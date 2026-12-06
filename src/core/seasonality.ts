import type { SeasonId, SeasonPreference } from "../types/diorama";

const STORAGE_KEY = "livediorama.seasonPreference";

export interface SeasonState {
  active: SeasonId;
  preference: SeasonPreference;
  isFestive: boolean;
  snowDensity: number;
  lightWarmth: number;
}

/**
 * Determines the automatic calendar season.
 * Christmas / Winter Holiday season activates from December 1 through December 28.
 */
export function detectActiveSeason(date: Date = new Date()): SeasonId {
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();
  if (month === 12 && day >= 1 && day <= 28) {
    return "christmas";
  }
  return "none";
}

export function resolveSeasonState(
  preference: SeasonPreference,
  date: Date = new Date()
): SeasonState {
  const active: SeasonId =
    preference === "auto" ? detectActiveSeason(date) : preference;
  const isFestive = active === "christmas";
  return {
    active,
    preference,
    isFestive,
    snowDensity: isFestive ? 1 : 0,
    lightWarmth: isFestive ? 1 : 0,
  };
}

export function loadInitialSeasonPreference(): SeasonPreference {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("season");
    if (q === "christmas" || q === "none" || q === "auto") {
      return q;
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "christmas" || saved === "none" || saved === "auto") {
        return saved;
      }
    } catch {
      // ignore storage restrictions
    }
  }
  return "auto";
}

export function saveSeasonPreference(pref: SeasonPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

export function cycleSeasonPreference(
  current: SeasonPreference,
  active: SeasonId
): SeasonPreference {
  // Simple two-state feel when user clicks the seasonal toggle:
  // if festive is currently visible, turn it off; otherwise turn Christmas on.
  if (active === "christmas") return "none";
  return current === "none" ? "christmas" : "christmas";
}
