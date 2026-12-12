import type { LocalProjection } from "../../core/projection";
import type { DioramaCamera } from "../../core/camera";
import type { ResolvedMapPalette } from "../palette";
import { mixHex } from "./terrain";
import type { Pt } from "./geometry";

// South mouths of OSM 129308870 and 241191699, snapped to the same five-decimal
// endpoints as the compiled surface roads. Esri imagery separates the short
// eastern headwall from the longer western covered approach. GLO-30 gives
// broad uphill rise, not survey-grade mouth height; dimensions are stylised.
const mouths: { at: Pt; next: Pt; cover: number }[] = [
  { at: [128.82617, 35.03566], next: [128.8263627, 35.0360897], cover: 3 },
  { at: [128.82604, 35.03614], next: [128.8262069, 35.0367634], cover: 16 },
];

export function gadeokPortals(projection: LocalProjection) {
  return mouths.map(({ at, next, cover }) => {
    const { x, y } = projection.lonLatToWorld(...at);
    const b = projection.lonLatToWorld(...next);
    const len = Math.hypot(b.x - x, b.y - y);
    return { x, y, ux: (b.x - x) / len, uy: (b.y - y) / len, cover };
  });
}

export function drawGadeokPortals(
  ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette,
  portals: ReturnType<typeof gadeokPortals>,
): void {
  if (camera.zoom < 0.45) return;
  const up = camera.upVector();
  const cut = mixHex(palette.land, "#a6a28b", 0.62 * (1 - palette.night));
  const concrete = mixHex("#b4b2a4", "#465164", palette.night);
  const opening = mixHex("#25292b", "#10151c", palette.night);
  for (const { x, y, ux, uy, cover } of portals) {
    const { sx, sy } = camera.worldToScreen(x, y);
    const margin = 65 * camera.zoom;
    if (sx < -margin || sy < -margin || sx > camera.viewportW + margin || sy > camera.viewportH + margin) continue;
    const point = (d: number, w: number, z = 0): Pt => [x + ux * d - uy * w + up.ux * z, y + uy * d + ux * w + up.uy * z];
    const face = (color: string, pts: Pt[]) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...pts[0]);
      for (const p of pts.slice(1)) ctx.lineTo(...p);
      ctx.closePath();
      ctx.fill();
    };
    // Short earth-return faces descend into the existing map surface. No underground
    // alignment, artificial full mound, or free-standing portal behind the road cap.
    const front = -cover;
    for (const side of [-1, 1]) {
      face(cut, [point(front - 5, side * 9), point(front + 2, side * 10, 6),
        point(8, side * 10, 7), point(29, side * 21), point(5, side * 19)]);
    }
    face(opening, [point(front, -7.5), point(front, 7.5), point(7, 7.5), point(7, -7.5)]);
    face(concrete, [point(front, -9, 6.5), point(front, 9, 6.5), point(8, 10, 7), point(8, -10, 7)]);
    if (camera.lift > 0.01) {
      face(opening, [point(front, -7.5), point(front, 7.5), point(front, 7.5, 5), point(front, -7.5, 5)]);
      for (const side of [-1, 1]) {
        face(concrete, [point(front, side * 7.5), point(front, side * 9), point(front, side * 9, 6.5), point(front, side * 7.5, 6.5)]);
      }
    }
  }
}
