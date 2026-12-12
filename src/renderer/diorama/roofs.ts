import type { DioramaCamera } from "../../core/camera";
import type { RegionStyle } from "../../regions";
import { pickRoofTint } from "../../regions";
import { hash01, shade, type Pt } from "./geometry";

/**
 * Regional rooftop and facade details shared by harbour and urban map layers:
 * tinted waterproofed roofs, rooftop water tanks, apartment block numbers.
 */

export interface RoofSubject {
  ring: readonly Pt[];
  cx: number;
  cy: number;
  area: number;
  /** Real height in meters. */
  h: number;
  kind?: string;
}

export function isApartment(b: RoofSubject): boolean {
  const k = (b.kind ?? "").toLowerCase();
  if (k === "apartments" || k === "residential" || k === "dormitory") return b.h >= 24;
  return b.h >= 38 && b.area >= 250 && b.area <= 1800;
}

/** Roof fill color for a building under a region style (night keeps the palette roof). */
export function regionalRoofColor(
  style: RegionStyle,
  b: RoofSubject,
  paletteRoof: string,
  night: number
): string {
  if (b.h > 26 || b.area > 1400 || b.area < 40) return paletteRoof;
  const tint = pickRoofTint(style, hash01(b.cx * 0.7, b.cy * 1.3));
  if (!tint) return paletteRoof;
  return night > 0.5 ? shade(tint, 0.42) : night > 0.2 ? shade(tint, 0.7) : tint;
}

/** Rooftop water tank and apartment number. Call inside the ground transform, after the roof is filled. */
export function drawRoofDetails(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  style: RegionStyle,
  b: RoofSubject,
  heightPx: number,
  night: number
): void {
  // Roof clutter (tanks, vents, stair heads) used to need zoom 0.7, which no wide harbour scene
  // reaches - Busan New Port fits at 0.139 - so every back-land roof there was a bare slab. The
  // shapes stay sub-pixel below ~0.2, so this floor is the point where they begin to read at all.
  if (camera.zoom < 0.2) return;
  const up = camera.upVector();
  const r = hash01(b.cx * 1.9, b.cy * 0.6);
  if (b.h <= 22 && b.area >= 60 && b.area <= 900 && r < style.roofs.tankShare) {
    const color = style.roofs.tankColors[Math.floor(r * 97) % Math.max(1, style.roofs.tankColors.length)];
    if (color) {
      const tx = b.cx + (hash01(b.cy, b.cx) - 0.5) * Math.sqrt(b.area) * 0.3;
      const ty = b.cy + (hash01(b.cx, b.cy + 5) - 0.5) * Math.sqrt(b.area) * 0.3;
      const squash = 1 / camera.pitch;
      const tankH = 1.8;
      const c = night > 0.5 ? shade(color, 0.45) : color;
      ctx.fillStyle = shade(c, 0.72);
      ctx.beginPath();
      ctx.ellipse(tx + up.ux * heightPx, ty + up.uy * heightPx, 1.25, 1.25 * squash, -camera.rotation, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(
        tx + up.ux * (heightPx + tankH),
        ty + up.uy * (heightPx + tankH),
        1.25,
        1.25 * squash,
        -camera.rotation,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }
}

/**
 * Apartment block number painted near the top of the widest wall facing the viewer
 * (drawn in screen space so the digits stay upright).
 */
export function drawApartmentNumber(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  style: RegionStyle,
  b: RoofSubject,
  heightScaled: number,
  night: number
): void {
  if (!style.roofs.apartmentNumbers || camera.zoom < 0.85 || !isApartment(b)) return;
  const viewer = camera.towardViewer();
  let best = -1;
  let bestLen = 0;
  const n = b.ring.length;
  for (let i = 0; i < n; i++) {
    const a = b.ring[i];
    const c = b.ring[(i + 1) % n];
    const ex = c[0] - a[0];
    const ey = c[1] - a[1];
    const len = Math.hypot(ex, ey);
    // Outward normal of a positively wound ring is (ey, -ex).
    const facing = (ey * viewer.vx - ex * viewer.vy) / (len || 1);
    if (facing > 0.35 && len > bestLen) {
      bestLen = len;
      best = i;
    }
  }
  if (best < 0 || bestLen < 8) return;
  const a = b.ring[best];
  const c = b.ring[(best + 1) % n];
  const p = camera.worldToScreen((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, heightScaled * 0.86);
  if (p.sx < -20 || p.sx > camera.viewportW + 20 || p.sy < -20 || p.sy > camera.viewportH + 20) return;
  const num = 101 + (Math.floor(hash01(b.cx * 0.01, b.cy * 0.01) * 6) * 100 + Math.floor(hash01(b.cx, b.cy) * 12)) % 912;
  const size = Math.max(7, Math.min(13, 6 * camera.zoom));
  ctx.save();
  ctx.font = `700 ${size}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = night > 0.5 ? "rgba(220, 230, 242, 0.55)" : "rgba(60, 72, 88, 0.78)";
  ctx.fillText(String(num), p.sx, p.sy);
  ctx.restore();
}
