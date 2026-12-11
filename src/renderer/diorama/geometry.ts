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
 * Convex hull (monotone chain) of screen-space points.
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

/**
 * True when a screen point falls inside the swept prism of a footprint: the footprint projected to
 * screen, plus the same ring lifted by (ux, uy). A convex hull of the two rings was too coarse for
 * an L-shaped terminal, whose notch is open ground, so the point is tested against the union of the
 * ground ring, the lifted ring and the side quads instead.
 */
export function pointInScreenPrism(
  camera: { worldToScreen: (x: number, y: number, z?: number) => { sx: number; sy: number } },
  target: { sx: number; sy: number },
  ring: readonly Pt[],
  ux: number,
  uy: number
): boolean {
  if (ring.length < 3) return false;
  const ground: Pt[] = [];
  const lifted: Pt[] = [];
  for (const p of ring) {
    const g = camera.worldToScreen(p[0], p[1], 0);
    ground.push([g.sx, g.sy]);
    const r = camera.worldToScreen(p[0] + ux, p[1] + uy, 0);
    lifted.push([r.sx, r.sy]);
  }
  // Roof cap: the lifted ring alone covers the top of the building.
  if (pointInPolygon(target.sx, target.sy, lifted)) return true;
  // Walls: the quad swept by each edge between ground and roof.
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const quad: Pt[] = [ground[i], ground[j], lifted[j], lifted[i]];
    if (pointInPolygon(target.sx, target.sy, quad)) return true;
  }
  return false;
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
 * Ceiling for a surveyed height. Only guards against a bad OSM value: the tallest mapped tower
 * inside a scene is the International Commerce Centre in Hong Kong at 484 m.
 */
const MAX_SURVEYED_H = 560;

/**
 * Building height in meters. Uses surveyed values when the map data carries
 * them (height, levels); otherwise a stable estimate from building type and
 * footprint so the skyline is plausible rather than flat.
 */
export function estimateBuildingHeight(hints: HeightHints, areaM2: number, seedX: number, seedY: number): number {
  if (hints.height && hints.height > 1) return Math.min(hints.height, MAX_SURVEYED_H);
  if (hints.levels && hints.levels > 0) return Math.min(hints.levels * LEVEL_M + 2, MAX_SURVEYED_H);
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
      // `yes` is the most common OSM building value by far (195 of Panama's 265 bodies, 327 of
      // Istanbul's 380), and until now it fell into one narrow area ladder: measured on the 2026-12-11
      // scenes, p50 came out at 11 m in all four of them and nothing exceeded 45 m, so a whole city
      // rendered at one height. A third of the unknown-kind bodies get a mid-rise or tall band, chosen
      // deterministically from the building's own position, so a downtown has some relief while a
      // suburb stays low. Still an estimate - `surveyed` stays false, so nothing downstream (obstruction
      // beacons, labels) treats it as measured.
      if (areaM2 < 140) return 5 + r * 6;
      if (areaM2 < 700) {
        // Small plots: mostly low, occasionally a city-centre walk-up.
        return r > 0.88 ? 18 + r * 10 : 9 + r * 12;
      }
      if (areaM2 < 6000) {
        const tall = r > 0.82;
        return tall ? 48 + (r - 0.82) * 160 : 12 + r * 26;
      }
      return r > 0.75 ? 60 + (r - 0.75) * 180 : 11 + r * 20;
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
