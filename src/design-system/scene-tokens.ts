import { THEME_TOKENS } from "./tokens";
import type { ThemeName } from "../types/diorama";

/**
 * Design tokens for everything drawn inside the diorama canvas (as opposed to
 * the DOM HUD). Three tiers keep the scene systematic:
 *
 *  1. SCENE_LIGHTS: emitted light colors, shared by every vehicle and prop.
 *  2. sceneOverlay(): canvas-drawn UI (callouts, level tabs, toasts) resolved
 *     from the same THEME_TOKENS as the DOM HUD, so both always match.
 *  3. Paint that describes the real world (operator liveries, region packs,
 *     model material slots) is data, not a token, and lives next to its data.
 */
export const SCENE_LIGHTS = {
  headlight: "#FFF1CF",
  taillight: "#FF3B30",
  cabinWarm: "#FFD68C",
  streetLamp: "#FFD696",
  floodlight: "#FFCE80",
  obstruction: "#FF3C32",
  navPort: "#FF4646",
  navStarboard: "#3CEB78",
  navWhite: "#FFF8D2",
  strobe: "#FFFFFF",
  landing: "#FFF8E1",
} as const;

export type SceneLightName = keyof typeof SCENE_LIGHTS;

/** How lights behave, in one place: sizes in meters, reach of beams, when lamps come on. */
export const SCENE_LIGHT_RULES = {
  /** Lamps switch on between these darkness levels (palette.night), fading in. */
  lampsOnFrom: 0.22,
  lampsFullAt: 0.5,
  headlampRadiusM: 0.55,
  taillampRadiusM: 0.42,
  roadBeamLengthM: 24,
  roadBeamWidthM: 11,
  railBeamLengthM: 60,
  landingBeamLengthM: 110,
  /** Beams are skipped below this zoom (they would be sub-pixel smears). */
  beamMinZoom: 0.3,
} as const;

export const SCENE_TYPE = {
  title: '600 12px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif',
  detail: '400 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif',
} as const;

export function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function sceneTheme(night: number, dusk = 0): ThemeName {
  if (night > 0.55) return "night";
  if (dusk > 0.35) return "dusk";
  return "day";
}

export interface SceneOverlayTokens {
  theme: ThemeName;
  panel: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentOn: string;
  accentSoft: string;
}

/** Canvas-drawn UI colors, resolved from the HUD theme tokens. */
export function sceneOverlay(night: number, dusk = 0): SceneOverlayTokens {
  const theme = sceneTheme(night, dusk);
  const t = THEME_TOKENS[theme];
  return {
    theme,
    panel: hexToRgba(t.surfacePanel, 0.96),
    border: t.borderSubtle,
    textPrimary: t.textPrimary,
    textSecondary: t.textSecondary,
    accent: t.accent,
    accentOn: t.accentOn,
    accentSoft: hexToRgba(t.accent, 0.2),
  };
}
