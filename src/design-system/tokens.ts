import type { ThemeName } from "../types/diorama";

export interface ThemeColorTokens {
  surfacePanel: string;
  surfaceSunken: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentOn: string;
  accentSoft: string;
  statusLive: string;
  statusLiveSoft: string;
  statusReplay: string;
  statusReplaySoft: string;
  statusDanger: string;
  statusDangerSoft: string;
  focusRing: string;
  scrim: string;
  scrollbarThumb: string;
  scrollbarTrack: string;
}

export const THEME_TOKENS: Record<ThemeName, ThemeColorTokens> = {
  day: {
    surfacePanel: "#FBF8F1",
    surfaceSunken: "#F0EBE0",
    borderSubtle: "#C9BFAE",
    borderStrong: "#8C8270",
    textPrimary: "#1B2633",
    textSecondary: "#4A5866",
    textTertiary: "#5F6B78",
    accent: "#0B6E87",
    accentOn: "#FFFFFF",
    accentSoft: "#DCEEF2",
    statusLive: "#0F7A4F",
    statusLiveSoft: "#DDF3E8",
    statusReplay: "#9A5A06",
    statusReplaySoft: "#FBEBD3",
    statusDanger: "#B4352B",
    statusDangerSoft: "#FCE8E6",
    focusRing: "#0B6E87",
    scrim: "rgba(8, 18, 28, 0.45)",
    scrollbarThumb: "#B9AE99",
    scrollbarTrack: "#F0EBE0",
  },
  dusk: {
    surfacePanel: "#27232E",
    surfaceSunken: "#332D3B",
    borderSubtle: "#5A5062",
    borderStrong: "#8A7E92",
    textPrimary: "#F6EDE3",
    textSecondary: "#D3C6B9",
    textTertiary: "#B0A396",
    accent: "#7CCDE0",
    accentOn: "#0F2229",
    accentSoft: "#2E4450",
    statusLive: "#6EDBA6",
    statusLiveSoft: "#1F3A30",
    statusReplay: "#F4BD62",
    statusReplaySoft: "#433524",
    statusDanger: "#FF9B85",
    statusDangerSoft: "#472524",
    focusRing: "#7CCDE0",
    scrim: "rgba(12, 10, 18, 0.56)",
    scrollbarThumb: "#6B5E75",
    scrollbarTrack: "#332D3B",
  },
  night: {
    surfacePanel: "#0E1826",
    surfaceSunken: "#16233A",
    borderSubtle: "#34496A",
    borderStrong: "#5B7396",
    textPrimary: "#E6EFF8",
    textSecondary: "#A9BDD1",
    textTertiary: "#8A9FB5",
    accent: "#5CC8F0",
    accentOn: "#06202C",
    accentSoft: "#12344A",
    statusLive: "#4ADE9B",
    statusLiveSoft: "#0F3A2C",
    statusReplay: "#F5B94A",
    statusReplaySoft: "#3A2E14",
    statusDanger: "#FF8A7A",
    statusDangerSoft: "#431E22",
    focusRing: "#5CC8F0",
    scrim: "rgba(4, 10, 18, 0.62)",
    scrollbarThumb: "#3F577A",
    scrollbarTrack: "#16233A",
  },
};

export interface MapPaletteHex {
  seaDeep: string;
  seaMid: string;
  seaShallow: string;
  land: string;
  landStroke: string;
  portYard: string;
  industrial: string;
  park: string;
  pier: string;
  breakwater: string;
  roadMajor: string;
  roadMinor: string;
  roadCasing: string;
  rail: string;
  bridgeDeck: string;
  bridgeTower: string;
  building: string;
  buildingRoof: string;
  buildingShadow: string;
  crane: string;
  labelText: string;
  labelHalo: string;
}

export const MAP_PALETTE_HEX: Record<ThemeName, MapPaletteHex> = {
  day: {
    seaDeep: "#79AEC2",
    seaMid: "#8EC0D1",
    seaShallow: "#A8D3DF",
    land: "#EAE2D1",
    landStroke: "#B9AE99",
    // Container-terminal paving is grey concrete in imagery, not cream: Esri World Imagery reads
    // SFO #9b9d95, DXB #9ea499 and the Busan aprons #9ea499-#a4a799, so the yard slab sits well below
    // the land colour instead of a hair under it (2026-12-07 Hamburg review: "the whole ground is one
    // cream colour, the terminals have no grey paving").
    portYard: "#A9ABA3",
    industrial: "#C0BCB0",
    park: "#BDD1A4",
    pier: "#B4B2AA",
    breakwater: "#9DA4AA",
    // Roads are darker than the ground, not lighter. The land is #EAE2D1 (luminance 227) and roadMajor
    // was #F6F0E2 (240) - 13 levels ABOVE the ground it sits on, so a street read as open space and no
    // grid was visible: the GCT review counted "zero east-west cross streets ... each strip between
    // avenues reads as one long building mass" even after the missing OSM roads were merged and stitched
    // (#421/#422). Manhattan's carriageway is a clear step UNDER the pale blocks, so the asphalt moves
    // below the land tone and the casing stays as its edge.
    // Clearly darker than the ROOFS, not just the ground. The first cut (#CFC6B6, luminance 199) sat
    // level with buildingRoof (#C6BBA7, 188) and the review measured the result as worse than before:
    // "the new asphalt is almost the same tone as the building roofs, so the streets look like dark gaps
    // between buildings rather than roads ... prod's light corridors actually read more clearly as a
    // grid". #B8AE9C is 13 under the roofs and 51 under the land, so a carriageway separates from both
    // surfaces it touches.
    roadMajor: "#B8AE9C",
    roadMinor: "#C4BAA6",
    roadCasing: "#B8B0A1",
    rail: "#7C7A74",
    bridgeDeck: "#EBE6DC",
    bridgeTower: "#FFFFFF",
    building: "#D9CFBE",
    buildingRoof: "#C6BBA7",
    buildingShadow: "#A99E8B",
    crane: "#D9534F",
    labelText: "#293847",
    labelHalo: "#F7F4EC",
  },
  dusk: {
    seaDeep: "#3A5A78",
    seaMid: "#4C6C8A",
    seaShallow: "#698299",
    land: "#7C7168",
    landStroke: "#5B514A",
    portYard: "#6E6865",
    industrial: "#736B66",
    park: "#586954",
    pier: "#6A6665",
    breakwater: "#535963",
    roadMajor: "#B89C80",
    roadMinor: "#8A7D72",
    roadCasing: "#564E48",
    rail: "#585452",
    bridgeDeck: "#9A8D82",
    bridgeTower: "#F2D6B3",
    building: "#6E6560",
    buildingRoof: "#5E5754",
    buildingShadow: "#403A38",
    crane: "#D4604A",
    labelText: "#F3ECE0",
    labelHalo: "#232D3D",
  },
  night: {
    seaDeep: "#0D1C2E",
    seaMid: "#13273E",
    seaShallow: "#1A3552",
    land: "#1C2635",
    landStroke: "#2C3C52",
    portYard: "#212D3F",
    industrial: "#1E2939",
    park: "#182C2B",
    pier: "#263447",
    breakwater: "#2B394D",
    roadMajor: "#465061",
    roadMinor: "#2D394B",
    roadCasing: "#141C28",
    rail: "#394659",
    bridgeDeck: "#33445A",
    bridgeTower: "#8AB4D6",
    building: "#263347",
    buildingRoof: "#2D3C52",
    buildingShadow: "#0B121C",
    crane: "#E06B58",
    labelText: "#DCE9F5",
    labelHalo: "#0B1523",
  },
};

export interface TypeScaleEntry {
  token: string;
  sizePx: number;
  lineHeightPx: number;
  weight: string;
  family: "ui" | "mono";
  usage: string;
}

export const TYPOGRAPHY_SCALE: readonly TypeScaleEntry[] = [
  { token: "label-sm", sizePx: 11, lineHeightPx: 14, weight: "500", family: "ui", usage: "Stat labels, timestamps, status badges" },
  { token: "body-sm", sizePx: 12, lineHeightPx: 18, weight: "400", family: "ui", usage: "Activity log rows, card metadata" },
  { token: "body", sizePx: 13, lineHeightPx: 20, weight: "400 / 500", family: "ui", usage: "Buttons, controls, modal copy" },
  { token: "title", sizePx: 15, lineHeightPx: 20, weight: "600", family: "ui", usage: "Vessel card title, modal headings" },
  { token: "headline", sizePx: 20, lineHeightPx: 26, weight: "600", family: "ui", usage: "Active harbor scene title" },
  { token: "stat", sizePx: 20, lineHeightPx: 24, weight: "500", family: "mono", usage: "Vessel telemetry KPI figures" },
  { token: "display", sizePx: 32, lineHeightPx: 38, weight: "500", family: "mono", usage: "Monitor (TV Mode) clock & title" },
];

export const SPACE_TOKENS = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 24,
  6: 32,
} as const;

export const RADIUS_TOKENS = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export const CONTRAST_VERIFICATION: ReadonlyArray<{
  token: keyof ThemeColorTokens;
  label: string;
  dayRatio: string;
  duskRatio: string;
  nightRatio: string;
}> = [
  { token: "textPrimary", label: "text.primary on surface.panel", dayRatio: "14.4:1 (AAA)", duskRatio: "13.3:1 (AAA)", nightRatio: "15.4:1 (AAA)" },
  { token: "textSecondary", label: "text.secondary on surface.panel", dayRatio: "6.9:1 (AA+)", duskRatio: "9.2:1 (AAA)", nightRatio: "9.3:1 (AAA)" },
  { token: "textTertiary", label: "text.tertiary on surface.panel", dayRatio: "5.1:1 (AA)", duskRatio: "6.2:1 (AA+)", nightRatio: "6.6:1 (AA+)" },
  { token: "accent", label: "accent on surface.panel", dayRatio: "5.5:1 (AA)", duskRatio: "8.5:1 (AAA)", nightRatio: "9.3:1 (AAA)" },
  { token: "accentOn", label: "accent.on on accent", dayRatio: "5.84:1 (AA)", duskRatio: "9.11:1 (AAA)", nightRatio: "8.77:1 (AAA)" },
  { token: "borderStrong", label: "border.strong on surface.panel", dayRatio: "3.57:1 (UI AA)", duskRatio: "4.01:1 (UI AA)", nightRatio: "3.68:1 (UI AA)" },
  { token: "statusLive", label: "status.live on status.live.soft", dayRatio: "4.61:1 (AA)", duskRatio: "7.8:1 (AAA)", nightRatio: "8.4:1 (AAA)" },
  { token: "statusReplay", label: "status.replay on status.replay.soft", dayRatio: "4.67:1 (AA)", duskRatio: "7.3:1 (AAA)", nightRatio: "7.9:1 (AAA)" },
];
