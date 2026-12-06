/**
 * Small geometry helpers shared by the diorama renderers.
 * All coordinates are scene-local meters (x east, y south).
 */

export type Pt = [number, number];

export function signedArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function centroid(pts: readonly Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  const n = Math.max(1, pts.length);
  return [x / n, y / n];
}

export function pointInPolygon(x: number, y: number, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Convex hull (monotone chain) of screen-space points. A building seen at a tilt projects to the
 * union of its footprint and its roof, whose hull is a good enough silhouette for "is this vehicle
 * hidden behind that wall" and cannot fold on the ring itself.
 */
export function convexHull(points: readonly Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: Pt, a: Pt, b: Pt): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Deterministic 0..1 value from integer-ish inputs (stable across reloads). */
export function hash01(a: number, b = 0): number {
  let h = (Math.imul(Math.round(a * 13) | 0, 374761393) + Math.imul(Math.round(b * 13) | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Drop a duplicated closing vertex so edges are not degenerate. */
export function openRing(pts: readonly Pt[]): Pt[] {
  if (pts.length > 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) {
      return pts.slice(0, -1) as Pt[];
    }
  }
  return pts.slice() as Pt[];
}

export interface HeightHints {
  height?: number;
  levels?: number;
  kind?: string;
}

const LEVEL_M = 3.3;

/**
 * Building height in meters. Uses surveyed values when the map data carries
 * them (height, levels); otherwise a stable estimate from building type and
 * footprint so the skyline is plausible rather than flat.
 */
export function estimateBuildingHeight(hints: HeightHints, areaM2: number, seedX: number, seedY: number): number {
  if (hints.height && hints.height > 1) return Math.min(hints.height, 420);
  if (hints.levels && hints.levels > 0) return Math.min(hints.levels * LEVEL_M + 2, 420);
  const r = hash01(seedX, seedY);
  const kind = (hints.kind ?? "yes").toLowerCase();
  switch (kind) {
    case "apartments":
    case "residential":
    case "dormitory":
      return areaM2 > 400 ? 38 + r * 34 : 12 + r * 10;
    case "hotel":
    case "office":
      return 34 + r * 46;
    case "commercial":
    case "retail":
    case "public":
    case "civic":
    case "government":
    case "hospital":
    case "university":
    case "school":
      return 14 + r * 18;
    case "industrial":
    case "warehouse":
    case "hangar":
    case "service":
    case "manufacture":
      return 9 + r * 7;
    case "train_station":
    case "transportation":
    case "terminal":
    case "ferry_terminal":
      return 16 + r * 8;
    case "house":
    case "detached":
    case "hut":
    case "shed":
    case "roof":
    case "garage":
      return 4 + r * 4;
    default:
      if (areaM2 < 140) return 5 + r * 6;
      if (areaM2 < 700) return 9 + r * 14;
      if (areaM2 < 6000) return 12 + r * 18;
      return 11 + r * 9;
  }
}

/** Multiply an "rgb(r,g,b)" / "#rrggbb" color's brightness (k < 1 darker, > 1 lighter). */
export function shade(color: string, k: number): string {
  let r = 128;
  let g = 128;
  let b = 128;
  if (color.startsWith("#") && color.length >= 7) {
    const n = parseInt(color.slice(1, 7), 16);
    r = (n >> 16) & 255;
    g = (n >> 8) & 255;
    b = n & 255;
  } else {
    const m = color.match(/(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/);
    if (m) {
      r = Number(m[1]);
      g = Number(m[2]);
      b = Number(m[3]);
    }
  }
  const f = (v: number): number => {
    const out = k <= 1 ? v * k : v + (255 - v) * (k - 1);
    return Math.max(0, Math.min(255, Math.round(out)));
  };
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Height exaggeration: miniature models read better slightly taller when zoomed out. */
export function heightScale(zoom: number): number {
  return 1 + 1.2 * Math.max(0, Math.min(1, 1.2 - zoom));
}
