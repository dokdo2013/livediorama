import { MAP_PALETTE_HEX, type MapPaletteHex } from "../design-system/tokens";
import type { LightingState } from "../types/diorama";

type Rgb = [number, number, number];
type MapColorKey = keyof MapPaletteHex;

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgbCss(rgb: Rgb): string {
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function compileRgbMap(hexMap: MapPaletteHex): Record<MapColorKey, Rgb> {
  const out = {} as Record<MapColorKey, Rgb>;
  for (const key of Object.keys(hexMap) as MapColorKey[]) {
    out[key] = hexToRgb(hexMap[key]);
  }
  return out;
}

const DAY_RGB = compileRgbMap(MAP_PALETTE_HEX.day);
const DUSK_RGB = compileRgbMap(MAP_PALETTE_HEX.dusk);
const NIGHT_RGB = compileRgbMap(MAP_PALETTE_HEX.night);

export interface ResolvedMapPalette extends MapPaletteHex {
  night: number;
  dusk: number;
}

export function resolvePalette(lighting: Pick<LightingState, "night" | "dusk">): ResolvedMapPalette {
  const { night = 0, dusk = 0 } = lighting;
  const out = { night, dusk } as ResolvedMapPalette;
  for (const key of Object.keys(DAY_RGB) as MapColorKey[]) {
    let rgb = mixRgb(DAY_RGB[key], NIGHT_RGB[key], night);
    if (dusk > 0.02) {
      rgb = mixRgb(rgb, DUSK_RGB[key], dusk * 0.65);
    }
    out[key] = rgbCss(rgb);
  }
  return out;
}
