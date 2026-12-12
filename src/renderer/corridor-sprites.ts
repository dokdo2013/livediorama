import type { DioramaCamera } from "../core/camera";
import { quantisePpm, sharedModelSprites, spriteDeviceScale, spriteOversample } from "./models/sprites";
import { isFullQuality } from "./render-quality";
import { drawVehicleBeam, drawVehicleLamps, lampLevel, type VehicleLightSpec } from "./diorama/lights";
import { SCENE_LIGHT_RULES } from "../design-system/scene-tokens";
import type { RenderedCorridorVehicle } from "../core/corridor-entities";
import type { ResolvedMapPalette } from "./palette";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
import { pickLocale } from "../i18n";
import { busLivery, railLivery } from "./diorama/rail-liveries";

/** Margin kept between a label chip and the canvas edge, so a chip is never cut off. */
const LABEL_EDGE_PX = 6;

interface CorridorHitTarget {
  id: string;
  sx: number;
  sy: number;
  radius: number;
}

/**
 * Zoom above which corridor vehicles stop being enlarged for legibility when zoomed out
 * (`wide` reaches 1). Only past this point may the livery-driven stretch below apply, so
 * the two enlargement rules never stack.
 */
export const LIVERY_ZOOM_FLOOR = 0.9;
/** Zoom at which the livery stretch reaches full strength. */
export const LIVERY_ZOOM_FULL = 1.05;
/** Largest perpendicular stretch. Length is never stretched, so coupled cars stay coupled. */
export const LIVERY_STRETCH_MAX = 1.7;

/**
 * Perpendicular stretch applied to train cars and coaches at close zoom so the paint is
 * readable. A 3.9 m body is only ~5 px tall at the rail max zoom of 2.6, which collapses
 * body/belt/stripe into one dot; 1.7x lifts that to ~9 px.
 *
 * It returns 1 at or below LIVERY_ZOOM_FLOOR, so the zoomed-out traffic-thinning rule
 * (`wide` in this file, `room` in traffic.ts) keeps its existing behaviour and vehicles do
 * not grow where they are already enlarged.
 */
export function corridorLiveryStretch(zoom: number): number {
  const t = Math.max(0, Math.min(1, (zoom - LIVERY_ZOOM_FLOOR) / (LIVERY_ZOOM_FULL - LIVERY_ZOOM_FLOOR)));
  const t2 = t * t * (3 - 2 * t);        // smoothstep: ease the paint in rather than jump at the floor
  return 1 + (LIVERY_STRETCH_MAX - 1) * t2;
}

/**
 * Minimum screen height of a train body, in pixels.
 *
 * The livery stretch above only reaches 1.7 at LIVERY_ZOOM_FULL and stays 1 below the floor, so at
 * the module's own default zoom a 3.9 m car body is 3-5 px tall - the paint collapses and, worse, the
 * whole train reads as a hairline while its label floats above nothing. The Zurich review put it
 * exactly: "11 trains show up only as labels plus at most hairline white slivers, nothing that reads
 * as a train". A floor of 7 px keeps the body, its belt and its stripe separable at every zoom the
 * diorama actually uses, without changing length (cars stay coupled).
 */
export const MIN_BODY_PX = 7;

/**
 * Floor for the baked train sprite's pixels-per-metre. The sprite is drawn at `zoom` CSS px per metre,
 * so the raster follows `zoom * spriteOversample()` (device scale x 1.5). A fixed floor of 11, then 4,
 * baked zoomed-out cars - whose width is stretched up to ~10x to keep MIN_BODY_PX - at 400-1024 px for
 * a sprite drawn 30-70 px wide, which filled the sprite cache and re-baked thousands of sprites a
 * second at Seoul Station (2026-12-12). Near top-down the lift is small and the stretch reaches 40x
 * or more, so even a 1 ppm floor still baked 600-800 px sprites; the floor only guards against zero.
 */
export const MIN_TRAIN_PPM = 0.1;

/** Pixels per metre a train car is baked at for this zoom. */
export function trainModelPpm(zoom: number, oversample = spriteOversample()): number {
  return quantisePpm(Math.min(24, Math.max(MIN_TRAIN_PPM, zoom * oversample)));
}

/**
 * Train raster on the High preset: the pre-2026-12-12 rule (11 ppm floor, `zoom * 2 * stretch`,
 * 24 cap) - Hyeonwoo: on High the picture must be what it was - but never more than 4x the device
 * pixels the car covers (floor 4 ppm for the 13 px minimum draw). Past that the old rule only grew
 * the raster (777-1024 px for a car drawn 30-70 px) without changing the downsampled pixels, and it
 * filled the sprite cache so Seoul Station re-baked ~800 sprites a second at rest.
 */
export function trainModelPpmHigh(zoom: number, stretch: number, deviceScale: number): number {
  const old = Math.min(24, Math.max(11, zoom * 2 * stretch));
  const capped = Math.min(old, Math.max(4, zoom * Math.max(1, deviceScale) * 4));
  // Never coarser than the balanced path either (close zoom on a 3x screen asks for more than 11 ppm).
  return quantisePpm(Math.max(capped, Math.min(24, zoom * Math.max(2, deviceScale * 1.5))));
}

/**
 * Livery stretch rounded to 0.05. The stretch follows zoom and tilt continuously and is part of the
 * sprite cache key (it sets the model's width), so unrounded it made every train car and coach a new
 * bake on every frame of a zoom or tilt. A 2.5 % step in body width is not visible.
 */
export function quantiseStretch(stretch: number): number {
  // Above 2 the stretch only comes from the zoomed-out minimum body height (7 px / natural height), which
  // grows as 1/zoom up to ~10x; a fixed 0.05 step there gave a new key for every few percent of zoom.
  // Relative steps of 1/8 octave (~9 %) keep the body within a pixel of MIN_BODY_PX.
  if (stretch <= 2) return Math.round(stretch * 20) / 20;
  return Math.round(Math.pow(2, Math.round(Math.log2(stretch) * 8) / 8) * 100) / 100;
}

/**
 * Smallest on-screen size, in CSS pixels, a baked vehicle sprite is drawn at. Below this a car body
 * is a few pixels on a pale track bed and cannot be picked out of the map at the default zoom.
 */
export const MIN_TRAIN_PX = 13;

/** Stretch a body needs to reach MIN_BODY_PX at this camera, never below 1. */
export function bodyStretchForMinPx(lift: number, zoom: number): number {
  const natural = 3.9 * lift * zoom;
  if (!(natural > 0)) return 1;
  return Math.max(1, MIN_BODY_PX / natural);
}

/** Nominal body height (m) used to clear labels above a vehicle, ignoring masts. */
const BODY_HEIGHT_M = { rail: 3.9, transit: 3.5 } as const;

/**
 * Pixels a vehicle body occupies above its track at this camera, after stretch. The sprite
 * square is centred on the ground point, so this is also how far the roof sits above it.
 */
export function corridorBodyPx(camera: DioramaCamera, domain: "rail" | "transit", stretch: number): number {
  return BODY_HEIGHT_M[domain] * stretch * camera.lift * camera.zoom;
}

/**
 * Screen size of a coach sprite. `radius` already includes any model stretch, so this must
 * not multiply by the stretch again: doing so made close coaches 1.7x oversized, which
 * crowded the neighbouring bay and pushed the body into its own label.
 */
export function coachSpritePx(radius: number, zoom: number, big: number): number {
  return radius * 2 * zoom * big;
}

/** Keep a label chip fully inside the canvas, so an edge chip is never cut off. */
export function clampLabelToViewport<T extends { px: number; py: number; width: number; height: number }>(
  candidates: readonly T[],
  viewportW: number,
  viewportH: number,
  marginPx = 6
): T[] {
  return candidates.map((c) => {
    const halfW = c.width / 2 + marginPx;
    const halfH = c.height / 2 + marginPx;
    return {
      ...c,
      px: Math.max(halfW, Math.min(viewportW - halfW, c.px)),
      py: Math.max(halfH, Math.min(viewportH - halfH, c.py)),
    };
  });
}

/** Drop labels that would sit on a rectangle another layer already labelled. */
export function dropLabelsOverRects<T extends { px: number; py: number; width: number; height: number }>(
  candidates: readonly T[],
  rects: readonly { x1: number; y1: number; x2: number; y2: number }[]
): T[] {
  if (rects.length === 0) return [...candidates];
  return candidates.filter((c) =>
    !rects.some(
      (r) => c.px + c.width / 2 > r.x1 && c.px - c.width / 2 < r.x2 && c.py + c.height / 2 > r.y1 && c.py - c.height / 2 < r.y2
    )
  );
}

/** A screen rectangle in CSS pixels that a label chip must not overlap. */
export interface LabelObstacle {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function overlaps(c: { px: number; py: number; width: number; height: number }, r: LabelObstacle): boolean {
  return c.px + c.width / 2 > r.left && c.px - c.width / 2 < r.right && c.py + c.height / 2 > r.top && c.py - c.height / 2 < r.bottom;
}

/**
 * Turn the HUD regions into label obstacles, in **CSS pixels**.
 *
 * The canvas is sized in CSS pixels and scaled by `dpr` through the context transform, and
 * `getBoundingClientRect()` already reports CSS pixels, so device pixel ratio must not enter
 * here. Multiplying by `dpr` would push the safe area off the panels at every zoom on a
 * retina or high-DPR screen. Rects are clipped to the viewport and empty rects dropped.
 */
export function hudObstacleRects(
  elements: readonly { getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } }[],
  viewportW: number,
  viewportH: number
): LabelObstacle[] {
  const out: LabelObstacle[] = [];
  for (const el of elements) {
    const r = el.getBoundingClientRect();
    if (!r || !(r.width > 0) || !(r.height > 0)) continue;
    const left = Math.max(0, r.left);
    const top = Math.max(0, r.top);
    const right = Math.min(viewportW, r.right);
    const bottom = Math.min(viewportH, r.bottom);
    if (right - left <= 0 || bottom - top <= 0) continue;
    out.push({ left, top, right, bottom });
  }
  return out;
}

/**
 * Nudge a chip out of HUD panels, keeping it inside the canvas.
 *
 * Tries the smallest single move that clears every obstacle and stays on screen, so a train
 * label that would sit behind the left panel or the bottom bar is shifted just enough to read
 * instead of being drawn under it. Returns null when no nudge works, which lets the caller
 * drop the chip rather than hide it under chrome.
 */
export function dodgeLabelFromRects<T extends { px: number; py: number; width: number; height: number }>(
  candidate: T,
  obstacles: readonly LabelObstacle[],
  viewportW: number,
  viewportH: number,
  marginPx = 6
): T | null {
  const fit = (c: T): T | null => {
    const halfW = c.width / 2 + marginPx;
    const halfH = c.height / 2 + marginPx;
    if (viewportW < halfW * 2 || viewportH < halfH * 2) return null;
    const px = Math.max(halfW, Math.min(viewportW - halfW, c.px));
    const py = Math.max(halfH, Math.min(viewportH - halfH, c.py));
    const placed = { ...c, px, py };
    return obstacles.some((o) => overlaps(placed, o)) ? null : placed;
  };

  const direct = fit(candidate);
  if (direct) return direct;
  if (obstacles.length === 0) return null;

  // Candidate moves: clear each blocking obstacle on each side, nearest first.
  const moves: Array<{ dx: number; dy: number }> = [];
  const halfW = candidate.width / 2 + marginPx;
  const halfH = candidate.height / 2 + marginPx;
  for (const o of obstacles) {
    moves.push({ dx: o.right + halfW - candidate.px, dy: 0 });
    moves.push({ dx: o.left - halfW - candidate.px, dy: 0 });
    moves.push({ dx: 0, dy: o.bottom + halfH - candidate.py });
    moves.push({ dx: 0, dy: o.top - halfH - candidate.py });
  }
  moves.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
  for (const m of moves) {
    const tried = fit({ ...candidate, px: candidate.px + m.dx, py: candidate.py + m.dy });
    if (tried) return tried;
  }
  return null;
}

/** Label baseline offset above the vehicle's ground point, clear of its roof. */
export function corridorLabelLift(camera: DioramaCamera, domain: "rail" | "transit", stretch: number): number {
  return Math.max(17, corridorBodyPx(camera, domain, stretch) + 11);
}

/** 3D model for car `i` of an `n`-car train, chosen from the service's line code. */
export function railModel(code: string, i: number, n: number): { name: string; flip: boolean } {
  const lc = code.toLowerCase();
  const lead = i === 0;
  const tail = i === n - 1 && n > 1;
  let family = "emu";
  if (/shinkansen|nozomi|hikari|kodama|hayabusa|komachi|kagayaki|n700|e5|e7/.test(lc)) family = "shinkansen";
  else if (/line \d|\bline$|rapid|metro|subway|yamanote|keihin|chuo|sobu|keiyo|marunouchi|ueno/.test(lc)) family = "metro";
  else if (/mugunghwa|saemaeul/.test(lc) && !/itx/.test(lc)) family = "loco";
  else if (/ktx/.test(lc)) family = "ktx";
  // European mainline stock. Without this every SBB IC/IR/EC/ICE in Zurich fell through to the
  // Korean/Japanese EMU default, so Swiss trains were drawn as an EMU silhouette that does not
  // belong to the stock. They run as a locomotive plus coaches, which is what IC/IR/EC sets are.
  else if (/ic|ir|ec|ice|re|sbb|sncf|db|ns|trenitalia|cff|ffs|eurocity|intercity/.test(lc) && !/ktx|emu/.test(lc)) family = "loco";
  if (family === "loco") return { name: lead ? "train-loco" : "train-coach", flip: false };
  if (family === "ktx") return { name: lead || tail ? "train-ktx-power" : "train-ktx-car", flip: tail };
  return { name: lead || tail ? `train-${family}-end` : `train-${family}-car`, flip: tail };
}

/** Screen-ground angle (0 = screen right, clockwise) of a compass heading under the diorama camera. */
function headingAngle(camera: DioramaCamera, headingDeg: number): number {
  const h = (headingDeg * Math.PI) / 180;
  const d = camera.toScreenGround(Math.sin(h), -Math.cos(h));
  return Math.atan2(d.y, d.x);
}

/**
 * Shared 2.5D Sprite Renderer for Rail (multi-car articulated trains)
 * and Transit (express highway coaches).
 * Aligns strictly to DioramaCamera worldToScreen + depthOf ordering.
 */
export class CorridorSpriteRenderer {
  private hitTargets: CorridorHitTarget[] = [];
  private offsetOf:
    | ((v: RenderedCorridorVehicle, x: number, y: number) => { dx: number; dy: number; alpha: number } | null)
    | null = null;

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    vehicles: readonly RenderedCorridorVehicle[],
    palette: ResolvedMapPalette,
    opts: {
      selectedId: string | null;
      hoveredId: string | null;
      nowSec: number;
      /** Draw only these vehicles (used to draw surface and underground passes separately). */
      only?: (v: RenderedCorridorVehicle) => boolean;
      /** Keep hit targets from an earlier pass of the same frame. */
      append?: boolean;
      /** Bodies only: over-track station roofs are painted after trains, so labels come later. */
      skipLabels?: boolean;
      /** Labels only, after those roofs: keeps train labels readable instead of clipped. */
      labelsOnly?: boolean;
      /** Screen rectangles already claimed by other labels; a vehicle chip is dropped there. */
      avoid?: readonly { x1: number; y1: number; x2: number; y2: number }[];
      /**
       * HUD panels in CSS pixels. A chip that would sit under one is nudged clear, or dropped
       * when no nudge fits. Kept separate from `avoid` because obstacles may be dodged while
       * another layer's label must not be covered at all.
       */
      obstacles?: readonly LabelObstacle[];
      /** Screen offset and opacity per car, e.g. to ride a pulled-out station level. */
      offsetOf?: (v: RenderedCorridorVehicle, x: number, y: number) => { dx: number; dy: number; alpha: number } | null;
    }
  ): void {
    if (!opts.append) this.hitTargets = [];
    this.offsetOf = opts.offsetOf ?? null;
    const sorted = (opts.only ? vehicles.filter(opts.only) : [...vehicles]).sort((a, b) => {
      // Underground trains always render slightly below surface trains
      const lvlDiff = (a.level ?? 0) - (b.level ?? 0);
      if (lvlDiff !== 0) return lvlDiff;
      return camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y);
    });

    const candidates: LabelCandidate[] = [];
    // Sprite stretch at this zoom, used for both the body and the label clearance.
    const stretch = quantiseStretch(Math.max(corridorLiveryStretch(camera.zoom), bodyStretchForMinPx(camera.lift, camera.zoom)));
    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    for (const v of sorted) {
      const head = camera.worldToScreen(v.x, v.y, v.domain === "rail" ? 3.5 : 3.2);
      const headOff = this.offsetOf?.(v, v.x, v.y) ?? null;
      if (headOff) {
        head.sx += headOff.dx;
        head.sy += headOff.dy;
      }
      if (
        head.sx < -90 ||
        head.sx > camera.viewportW + 90 ||
        head.sy < -90 ||
        head.sy > camera.viewportH + 90
      ) {
        continue;
      }

      const isSelected = v.id === opts.selectedId;
      const isHovered = v.id === opts.hoveredId;
      const isUnderground = (v.level ?? 0) < 0 && !(headOff && headOff.alpha > 0.5);

      if (!opts.labelsOnly) {
        this.hitTargets.push({
          id: v.id,
          sx: head.sx,
          sy: head.sy,
          radius: v.domain === "rail" ? 22 : 17,
        });

        if (v.domain === "rail") {
          this.drawTrain(ctx, camera, v, palette, isSelected, isHovered, isUnderground);
        } else {
          this.drawBus(ctx, camera, v, palette, isSelected, isHovered);
        }
      }

      // Selection halo
      if (isSelected || isHovered) {
        ctx.save();
        ctx.strokeStyle = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(head.sx, head.sy, isSelected ? 17 : 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Label candidate. The offset clears the stretched body, so a label never sits on the
      // roof: the sprite square is centred on the ground point and rises half its height.
      if (!opts.skipLabels && (camera.zoom >= 0.2 || isSelected || isHovered)) {
        const displayName = pickLocale(v.name, v.nameKo ?? v.name);
        // #179 made the corridor record carry `anchorKind` from the live destination but only changed
        // the entity, never this tag, so an arriving coach still read "Busan 14:50 -> Seoul · Boarding"
        // at 19:05 (2026-07 Seoul Express Bus review). The tag is what a reader sees, so the direction
        // word belongs here. A vehicle that terminates at this station has arrived; anything else is
        // boarding.
        const speedSuffix =
          v.status === "boarding"
            ? v.anchorKind === "arrival"
              ? pickLocale(" · Arrived", " · 도착")
              : pickLocale(" · Boarding", " · 승하차")
            : v.speedKmh > 0
              ? ` · ${v.speedKmh}km/h`
              : "";
        const label = `${displayName}${speedSuffix}`;
        const tw = ctx.measureText(label).width + 12;
        candidates.push({
          id: v.id,
          text: label,
          px: head.sx,
          py: head.sy - corridorLabelLift(camera, v.domain, stretch),
          width: tw,
          height: 17,
          priority: isSelected
            ? 1000
            : isHovered
              ? 900
              : isUnderground
                ? 220
                : v.status === "boarding"
                  ? 460
                  : 380,
          isSelected,
        });
      }
    }

    // Non-overlapping labels, kept inside the canvas so a chip at the edge is not cut off.
    const obstacles = opts.obstacles ?? [];
    const placedChips = candidates
      .map((c) =>
        obstacles.length === 0
          ? clampLabelToViewport([c], camera.viewportW, camera.viewportH, LABEL_EDGE_PX)[0]
          : dodgeLabelFromRects(c, obstacles, camera.viewportW, camera.viewportH, LABEL_EDGE_PX)
      )
      .filter((c): c is (typeof candidates)[number] => c !== null);
    const placed = resolveNonOverlappingLabels(dropLabelsOverRects(placedChips, opts.avoid ?? []), 4);
    ctx.save();
    ctx.font = '600 10.5px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placed) {
      ctx.fillStyle = lbl.isSelected
        ? palette.night > 0.45
          ? "#5CC8F0"
          : "#0B6E87"
        : palette.night > 0.45
          ? "rgba(14, 24, 38, 0.90)"
          : "rgba(251, 248, 241, 0.92)";
      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();
      ctx.strokeStyle = lbl.isSelected
        ? "transparent"
        : palette.night > 0.45
          ? "rgba(52, 73, 106, 0.85)"
          : "rgba(201, 191, 174, 0.85)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = lbl.isSelected
        ? palette.night > 0.45
          ? "#06202C"
          : "#FFFFFF"
        : palette.night > 0.45
          ? "#E6EFF8"
          : "#1B2633";
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();
  }

  private drawTrain(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    v: RenderedCorridorVehicle,
    palette: ResolvedMapPalette,
    isSelected: boolean,
    isHovered: boolean,
    isUnderground: boolean
  ): void {
    const livery = railLivery(v.lineCode ?? v.name);
    const carLenPx = Math.max(10, Math.min(24, 18 * camera.zoom));
    // The drawn body is carWidPx wide and liftPx tall - these two, not the livery stretch, decide
    // whether a train reads as a train. At the default rail zoom (1.1) they were 4.8 and 4.2 px, so
    // the body, belt and stripe collapsed into one pale sliver while the label floated above it
    // ("11 trains show up only as labels plus at most hairline white slivers" - Zurich review). The
    // floors below keep a body at MIN_BODY_PX or more wherever the diorama is actually used.
    const carWidPx = Math.max(6.5, Math.min(9.5, 4.4 * camera.zoom));
    const liftPx = Math.max(5.5, Math.min(7, 3.8 * camera.zoom));
    // Cars keep their true length (so the train stays coupled) but get wider and taller when zoomed out.
    const wide = 1 + Math.round(Math.max(0, Math.min(1, (0.9 - camera.zoom) / 0.6)) * 4) / 5;
    // At close zoom the same cars are stretched across their width only, so body/belt/stripe
    // read as separate bands instead of collapsing into one dot. Length is untouched, so the
    // coupled consist keeps its spacing.
    const stretch = quantiseStretch(Math.max(corridorLiveryStretch(camera.zoom), bodyStretchForMinPx(camera.lift, camera.zoom)));
    // Pixels per metre the baked train sprite is rasterised at. This, not carWidPx, is what sizes a
    // train on screen: the baked path draws `baked.radius * 2 * camera.zoom` and the flat block below
    // is only a loading fallback. At the default rail zoom (1.1) with stretch 2.3 the old formula gave
    // 5.1 ppm and a car body about 2 px wide, so zooming in only scaled up a tiny, soft sprite.
    // MIN_TRAIN_PPM keeps the raster sharp enough that the body, its belt and its edge survive the
    // draw - two earlier attempts changed variables the baked path never reads.
    // Sized to what the screen shows: the car is drawn at `radius * 2 * zoom` CSS pixels (stretch is
    // in the model scale, so it is already inside `radius`), i.e. `zoom` CSS px per metre. The old
    // floor of 11 ppm times the stretch baked 777-1024 px sprites for cars drawn ~40 px wide, so a
    // dozen of them filled the 18 MP cache, evicted every road vehicle and the page re-baked ~800
    // sprites a second (Seoul Station at 2x DPR: 2.8 fps, 2026-12-12).
    const modelPpm = isFullQuality()
      ? trainModelPpmHigh(camera.zoom, stretch, spriteDeviceScale())
      : trainModelPpm(camera.zoom);

    ctx.save();
    // An underground train is an x-ray under the street: at 0.62 it read as a train running on the
    // road above (Seoul Station Line 1 / AREX under the bus transfer centre), so it stays a ghost
    // until it is picked or the levels view pulls it out.
    ctx.globalAlpha = isUnderground ? (isSelected || isHovered ? 0.9 : 0.3) : 1;

    // Draw tail-to-head so front locomotive cleanly overlaps cars behind it
    for (let i = v.carSegments.length - 1; i >= 0; i--) {
      const seg = v.carSegments[i];
      const base = camera.worldToScreen(seg.x, seg.y, 0);
      const angRad = this.screenHeadingRad(camera, seg.headingDeg);
      const off = this.offsetOf?.(v, seg.x, seg.y) ?? null;
      if (off) {
        if (off.alpha <= 0.02) continue;
        base.sx += off.dx;
        base.sy += off.dy;
      }

      // Real 3D car model baked for this heading; the flat drawing below is the loading fallback.
      const spec = railModel(v.lineCode ?? v.name, i, v.carSegments.length);
      const baked = sharedModelSprites().get(spec.name, {
        angle: headingAngle(camera, seg.headingDeg) + (spec.flip ? Math.PI : 0),
        pitch: camera.pitch,
        lift: camera.lift,
        ppm: modelPpm,
        scale: [1, wide * stretch, wide * stretch],
        // `belt` is the upper body above the stripe. Single-colour stock sets it to the body
        // colour so the band disappears instead of showing the model's neutral grey.
        colors: { body: livery.body, belt: livery.belt ?? livery.body, stripe: livery.stripe, nose: livery.nose, roof: livery.roof },
        livery: `${v.lineCode ?? v.name}/${stretch.toFixed(2)}`,
        night: palette.night > 0.35,
        lit: true,
      });
      if (baked) {
        // A train must keep a readable size on screen. This is the size the baked sprite is actually
        // drawn at - not carWidPx, not the livery stretch, both of which are fallback or raster only.
        // At the default rail zoom a car came out a few pixels tall on a pale grey track bed and four
        // reviews could not count the trains: "a minimum on-screen size, so trains don't shrink to a
        // few pixels when you zoom out". The floor only raises the draw; it never shrinks one.
        const sz = Math.max(baked.radius * 2 * camera.zoom, MIN_TRAIN_PX);
        const last = v.carSegments.length - 1;
        const lamp = lampLevel(palette.night);
        const hr = (seg.headingDeg * Math.PI) / 180;
        const mdl = sharedModelSprites().library.get(spec.name);
        const light: VehicleLightSpec | null =
          lamp > 0.02 && (i === 0 || i === last)
            ? {
                x: seg.x,
                y: seg.y,
                fx: Math.sin(hr),
                fy: -Math.cos(hr),
                length: mdl?.length ?? 20,
                width: 2.4,
                head: i === 0,
                tail: i === last,
                beamM: v.status === "boarding" ? 0 : SCENE_LIGHT_RULES.railBeamLengthM,
                lampZ: 1.4,
                alpha: off ? off.alpha : 1,
                dx: off?.dx,
                dy: off?.dy,
              }
            : null;
        if (light) drawVehicleBeam(ctx, camera, light, lamp);
        ctx.save();
        if (off) ctx.globalAlpha *= off.alpha;
        ctx.drawImage(baked.sprite as CanvasImageSource, base.sx - sz / 2, base.sy - sz / 2, sz, sz);
        // Lit window band over the baked body. A night review of Zurich could not find the trains at
        // all and named this first: "Lit windows. A warm, emissive strip along each car, unaffected by
        // scene lighting. This is the strongest night cue". The sprite is drawn axis-aligned in screen
        // space at `sz`, so the band is placed in that same frame.
        if (palette.night > 0.35 && sz > 8) {
          ctx.save();
          ctx.translate(base.sx, base.sy);
          ctx.rotate(angRad);
          ctx.globalAlpha = (off ? off.alpha : 1) * Math.min(1, palette.night * 1.15) * 0.98;
          // Two measured failures shaped this band. A single long strip read as "wooden planks or
          // lumber on a flatcar"; eight equal panes then read as "caution tape", and brightening the
          // colour changed nothing because at zoom 5 "the panes are probably only a pixel or two
          // across". So the band is sized in SCREEN pixels, not in sprite fractions: a car keeps a
          // readable window band however small the sprite is, and the panes stay wider than their
          // gaps (70/30) so it reads as glazing.
          ctx.fillStyle = "#ffe2b0";
          const bandLen = Math.max(sz * 0.72, 18);
          const bandH = Math.max(sz * 0.07, 2.2);
          const panes = 8;
          const pitch = bandLen / panes;
          const paneW = pitch * 0.7;
          for (let p = 0; p < panes; p++) {
            ctx.fillRect(-bandLen / 2 + p * pitch, -bandH * 1.3, paneW, bandH);
          }
          ctx.restore();
        }
        ctx.restore();
        if (light) drawVehicleLamps(ctx, camera, light, lamp);
        continue;
      }

      ctx.save();
      if (off) ctx.globalAlpha = off.alpha;
      ctx.translate(base.sx, base.sy);
      ctx.rotate(angRad);

      // Ground shadow (surface trains only)
      if (!isUnderground) {
        ctx.fillStyle = "rgba(10, 16, 26, 0.28)";
        ctx.beginPath();
        ctx.roundRect(-carLenPx * 0.48 + 2, -carWidPx * 0.5 + 2.5, carLenPx * 0.96, carWidPx, 2);
        ctx.fill();
      }

      // Lower car side body (extrusion)
      ctx.fillStyle = livery.stripe;
      ctx.beginPath();
      ctx.roundRect(-carLenPx * 0.48, -carWidPx * 0.5, carLenPx * 0.96, carWidPx, i === 0 ? 3 : 1.5);
      ctx.fill();

      // Elevated roof deck.
      ctx.translate(0, -liftPx * 0.6);
      ctx.fillStyle = i === 0 ? livery.roof : livery.body;
      ctx.beginPath();
      ctx.roundRect(-carLenPx * 0.45, -carWidPx * 0.48, carLenPx * 0.90, carWidPx * 0.96, i === 0 ? 3 : 1.5);
      ctx.fill();
      // Crisp edge around the deck. Swiss stock is white with a red stripe and the rail and route
      // overlays underneath are teal, so a white body on a teal line had nothing to separate it:
      // "a train colour that differs from the teal used for the track and route lines, since right
      // now the two blend together" (Zurich review). A 1 px dark edge does that without changing the
      // livery, and it also marks the car breaks that the same review could not see.
      ctx.strokeStyle = palette.night > 0.35 ? "rgba(196, 208, 222, 0.55)" : "rgba(28, 34, 44, 0.72)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Two-tone upper body (E5/E7): paint the half above the stripe, as the 3D `belt` band does.
      if (livery.belt && i !== 0) {
        ctx.fillStyle = livery.belt;
        ctx.beginPath();
        ctx.roundRect(-carLenPx * 0.46, -carWidPx * 0.48, carLenPx * 0.92, carWidPx * 0.48, 1.5);
        ctx.fill();
      }

      // Center livery stripe along roof
      ctx.fillStyle = livery.stripe;
      ctx.fillRect(-carLenPx * 0.44, -carWidPx * 0.14, carLenPx * 0.88, carWidPx * 0.28);

      // Night cabin window glow
      if (palette.night > 0.3) {
        ctx.fillStyle = `rgba(255, 232, 168, ${(0.72 * palette.night).toFixed(2)})`;
        ctx.fillRect(-carLenPx * 0.36, -carWidPx * 0.38, carLenPx * 0.72, 1.3);
        ctx.fillRect(-carLenPx * 0.36, carWidPx * 0.25, carLenPx * 0.72, 1.3);
      }

      // Front locomotive nose & headlight beam
      if (i === 0) {
        ctx.fillStyle = livery.nose;
        ctx.beginPath();
        ctx.roundRect(carLenPx * 0.28, -carWidPx * 0.42, carLenPx * 0.2, carWidPx * 0.84, 2);
        ctx.fill();

        if (v.status !== "boarding" && palette.night > 0.2) {
          const beamGrad = ctx.createLinearGradient(carLenPx * 0.48, 0, carLenPx * 1.9, 0);
          beamGrad.addColorStop(0, `rgba(255, 245, 200, ${(0.55 * palette.night).toFixed(2)})`);
          beamGrad.addColorStop(1, "rgba(255, 245, 200, 0)");
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.moveTo(carLenPx * 0.48, -carWidPx * 0.22);
          ctx.lineTo(carLenPx * 1.9, -carWidPx * 0.9);
          ctx.lineTo(carLenPx * 1.9, carWidPx * 0.9);
          ctx.lineTo(carLenPx * 0.48, carWidPx * 0.22);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.restore();
    }
    ctx.restore();
  }

  private drawBus(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    v: RenderedCorridorVehicle,
    palette: ResolvedMapPalette,
    isSelected: boolean,
    isHovered: boolean
  ): void {
    const livery = busLivery(v.operator ?? v.name, v.busClass);
    const base = camera.worldToScreen(v.x, v.y, 0);
    const angRad = this.screenHeadingRad(camera, v.heading);

    // 12m x 2.5m miniature coach scaled cleanly for visual clarity
    const lenPx = Math.max(12, Math.min(26, 15 * camera.zoom));
    const widPx = Math.max(5.5, Math.min(11, 5.2 * camera.zoom));
    const liftPx = Math.max(3, Math.min(7.5, 4.2 * camera.zoom));

    const big = 1 + Math.max(0, Math.min(1, (0.9 - camera.zoom) / 0.6));
    const stretch = quantiseStretch(Math.max(corridorLiveryStretch(camera.zoom), bodyStretchForMinPx(camera.lift, camera.zoom)));
    const coach = sharedModelSprites().get("bus-coach", {
      angle: headingAngle(camera, v.heading),
      pitch: camera.pitch,
      lift: camera.lift,
      ppm: quantisePpm(Math.min(14, Math.max(4, camera.zoom * big * 2 * stretch))),
      scale: [1, stretch, stretch],
      colors: { body: livery.body, accent: livery.stripe, roof: livery.roof },
      livery: `${v.operator ?? v.name}/${v.busClass ?? ""}/${stretch.toFixed(2)}`,
      night: palette.night > 0.35,
      lit: true,
    });
    if (coach) {
      // `coach.radius` already covers the stretched model (it is computed from the scale
      // passed to the baker), so scaling by `stretch` here too would double-apply it and
      // make close coaches oversized enough to crowd the neighbouring bay and its label.
      const sz = coachSpritePx(coach.radius, camera.zoom, big);
      const lamp = lampLevel(palette.night);
      const hr = (v.heading * Math.PI) / 180;
      const light: VehicleLightSpec = {
        x: v.x,
        y: v.y,
        fx: Math.sin(hr),
        fy: -Math.cos(hr),
        length: 12,
        width: 2.5,
        scale: big * stretch,
        head: true,
        tail: true,
        beamM: v.status === "boarding" ? 0 : SCENE_LIGHT_RULES.roadBeamLengthM,
        lampZ: 1.0,
      };
      drawVehicleBeam(ctx, camera, light, lamp);
      ctx.drawImage(coach.sprite as CanvasImageSource, base.sx - sz / 2, base.sy - sz / 2, sz, sz);
      drawVehicleLamps(ctx, camera, light, lamp);
      return;
    }

    ctx.save();
    ctx.translate(base.sx, base.sy);
    ctx.rotate(angRad);

    // Ground shadow
    ctx.fillStyle = "rgba(10, 18, 28, 0.30)";
    ctx.beginPath();
    ctx.roundRect(-lenPx * 0.5 + 2, -widPx * 0.5 + 2.5, lenPx, widPx, 2.2);
    ctx.fill();

    // Coach lower chassis (side extrusion)
    ctx.fillStyle = livery.stripe;
    ctx.beginPath();
    ctx.roundRect(-lenPx * 0.5, -widPx * 0.5, lenPx, widPx, 2.5);
    ctx.fill();

    // Coach roof lifted in 2.5D
    ctx.translate(0, -liftPx * 0.55);
    ctx.fillStyle = livery.roof;
    ctx.beginPath();
    ctx.roundRect(-lenPx * 0.49, -widPx * 0.48, lenPx * 0.98, widPx * 0.96, 2.4);
    ctx.fill();

    // Signature stripe & rooftop A/C unit
    ctx.fillStyle = livery.stripe;
    ctx.fillRect(-lenPx * 0.44, -widPx * 0.46, lenPx * 0.88, widPx * 0.16);
    ctx.fillRect(-lenPx * 0.44, widPx * 0.30, lenPx * 0.88, widPx * 0.16);

    ctx.fillStyle = palette.night > 0.45 ? "#4C5D73" : "#D4CEC2";
    ctx.beginPath();
    ctx.roundRect(-lenPx * 0.18, -widPx * 0.24, lenPx * 0.34, widPx * 0.48, 1.2);
    ctx.fill();

    // Tinted front windshield
    ctx.fillStyle = isSelected || isHovered ? "#5CC8F0" : "#223347";
    ctx.beginPath();
    ctx.roundRect(lenPx * 0.30, -widPx * 0.40, lenPx * 0.16, widPx * 0.80, 1.5);
    ctx.fill();

    // Headlight beam & brake lights at dusk/night or when boarding
    if (palette.night > 0.2) {
      if (v.status === "boarding") {
        // Warm hazard / boarding brake glow
        ctx.fillStyle = "rgba(255, 110, 82, 0.85)";
        ctx.fillRect(-lenPx * 0.50, -widPx * 0.36, 1.8, widPx * 0.72);
      } else {
        const beam = ctx.createLinearGradient(lenPx * 0.48, 0, lenPx * 1.55, 0);
        beam.addColorStop(0, `rgba(255, 240, 190, ${(0.52 * palette.night).toFixed(2)})`);
        beam.addColorStop(1, "rgba(255, 240, 190, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(lenPx * 0.48, -widPx * 0.26);
        ctx.lineTo(lenPx * 1.55, -widPx * 0.78);
        ctx.lineTo(lenPx * 1.55, widPx * 0.78);
        ctx.lineTo(lenPx * 0.48, widPx * 0.26);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private screenHeadingRad(camera: DioramaCamera, headingDeg: number): number {
    // Convert compass heading (0 = North, 90 = East) into rotated screen angle
    const worldRad = ((headingDeg - 90) * Math.PI) / 180;
    return worldRad + camera.rotation;
  }

  pick(sx: number, sy: number): string | null {
    let best: string | null = null;
    let bestDist = Infinity;
    for (const t of this.hitTargets) {
      const d = Math.hypot(sx - t.sx, sy - t.sy);
      if (d <= t.radius && d < bestDist) {
        best = t.id;
        bestDist = d;
      }
    }
    return best;
  }
}
