import { pointInPolygon, type Pt } from "./geometry";

/**
 * Buildings that physically span surface tracks or platforms (an over-track
 * concourse such as Seoul Station's 2004 hall, OSM relation 7307085, layer=5).
 * Trains and platform canopies run underneath them, so the renderer must paint
 * these roofs after trains and canopies rather than before.
 *
 * Decided once from geometry: a footprint counts when at least `minHits`
 * track/platform vertices, or densified samples along their segments, fall
 * inside it. Densifying catches tracks whose vertices lie outside a narrow hall.
 */
export function overTrackBuildings(
  footprints: readonly (readonly Pt[])[],
  lines: readonly (readonly Pt[])[],
  stepM = 6,
  minHits = 3,
): boolean[] {
  const samples: Pt[] = [];
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      samples.push(line[i]);
      if (i + 1 >= line.length) continue;
      const a = line[i], b = line[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.min(400, Math.floor(len / stepM));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        samples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return footprints.map((ring) => {
    if (ring.length < 3) return false;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    let hits = 0;
    for (const [x, y] of samples) {
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      if (pointInPolygon(x, y, ring) && ++hits >= minHits) return true;
    }
    return false;
  });
}
