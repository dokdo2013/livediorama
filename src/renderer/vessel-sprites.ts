import { shipCategoryKey } from "../i18n";
import { quantisePpm, sharedModelSprites, spriteCastFor, type SpriteResult } from "./models/sprites";
import { drawLampAtFar, lampLevel } from "./diorama/lights";
import { MIN_SHIP_PX } from "./berth-solver";
import { SCENE_LIGHTS } from "../design-system/scene-tokens";
import type { DioramaCamera } from "../core/camera";
import type { LocalProjection } from "../core/projection";
import type { ResolvedMapPalette } from "./palette";
import type { RenderedVessel, ShipCategory, VesselRecord } from "../types/diorama";
import { HULL_MODEL, applyLivery, classifyHull, operatorLivery, withFunnelMarks, type HullClass } from "./vessel-liveries";

const DEFAULT_SIZE: Record<ShipCategory, { length: number; beam: number }> = {
  cargo: { length: 135, beam: 22 },
  tanker: { length: 115, beam: 19 },
  passenger: { length: 145, beam: 24 },
  tug: { length: 34, beam: 11 },
  fishing: { length: 28, beam: 8 },
  pleasure: { length: 20, beam: 6 },
  other: { length: 48, beam: 12 },
};

const CONTAINER_PALETTE = [
  "#c94a38",
  "#2b6cb0",
  "#d69e2e",
  "#2f855a",
  "#4a5568",
  "#dd6b20",
  "#319795",
];

/** Color of the hull side seen below the deck in the tilted view. */
const HULL_SIDE_COLOR: Record<ShipCategory, string> = {
  cargo: "#17212c",
  tanker: "#5a1d19",
  passenger: "#b9c4d2",
  tug: "#9a5a06",
  fishing: "#1f3a4d",
  pleasure: "#c7d0db",
  other: "#2a3644",
};

/** Hull height above water as a fraction of on-screen length. */
const FREEBOARD_RATIO: Record<ShipCategory, number> = {
  cargo: 0.07,
  tanker: 0.045,
  passenger: 0.1,
  tug: 0.12,
  fishing: 0.1,
  pleasure: 0.09,
  other: 0.07,
};

/** Raised deckhouse per ship type, in hull-local fractions (from: -1 bow .. 1 stern). */
const DECKHOUSE: Partial<
  Record<ShipCategory, { from: number; len: number; width: number; rise: number; top: string; side: string; funnel?: string }>
> = {
  cargo: { from: 0.52, len: 0.17, width: 0.72, rise: 0.09, top: "#f1f5f9", side: "#b8c2cc", funnel: "#c2410c" },
  tanker: { from: 0.64, len: 0.18, width: 0.7, rise: 0.08, top: "#f8fafc", side: "#bcc5cf", funnel: "#1d4ed8" },
  passenger: { from: -0.48, len: 0.68, width: 0.62, rise: 0.07, top: "#ffffff", side: "#c9d3de", funnel: "#dc2626" },
  tug: { from: -0.3, len: 0.3, width: 0.55, rise: 0.16, top: "#f8fafc", side: "#b9c2cc", funnel: "#1e293b" },
};

const CARGO_HULLS = ["#2b394a", "#1f3a6e", "#8c2f2a", "#1d5c4a", "#30363d", "#c8442e", "#3a6ea5"];
const TANKER_HULLS = ["#8c322c", "#22262b", "#1f3a6e", "#b3402f"];
const FISHING_HULLS = ["#1f5f8a", "#2f7d4f", "#f1f1ee", "#c8442e"];
/** Ro-ro trailers and their boxes: mostly white and grey curtainsiders, a few coloured. */
const TRAILERS = ["#e8e8e4", "#c9ced3", "#f1f1ee", "#9aa3ab", "#2d6a9f", "#c84b3e", "#dfe3e6"];
const FUNNELS = ["#1f3a6e", "#c8442e", "#e2b93b", "#1d5c4a", "#f1f1ee", "#22262b", "#d6337f"];

/**
 * 3D model and paint for a vessel: hull class from AIS type, name and size; operator livery
 * from the name (docs/fidelity/vessel-liveries.md); otherwise a stable generic paint per ship.
 */
export function shipModel(
  cat: ShipCategory,
  length: number,
  seed: number,
  name?: string,
  beam = 0,
  /** Berth-schedule facts: the line code, and that the call is at a container terminal; the ship's MMSI. */
  berth?: { carrier?: string; container?: boolean; mmsi?: number }
): { name: string; colors: Record<string, string>; cls: HullClass; livery: string } {
  // Ships of one line share their generic paint (a line's fleet is painted alike).
  const paint = berth?.carrier ? hashInt(`line:${berth.carrier.toUpperCase()}`) : seed;
  const pick = (list: readonly string[], salt: number): string => list[(paint + salt) % list.length];
  const funnel = pick(FUNNELS, 3);
  const cls = classifyHull(cat, name, length, beam || length * 0.15, seed, berth?.container);
  let colors: Record<string, string>;
  switch (cls) {
    case "tanker":
      colors = { hull: pick(TANKER_HULLS, 0), funnel };
      break;
    case "ferry":
    case "cruise":
      colors = { hull: "#f4f6f8", boot: "#1d4ed8", funnel: pick(FUNNELS, 1) };
      break;
    case "roro":
      colors = { hull: pick(CARGO_HULLS, 1), house: "#f1f1ee", funnel, band: "#30363d" };
      for (let i = 0; i < 6; i++) colors[`c${i}`] = TRAILERS[(seed + i * 3) % TRAILERS.length];
      break;
    case "pctc":
      colors = { hull: pick(CARGO_HULLS, 1), house: pick(["#f1f1ee", "#e4e7ea", "#1f3a6e"], 2), funnel };
      break;
    case "tug":
      colors = { hull: "#22262b", funnel: pick(FUNNELS, 2), house: "#f3ead2" };
      break;
    case "fishing":
      colors = { hull: pick(FISHING_HULLS, 0) };
      break;
    case "barge":
      colors = { hull: pick(["#22262b", "#1f3a6e", "#2b394a", "#30363d"], 0), house: "#f1f1ee", hatch: pick(["#6d7378", "#2d5f3f", "#8c2f2a"], 1) };
      break;
    case "small":
      colors =
        cat === "pleasure" || cat === "passenger"
          ? { hull: "#f4f6f8", boot: cat === "pleasure" ? "#30363d" : "#1d4ed8" }
          : { hull: "#30363d", house: "#e8c545" };
      break;
    default:
      colors = { hull: pick(CARGO_HULLS, cat === "other" ? 2 : 0), funnel };
  }
  const livery = operatorLivery(name, cls, berth?.carrier, berth?.mmsi);
  const generic = cls === "roro" ? TRAILERS : CONTAINER_PALETTE;
  if (livery) applyLivery(colors, livery, paint, generic);
  else withFunnelMarks(colors);
  return { name: livery?.model ?? HULL_MODEL[cls], colors, cls, livery: livery ? `${livery.id}:${paint % generic.length}` : `${cls}:${paint % 1000}` };
}

function shipSprite(
  v: RenderedVessel,
  cat: ShipCategory,
  length: number,
  beam: number,
  camera: DioramaCamera,
  night: boolean,
  lengthPx: number,
  cast?: { dx: number; dy: number; strength?: number }
): SpriteResult | null {
  const sprites = sharedModelSprites();
  const seed = hashInt(String(v.mmsi || v.name || "ship"));
  const fromSchedule = v.source === "berth_schedule";
  const spec = shipModel(cat, length, seed, v.name, beam, {
    carrier: v.carrier,
    // Every call in the official berth schedules is at a container terminal.
    container: fromSchedule,
    mmsi: v.mmsi || undefined,
  });
  const model = sprites.library.get(spec.name);
  if (!model) return null;
  const q = (n: number): number => Math.round(n * 20) / 20;
  const sl = q(length / model.length);
  const sb = q(beam / model.width);
  const sh = q(Math.max(0.7, Math.min(1.5, (sl + sb) / 2)));
  const h = ((v.heading || 0) * Math.PI) / 180;
  const d = camera.toScreenGround(Math.sin(h), -Math.cos(h));
  return sprites.get(spec.name, {
    angle: Math.atan2(d.y, d.x),
    pitch: camera.pitch,
    lift: camera.lift,
    ppm: quantisePpm(Math.min(6, Math.max(0.35, (lengthPx / length) * 2))),
    scale: [sl, sb, sh],
    colors: spec.colors,
    livery: spec.livery,
    night,
    lit: true,
    cast,
  });
}

function hashInt(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Longest plausible hull per AIS category (m); longer reports are data errors. */
const MAX_PLAUSIBLE_LENGTH: Record<ShipCategory, number> = {
  cargo: 400,
  tanker: 400,
  passenger: 365,
  tug: 90,
  fishing: 150,
  pleasure: 140,
  other: 400,
};

/**
 * Hull length and beam to draw. AIS dimension fields saturate at 511 m (bow + stern) and 63 m
 * (port + starboard) when unset, and some transponders report nonsense for their type; those
 * fall back to the category's typical size.
 */
export function getEffectiveDimensions(
  vessel: Pick<VesselRecord, "shipType" | "length" | "beam"> & { displayBeam?: number }
): {
  length: number;
  beam: number;
  cat: ShipCategory;
} {
  const cat = shipCategoryKey(vessel.shipType);
  const def = DEFAULT_SIZE[cat] ?? DEFAULT_SIZE.other;
  const rawL = Number(vessel.length) || 0;
  const rawB = Number(vessel.beam) || 0;
  const lengthOk = rawL >= 12 && rawL < 460 && rawL <= MAX_PLAUSIBLE_LENGTH[cat];
  const length = lengthOk ? rawL : def.length;
  const beamOk = lengthOk && rawB >= 4 && rawB < 63 && rawB <= length * 0.6;
  let beam = beamOk ? rawB : Math.max(def.beam * (lengthOk ? Math.min(1.6, length / def.length) : 1), length * 0.14);
  beam = Math.min(beam, 62);
  if (vessel.displayBeam && vessel.displayBeam < beam) beam = vessel.displayBeam;
  return { length, beam, cat };
}

interface HitTarget {
  id: string;
  sx: number;
  sy: number;
  radius: number;
}

export interface LabelCandidate {
  id: string;
  text: string;
  px: number;
  py: number;
  width: number;
  height: number;
  priority: number;
  isSelected: boolean;
  /** Draw a solid background behind the text. A runway name sits on its own pavement, where the
   *  white centreline draws straight through the glyphs. */
  pill?: boolean;
}

export interface PlacedLabel extends LabelCandidate {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Pure screen-space bounding-box collision filter for vessel labels.
 * Priority: Selected > Hovered > Underway (by speed) > Moored (by length).
 */
export function resolveNonOverlappingLabels(
  candidates: readonly LabelCandidate[],
  paddingPx = 4
): PlacedLabel[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: PlacedLabel[] = [];

  for (const cand of sorted) {
    const x1 = cand.px - cand.width / 2 - paddingPx;
    const y1 = cand.py - cand.height / 2 - paddingPx;
    const x2 = cand.px + cand.width / 2 + paddingPx;
    const y2 = cand.py + cand.height / 2 + paddingPx;

    let collides = false;
    for (const p of placed) {
      if (x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1) {
        collides = true;
        break;
      }
    }
    if (!collides || cand.isSelected) {
      placed.push({ ...cand, x1, y1, x2, y2 });
    }
  }
  return placed;
}

/** A vessel label candidate with fallback spots, tried in order when the first collides. */
export interface VesselLabelCandidate extends LabelCandidate {
  /** Screen point on the hull the leader line points at. */
  ax: number;
  ay: number;
  /** Alternative label centres (the first entry is px, py). */
  spots: Array<{ px: number; py: number }>;
}

export interface PlacedVesselLabel extends PlacedLabel {
  ax: number;
  ay: number;
}

/**
 * Screen-space placement for vessel labels: each label tries its spots in order (above the
 * hull, then beside, then below) and takes the first that does not collide with a label already
 * placed. Selected labels always place at their first spot. Priority order as in
 * resolveNonOverlappingLabels; ties break on id so placement is stable frame to frame.
 */
export function placeVesselLabels(
  candidates: readonly VesselLabelCandidate[],
  paddingPx = 3,
  avoid: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number; id?: string }> = [],
  /** Kept clear when a spot allows it (crane booms), given up before a label is dropped. */
  soft: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }> = [],
  /**
   * Extra preference for a free spot (higher is better): over water, nearer its own hull than
   * any other. Among free spots the best score wins; ties keep the spot order.
   */
  quality?: (cand: VesselLabelCandidate, px: number, py: number) => number
): PlacedVesselLabel[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: PlacedVesselLabel[] = [];
  let self = "";
  const hits = (x1: number, y1: number, x2: number, y2: number): boolean =>
    placed.some((p) => x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1) ||
    avoid.some((p) => p.id !== self && x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1);
  const onSoft = (x1: number, y1: number, x2: number, y2: number): boolean =>
    soft.some((p) => x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1);
  for (const cand of sorted) {
    self = cand.id;
    const box = (i: number) => {
      const { px, py } = cand.spots[i];
      const w = cand.width / 2 + paddingPx;
      const h = cand.height / 2 + paddingPx;
      return { px, py, x1: px - w, y1: py - h, x2: px + w, y2: py + h };
    };
    let pick = cand.isSelected ? 0 : -1;
    if (pick < 0) {
      let best = -Infinity;
      for (let i = 0; i < cand.spots.length; i++) {
        const b = box(i);
        if (hits(b.x1, b.y1, b.x2, b.y2)) continue;
        // Clear of crane booms counts most, then the caller's preferences.
        const score = (onSoft(b.x1, b.y1, b.x2, b.y2) ? 0 : 8) + (quality ? quality(cand, b.px, b.py) : 0);
        if (score > best) {
          best = score;
          pick = i;
        }
      }
    }
    if (pick >= 0) placed.push({ ...cand, ...box(pick) });
  }
  return placed;
}

/** Height of the tallest part above the waterline, as a fraction of hull length (bridge, funnel). */
const TOP_RATIO: Record<ShipCategory, number> = {
  cargo: 0.13,
  tanker: 0.12,
  passenger: 0.17,
  tug: 0.3,
  fishing: 0.3,
  pleasure: 0.25,
  other: 0.15,
};

export class VesselRenderer {
  projection: LocalProjection;
  hitTargets: HitTarget[] = [];
  /** Labels collected by draw(), painted by drawLabels() after cranes, buildings and weather. */
  private pendingLabels: VesselLabelCandidate[] = [];
  /** Screen boxes of the hulls drawn this frame: other ships' labels keep off them. */
  private hullRects: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  setProjection(projection: LocalProjection): void {
    this.projection = projection;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    vessels: readonly RenderedVessel[],
    palette: ResolvedMapPalette,
    opts: {
      selectedId: string | null;
      hoveredId: string | null;
      nowSec: number;
      /** Scene sun, world axes. The hull's own shadow is baked along it, so it is not fixed south-east. */
      cast?: { dx: number; dy: number; strength?: number };
      /**
       * Water test in world metres. AIS positions are radio fixes and sit a few metres off true, but
       * some are far enough inland that the hull resolves on the land: a Singapore Strait review measured
       * "TRANSLUB and GLORY end inside the island ... vessels resolve onto land". A vessel whose centre
       * is not on water and has no water within one hull length is not drawn.
       */
      isWater?: (x: number, y: number) => boolean;
    }
  ): void {
    const { selectedId, hoveredId, nowSec } = opts;
    this.hitTargets = [];
    // Rotate the sun's world-space shadow offset into screen-ground axes once for the whole draw.
    const hullCast = spriteCastFor(opts.cast, (dx, dy) => camera.toScreenGround(dx, dy));

    // 1. Selected vessel 6h historical track
    const selected = vessels.find((v) => v.id === selectedId);
    if (selected && Array.isArray(selected.track) && selected.track.length >= 2) {
      ctx.save();
      camera.applyGroundTransform(ctx);

      ctx.beginPath();
      selected.track.forEach(([lon, lat], i) => {
        const p = this.projection.lonLatToWorld(lon, lat);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle =
        palette.night > 0.45 ? "rgba(92, 200, 240, 0.78)" : "rgba(11, 110, 135, 0.72)";
      ctx.lineWidth = Math.max(2.2 / camera.zoom, 5);
      ctx.setLineDash([12 / camera.zoom, 8 / camera.zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Wake trails
    ctx.save();
    camera.applyGroundTransform(ctx);

    for (const v of vessels) {
      if (!v.wake || v.wake.length < 2 || v.sog <= 0.4) continue;
      for (let i = 1; i < v.wake.length; i++) {
        const t = i / v.wake.length;
        ctx.strokeStyle =
          palette.night > 0.5
            ? `rgba(170, 220, 255, ${t * 0.28})`
            : `rgba(255, 255, 255, ${t * 0.58})`;
        ctx.lineWidth = Math.max(2.5 / camera.zoom, 6 * t);
        ctx.beginPath();
        ctx.moveTo(v.wake[i - 1][0], v.wake[i - 1][1]);
        ctx.lineTo(v.wake[i][0], v.wake[i][1]);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Vessels + collect candidate callout labels (painted later by drawLabels)
    this.pendingLabels = [];
    this.hullRects = [];
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';

    for (const v of vessels) {
      // A fix that resolves inland is not drawn: see the isWater note on the draw options.
      if (opts.isWater && !opts.isWater(v.x, v.y)) {
        const reach = Math.max(80, (v.length || 40) * 1.2);
        let wet = false;
        for (let k = 0; k < 12 && !wet; k++) {
          const a = (k / 12) * Math.PI * 2;
          if (opts.isWater(v.x + Math.cos(a) * reach, v.y + Math.sin(a) * reach)) wet = true;
        }
        if (!wet) continue;
      }
      // The centre test above cannot catch a hull that straddles the shoreline: the centre sits on
      // water (or just off it) while the bow or quarter crosses the quay. The Singapore Strait review
      // measured exactly that - "the red vessel overlaps the north pier edge", "the tanker lies on the
      // sand edge" - and widening the centre search (80 -> 250 m) changed nothing (2026-12-10).
      // So the hull's own footprint is tested: if the bow, stern and both quarters are all on land,
      // the ship is not drawn. One wet corner keeps it, which is what a berth along a quay looks like.
      if (opts.isWater) {
        const dims = getEffectiveDimensions(v);
        const hl = (dims.length || 40) / 2;
        const hb = (dims.beam || 12) / 2;
        const heading = (v.heading ?? 0) * (Math.PI / 180);
        const ux = Math.sin(heading);
        const uy = -Math.cos(heading);
        const px = -uy;
        const py = ux;
        // A sparse six-point sample still let a hull through when only a middle section of one side
        // crossed the bank (review: "KHATIM still straddles the shoreline"). Sample a 5 x 3 grid along
        // and across the hull so any wet part of it keeps the ship; an all-dry footprint is dropped.
        let wet = false;
        for (let i = 0; i <= 4 && !wet; i++) {
          const a = -hl + (hl * 2 * i) / 4;
          for (let j = -1; j <= 1 && !wet; j++) {
            const b = (hb * j) / 1;
            if (opts.isWater(v.x + ux * a + px * b, v.y + uy * a + py * b)) wet = true;
          }
        }
        if (!wet) continue;
      }
      const { sx, sy } = camera.worldToScreen(v.x, v.y);
      const { length, beam, cat } = getEffectiveDimensions(v);
      // Small craft keep a readable minimum, but only as far as the hull stays clear of the quay
      // and its neighbours (drawScale): a marina clump of boats is drawn nearer its real size.
      const trueLen = length * camera.zoom;
      const wantLen = Math.max(MIN_SHIP_PX, trueLen);
      const scaleLen = v.drawScale !== undefined ? Math.min(wantLen, trueLen * Math.max(1, v.drawScale)) : wantLen;
      const scaleBeam =
        v.drawScale !== undefined
          ? Math.max(1.2, Math.min(scaleLen * 0.44, beam * camera.zoom * (scaleLen / Math.max(1e-6, trueLen))))
          : Math.max(4.4, Math.min(scaleLen * 0.44, beam * camera.zoom));
      const margin = Math.max(120, scaleLen * 0.8 + 40);
      if (
        sx < -margin ||
        sx > camera.viewportW + margin ||
        sy < -margin ||
        sy > camera.viewportH + margin
      ) {
        continue;
      }

      const isSelected = v.id === selectedId;
      const isHovered = v.id === hoveredId;

      this.hitTargets.push({
        id: v.id,
        sx,
        sy,
        radius: Math.max(14, scaleLen * 0.6),
      });

      ctx.save();
      ctx.translate(sx, sy);

      if (isSelected || isHovered) {
        const pulse = isSelected ? 1 + Math.sin(nowSec * 4) * 0.08 : 1;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(18, scaleLen * 0.72) * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected
          ? palette.night > 0.45
            ? "#5CC8F0"
            : "#0B6E87"
          : "rgba(255,255,255,0.85)";
        ctx.lineWidth = isSelected ? 2.4 : 1.5;
        ctx.stroke();
      }

      // Real 3D ship model stretched to the vessel's reported length and beam.
      const ship = shipSprite(
        v,
        cat,
        length,
        beam,
        camera,
        palette.night > 0.35,
        scaleLen,
        hullCast
      );
      if (ship) {
        const sz = ship.radius * 2 * (scaleLen / length);
        ctx.drawImage(ship.sprite as CanvasImageSource, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
        // Navigation lights where the rules put them: red to port, green to starboard,
        // white masthead forward of them and a white stern light.
        const lamp = lampLevel(palette.night);
        if (lamp > 0.02) {
          const hr = ((v.heading || 0) * Math.PI) / 180;
          const k = scaleLen / (length * camera.zoom);
          const at = { x: v.x, y: v.y, fx: Math.sin(hr), fy: -Math.cos(hr), length, width: beam, scale: k };
          const deck = Math.max(3, length * 0.07);
          const r = Math.max(0.5, length * 0.012);
          drawLampAtFar(ctx, camera, at, -length * 0.22, -beam * 0.5, deck, r, SCENE_LIGHTS.navPort, lamp);
          drawLampAtFar(ctx, camera, at, -length * 0.22, beam * 0.5, deck, r, SCENE_LIGHTS.navStarboard, lamp);
          drawLampAtFar(ctx, camera, at, -length * 0.18, 0, deck * 2.4, r * 1.2, SCENE_LIGHTS.navWhite, lamp);
          drawLampAtFar(ctx, camera, at, -length * 0.5, 0, deck * 0.8, r * 0.9, SCENE_LIGHTS.navWhite, lamp * 0.8);
          if (length >= 50) drawLampAtFar(ctx, camera, at, length * 0.42, 0, deck * 1.6, r, SCENE_LIGHTS.navWhite, lamp * 0.9);
        }
      } else {
      // Lay the hull on the tilted, rotated ground plane.
      const hullAngle = ((v.heading || 0) * Math.PI) / 180 + camera.rotation;
      ctx.scale(1, camera.pitch);
      ctx.rotate(hullAngle);

      // Soft water shadow
      ctx.save();
      ctx.translate(2.5, 3.2);
      this.traceHull(ctx, scaleLen, scaleBeam);
      ctx.fillStyle = "rgba(8, 22, 34, 0.34)";
      ctx.fill();
      ctx.restore();

      if (v.sog > 0.6) {
        ctx.strokeStyle =
          palette.night > 0.5 ? "rgba(180,230,255,0.45)" : "rgba(255,255,255,0.8)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-scaleBeam * 0.65, -scaleLen * 0.15);
        ctx.quadraticCurveTo(0, -scaleLen * 0.58, scaleBeam * 0.65, -scaleLen * 0.15);
        ctx.stroke();
      }

      // Freeboard: stack hull slices straight up the screen, then put the deck on top.
      const freeboard =
        camera.lift > 0.01 ? Math.max(1.6, Math.min(11, scaleLen * FREEBOARD_RATIO[cat])) * camera.lift : 0;
      const lx = -Math.sin(hullAngle) / camera.pitch;
      const ly = -Math.cos(hullAngle) / camera.pitch;
      if (freeboard > 0) {
        const slices = Math.max(2, Math.min(7, Math.ceil(freeboard / 1.4)));
        ctx.fillStyle = HULL_SIDE_COLOR[cat];
        for (let i = 0; i < slices; i++) {
          const k = (freeboard * i) / slices;
          ctx.save();
          ctx.translate(lx * k, ly * k);
          this.traceHull(ctx, scaleLen, scaleBeam);
          ctx.fill();
          ctx.restore();
        }
        ctx.translate(lx * freeboard, ly * freeboard);
      }

      this.drawVesselBody(ctx, scaleLen, scaleBeam, cat, v, palette);

      // Deckhouse and funnel rise above the deck as stacked slabs.
      const house = DECKHOUSE[cat];
      if (house && freeboard > 0 && scaleLen > 22) {
        const rise = Math.max(2, Math.min(16, scaleLen * house.rise)) * camera.lift;
        const hw = scaleBeam * house.width * 0.5;
        const y0 = (scaleLen / 2) * house.from;
        const hl = scaleLen * house.len;
        const slabs = Math.max(2, Math.min(8, Math.ceil(rise / 1.3)));
        for (let i = 0; i <= slabs; i++) {
          const k = (rise * i) / slabs;
          ctx.fillStyle = i === slabs ? house.top : house.side;
          ctx.fillRect(-hw + lx * k, y0 + ly * k, hw * 2, hl);
        }
        if (house.funnel) {
          const fw = Math.max(1.6, scaleBeam * 0.2);
          const fy = y0 + hl * 0.55;
          for (let i = 0; i <= slabs + 3; i++) {
            const k = (rise * (i + slabs)) / slabs;
            ctx.fillStyle = i >= slabs + 2 ? "#1f262e" : house.funnel;
            ctx.fillRect(-fw / 2 + lx * k, fy + ly * k, fw, fw);
          }
        }
      }

      if (palette.night > 0.28) {
        const a = Math.min(1, palette.night * 1.1);
        const dot = (dx: number, dy: number, rgb: string) => {
          const g = ctx.createRadialGradient(dx, dy, 0.5, dx, dy, 7);
          g.addColorStop(0, `rgba(${rgb},${a})`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(dx, dy, 7, 0, Math.PI * 2);
          ctx.fill();
        };
        dot(-scaleBeam * 0.45, -scaleLen * 0.1, "255,70,70");
        dot(scaleBeam * 0.45, -scaleLen * 0.1, "60,235,120");
        dot(0, -scaleLen * 0.38, "255,248,210");
      }

      ctx.restore();
      }

      // Screen extent of the hull and its superstructure, in the sprite's (possibly
      // enlarged) scale: labels sit right on top of their ship and keep off the others.
      const k = scaleLen / (length * camera.zoom);
      const hr = ((v.heading || 0) * Math.PI) / 180;
      const fx = Math.sin(hr);
      const fy = -Math.cos(hr);
      const top = length * TOP_RATIO[cat];
      let minY = 0;
      let maxY = 0;
      let minX = 0;
      let maxX = 0;
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const wx = v.x + (fx * a * length) / 2 - (fy * b * beam) / 2;
        const wy = v.y + (fy * a * length) / 2 + (fx * b * beam) / 2;
        const g = camera.worldToScreen(wx, wy, 0);
        const t = camera.worldToScreen(wx, wy, top * 0.6);
        minY = Math.min(minY, (t.sy - sy) * k, (g.sy - sy) * k);
        maxY = Math.max(maxY, (g.sy - sy) * k);
        minX = Math.min(minX, (g.sx - sx) * k, (t.sx - sx) * k);
        maxX = Math.max(maxX, (g.sx - sx) * k, (t.sx - sx) * k);
      }
      this.hullRects.push({ id: v.id, x1: sx + minX, y1: sy + minY, x2: sx + maxX, y2: sy + maxY });

      const showLabel =
        isSelected || isHovered || v.sog > 0.8 || (camera.zoom > 0.26 && length >= 70);
      if (showLabel) {
        const speedTag = v.sog > 0.4 ? ` · ${v.sog.toFixed(1)}kt` : "";
        const text = `${v.name}${speedTag}`;
        const tw = ctx.measureText(text).width + 12;
        const priority = isSelected
          ? 1000
          : isHovered
            ? 800
            : v.sog > 0.8
              ? 400 + v.sog * 10
              : 100 + length * 0.2;
        const h = 18;
        const gap = 7;
        const above = sy + minY - gap - h / 2;
        const below = sy + maxY + gap + h / 2;
        const side = tw / 2 + Math.max(10, (maxY - minY) * 0.3);
        this.pendingLabels.push({
          id: v.id,
          text,
          px: sx,
          py: above,
          width: tw,
          height: h,
          priority,
          isSelected,
          ax: sx,
          ay: sy + minY * 0.55,
          spots: [
            { px: sx, py: above },
            { px: sx + side, py: above + h * 0.4 },
            { px: sx - side, py: above + h * 0.4 },
            { px: sx, py: below },
            { px: sx, py: above - h - 4 },
            // Further out, for a ship boxed in by cranes or neighbours.
            { px: sx + side + tw * 0.6, py: above - h * 0.6 },
            { px: sx - side - tw * 0.6, py: above - h * 0.6 },
            { px: sx, py: below + h + 6 },
            { px: sx, py: above - 2 * h - 10 },
          ],
        });
      }
    }
  }

  /**
   * Vessel name labels: the last thing drawn over the harbour, so quay cranes, sheds and
   * weather never hide them. A short leader ties each label to its hull.
   */
  drawLabels(
    ctx: CanvasRenderingContext2D,
    palette: ResolvedMapPalette,
    avoid: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }> = [],
    view?: { viewportW: number; viewportH: number },
    panels: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }> = [],
    soft: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }> = [],
    /** True when a screen point lies over water (labels prefer the water to the quay apron). */
    overWater?: (sx: number, sy: number) => boolean
  ): void {
    const labelFont = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    let pending = this.pendingLabels;
    // HUD panels sit over the canvas: a ship hidden behind one gets no label, and the others'
    // labels keep out from under them.
    if (panels.length) {
      pending = pending.filter((c) => !panels.some((p) => c.ax >= p.x1 && c.ax <= p.x2 && c.ay >= p.y1 && c.ay <= p.y2));
      avoid = [...avoid, ...panels];
    }
    if (view) {
      // A ship whose hull point is off screen gets no label (it would pin to the edge with no
      // ship under it). Labels of ships on screen slide in from the edge rather than being cut.
      const fit = (c: VesselLabelCandidate, p: { px: number; py: number }) => ({
        px: Math.max(c.width / 2 + 4, Math.min(view.viewportW - c.width / 2 - 4, p.px)),
        py: Math.max(c.height / 2 + 4, Math.min(view.viewportH - c.height / 2 - 4, p.py)),
      });
      pending = pending
        .filter((c) => c.ax >= 0 && c.ax <= view.viewportW && c.ay >= 0 && c.ay <= view.viewportH)
        .map((c) => {
          const spots = c.spots.map((p) => fit(c, p));
          return { ...c, px: spots[0].px, py: spots[0].py, spots };
        });
    }
    // Hull centres: a label should sit nearer its own ship than any other, so two moored
    // neighbours' names never swap.
    const hulls = this.hullRects.map((r) => ({ id: r.id, x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 }));
    const quality = (c: VesselLabelCandidate, px: number, py: number): number => {
      const own = Math.hypot(px - c.ax, py - c.ay);
      let nearestOther = Infinity;
      for (const hc of hulls) if (hc.id !== c.id) nearestOther = Math.min(nearestOther, Math.hypot(px - hc.x, py - hc.y));
      return (own < nearestOther ? 4 : 0) + (overWater && overWater(px, py) ? 2 : 0);
    };
    const placedLabels = placeVesselLabels(pending, 3, [...avoid, ...this.hullRects], soft, quality);
    this.pendingLabels = [];
    const night = palette.night > 0.45;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = labelFont;
    // Leader lines first, so a label box never sits under another label's line.
    ctx.lineWidth = 1;
    for (const lbl of placedLabels) {
      const bx = Math.max(lbl.px - lbl.width / 2 + 4, Math.min(lbl.px + lbl.width / 2 - 4, lbl.ax));
      const by = lbl.ay < lbl.py ? lbl.py - lbl.height / 2 : lbl.py + lbl.height / 2;
      if (Math.hypot(bx - lbl.ax, by - lbl.ay) < 3) continue;
      ctx.strokeStyle = night ? "rgba(230, 239, 248, 0.7)" : "rgba(27, 38, 51, 0.55)";
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(lbl.ax, lbl.ay);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(lbl.ax, lbl.ay, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const lbl of placedLabels) {
      ctx.font = labelFont;

      if (lbl.isSelected) {
        ctx.fillStyle = night ? "#5CC8F0" : "#0B6E87";
      } else {
        ctx.fillStyle = night ? "rgba(14, 24, 38, 0.92)" : "rgba(251, 248, 241, 0.94)";
      }

      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();

      ctx.strokeStyle = lbl.isSelected
        ? "transparent"
        : night
          ? "rgba(52, 73, 106, 0.9)"
          : "rgba(201, 191, 174, 0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = lbl.isSelected ? (night ? "#06202C" : "#FFFFFF") : night ? "#E6EFF8" : "#1B2633";
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();
  }

  private traceHull(ctx: CanvasRenderingContext2D, len: number, beam: number): void {
    const hl = len / 2;
    const hb = beam / 2;
    ctx.beginPath();
    ctx.moveTo(0, -hl);
    ctx.quadraticCurveTo(hb * 1.02, -hl * 0.55, hb, -hl * 0.15);
    ctx.lineTo(hb * 0.92, hl * 0.78);
    ctx.quadraticCurveTo(hb * 0.75, hl, 0, hl);
    ctx.quadraticCurveTo(-hb * 0.75, hl, -hb * 0.92, hl * 0.78);
    ctx.lineTo(-hb, -hl * 0.15);
    ctx.quadraticCurveTo(-hb * 1.02, -hl * 0.55, 0, -hl);
    ctx.closePath();
  }

  private drawVesselBody(
    ctx: CanvasRenderingContext2D,
    len: number,
    beam: number,
    cat: ShipCategory,
    vessel: RenderedVessel,
    palette: ResolvedMapPalette
  ): void {
    const seed = hashInt(String(vessel.mmsi || vessel.name || "ship"));
    const hl = len / 2;
    const hb = beam / 2;

    if (cat === "passenger") {
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-hb * 0.65, -hl * 0.48, beam * 0.65, len * 0.68);
      ctx.fillStyle = palette.night > 0.35 ? "#fde68a" : "#2563eb";
      ctx.fillRect(-hb * 0.56, -hl * 0.52, beam * 0.56, Math.max(2.2, len * 0.08));
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-hb * 0.25, hl * 0.08, beam * 0.25, Math.max(3, len * 0.14));
      return;
    }

    if (cat === "cargo") {
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#2b394a";
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      const rows = Math.max(2, Math.min(6, Math.floor(len / 9)));
      const boxW = beam * 0.36;
      const boxH = (len * 0.58) / rows;
      for (let r = 0; r < rows; r++) {
        const y = -hl * 0.52 + r * boxH;
        ctx.fillStyle = CONTAINER_PALETTE[(seed + r * 3) % CONTAINER_PALETTE.length];
        ctx.fillRect(-hb * 0.78, y, boxW, Math.max(2, boxH - 1.2));
        ctx.fillStyle = CONTAINER_PALETTE[(seed + r * 5 + 2) % CONTAINER_PALETTE.length];
        ctx.fillRect(hb * 0.06, y, boxW, Math.max(2, boxH - 1.2));
      }
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(-hb * 0.72, hl * 0.26, beam * 0.72, Math.max(3.5, len * 0.17));
      return;
    }

    if (cat === "tanker") {
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#8c322c";
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = Math.max(1, beam * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, -hl * 0.6);
      ctx.lineTo(0, hl * 0.35);
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-hb * 0.7, hl * 0.32, beam * 0.7, Math.max(3.5, len * 0.18));
      return;
    }

    if (cat === "tug") {
      this.traceHull(ctx, len, beam);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-hb * 0.5, -hl * 0.22, beam * 0.5, len * 0.35);
      return;
    }

    this.traceHull(ctx, len, beam);
    ctx.fillStyle = cat === "fishing" ? "#38bdf8" : "#cbd5e1";
    ctx.fill();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-hb * 0.45, -hl * 0.12, beam * 0.45, len * 0.28);
  }

  pick(sx: number, sy: number): string | null {
    let best: string | null = null;
    let bestDist = Infinity;
    for (const item of this.hitTargets) {
      const d = Math.hypot(sx - item.sx, sy - item.sy);
      if (d <= item.radius && d < bestDist) {
        best = item.id;
        bestDist = d;
      }
    }
    return best;
  }
}
