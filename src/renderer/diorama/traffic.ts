import type { DioramaCamera } from "../../core/camera";
import type { ResolvedMapPalette } from "../palette";
import { hash01, heightScale } from "./geometry";
import { paintBoxes, SpriteCache, type ModelBox } from "./boxes";
import { pointAlong, type Chain } from "./polyline";
import { GENERIC_REGION, pickVariant, type RegionStyle } from "../../regions";
import { quantisePpm, sharedModelSprites } from "../models/sprites";
import { drawVehicleBeam, drawVehicleLamps, lampLevel, type VehicleLightSpec } from "./lights";
import { SCENE_LIGHT_RULES } from "../../design-system/scene-tokens";
import type { TrafficDemand } from "../../core/traffic-demand";

/** Which 3D model and livery a traffic vehicle uses. `part` is the car index within a train. */
export function trafficModel(
  kind: VehicleKind,
  color: string,
  accent: string | undefined,
  label: readonly [string, string],
  part = 0,
  parts = 1
): { name: string; colors: Record<string, string>; flip?: boolean } {
  switch (kind) {
    case "sedan":
      return { name: "car-sedan", colors: { body: color } };
    case "suv":
      return { name: "car-suv", colors: { body: color } };
    case "van":
      return { name: "car-van", colors: { body: color } };
    case "taxi":
      return { name: "car-taxi", colors: { body: color, sign: accent ?? "#ffd84a" } };
    case "bus":
      return /coach|intercity/i.test(label[0])
        ? { name: "bus-coach", colors: { body: color, accent: accent ?? "#1e78c8" } }
        : { name: "bus-city", colors: { body: color, accent: accent ?? "#f4f6f8" } };
    case "truck":
      if (/yard tractor/i.test(label[0])) return { name: "truck-container-20", colors: { cab: color, box: "#8c2f2a" } };
      if (/container/i.test(label[0])) return { name: "truck-container-40", colors: { box: color } };
      return { name: "truck-box", colors: { box: color } };
    case "tanker":
      return { name: "truck-tank", colors: { cab: "#f2f0ea", box: color } };
    case "ktx":
      if (part === 0) return { name: "train-ktx-power", colors: {} };
      if (part === parts - 1) return { name: "train-ktx-power", colors: {}, flip: true };
      return { name: "train-ktx-car", colors: {} };
    case "freight":
      if (part === 0) return { name: "train-loco", colors: { body: "#c83e37", stripe: "#f0ece4", nose: "#1d4e89" } };
      return { name: "train-container-wagon", colors: { load: color } };
  }
}

/**
 * Ambient road and rail traffic. Not live data: every vehicle is a
 * deterministic function of the clock (slot i on a lane sits at
 * speed * t + i * spacing), so nothing is stored or stepped per frame and a
 * vehicle keeps its identity for the whole drive along a stitched road.
 */

export type VehicleKind = "sedan" | "suv" | "taxi" | "van" | "bus" | "truck" | "tanker" | "ktx" | "freight";

const FREIGHT_COLORS = ["#c84b3e", "#2d6a9f", "#d89228", "#357a5c", "#4b5a72", "#b75e3c"];
const GLASS = "#27323d";

const LABELS: Record<VehicleKind, [string, string]> = {
  sedan: ["Car", "승용차"],
  suv: ["SUV", "SUV"],
  taxi: ["Taxi", "택시"],
  van: ["Van", "승합차"],
  bus: ["City bus", "시내버스"],
  truck: ["Container truck", "컨테이너 트럭"],
  tanker: ["Tank truck", "탱크로리"],
  ktx: ["High-speed train", "고속열차"],
  freight: ["Container freight train", "컨테이너 화물열차"],
};

export function vehicleLabel(kind: VehicleKind): [string, string] {
  return LABELS[kind];
}

/** Box model of a vehicle, nose toward +f. Returns the boxes and the model's half length. */
export function vehicleModel(
  kind: VehicleKind,
  color: string,
  accent?: string
): { boxes: ModelBox[]; half: number } {
  const b = (f: number, hl: number, hw: number, z0: number, z1: number, top: string, side = top): ModelBox => ({
    f,
    r: 0,
    hl,
    hw,
    z0,
    z1,
    top,
    side,
  });
  switch (kind) {
    case "sedan":
      return { half: 2.3, boxes: [b(0, 2.3, 0.9, 0.25, 0.9, color), b(-0.25, 1.15, 0.8, 0.9, 1.45, color, GLASS)] };
    case "taxi":
      return {
        half: 2.3,
        boxes: [
          b(0, 2.3, 0.9, 0.25, 0.9, color),
          b(-0.25, 1.15, 0.8, 0.9, 1.45, color, GLASS),
          b(-0.2, 0.22, 0.4, 1.45, 1.7, accent ?? "#ffd84a"),
        ],
      };
    case "suv":
      return { half: 2.4, boxes: [b(0, 2.4, 0.95, 0.3, 1.05, color), b(-0.35, 1.6, 0.88, 1.05, 1.75, color, GLASS)] };
    case "van":
      return { half: 2.7, boxes: [b(0, 2.7, 1.0, 0.3, 2.0, color), b(2.1, 0.5, 0.92, 1.1, 1.8, GLASS)] };
    case "bus":
      return {
        half: 5.6,
        boxes: [
          b(0, 5.6, 1.25, 0.4, 1.5, color),
          b(0, 5.6, 1.25, 1.5, 2.5, color, GLASS),
          b(0, 5.6, 1.25, 2.5, 3.1, accent ?? "#eef1f2", color),
          b(-1.5, 1.4, 0.7, 3.1, 3.4, "#dfe3e6"),
        ],
      };
    case "truck":
      return {
        half: 8.2,
        boxes: [
          b(-1.2, 7.0, 1.15, 0.6, 1.1, "#2a2f36"),
          b(-1.6, 6.1, 1.22, 1.1, 3.7, color),
          b(6.9, 1.2, 1.2, 0.5, 2.9, "#f2f0ea", "#d7d3ca"),
          b(7.6, 0.4, 1.1, 1.7, 2.6, GLASS),
        ],
      };
    case "tanker":
      return {
        half: 7.6,
        boxes: [
          b(-1.2, 6.4, 1.1, 0.6, 1.1, "#2a2f36"),
          b(-1.4, 5.6, 1.1, 1.1, 3.2, "#c9ced2", "#9aa1a6"),
          b(-1.4, 5.0, 0.6, 3.2, 3.5, "#dfe3e6"),
          b(6.3, 1.2, 1.2, 0.5, 2.9, color),
        ],
      };
    case "ktx":
      return {
        half: 9.7,
        boxes: [
          b(0, 9.7, 1.45, 0.5, 1.9, "#f4f5f6", "#e3e6e9"),
          b(0, 9.7, 1.45, 1.9, 2.6, "#f4f5f6", "#1f3f7a"),
          b(0, 9.7, 1.45, 2.6, 3.7, "#f4f5f6", "#e3e6e9"),
        ],
      };
    case "freight":
      return {
        half: 9.6,
        boxes: [b(0, 9.6, 1.3, 0.6, 1.2, "#3a3f46"), b(0, 6.1, 1.22, 1.2, 3.8, color)],
      };
  }
}

interface Lane {
  chain: Chain;
  /** +1 travels along the chain, -1 against it. */
  dir: 1 | -1;
  offset: number;
  speed: number;
  spacing: number;
  seed: number;
  rail: boolean;
}

interface RoadClass {
  lanes: number;
  speed: number;
  spacing: number;
}

const ROAD_CLASS: Record<string, RoadClass> = {
  motorway: { lanes: 2, speed: 24, spacing: 78 },
  trunk: { lanes: 2, speed: 18, spacing: 92 },
  primary: { lanes: 1, speed: 13, spacing: 88 },
  secondary: { lanes: 1, speed: 10, spacing: 120 },
};

const LANE_W = 3.3;
const MIN_ZOOM = 0.22;
const SPRITE_PPM = 8;
const HEADING_BUCKETS = 72;
const FADE_M = 30;
const TRAIN_CARS = 8;
const CAR_PITCH_M = 20;

export interface TrafficHit {
  sx: number;
  sy: number;
  radius: number;
  kind: VehicleKind;
  label: [string, string];
}

/** Distance from the head of a train back to the centre of car `i`, from the real car lengths (coupled, no gaps). */
export function trainOffset(kind: VehicleKind, i: number, n: number): number {
  if (i === 0) return 0;
  if (kind === "freight") return (19.6 + 14.6) / 2 + 0.6 + (i - 1) * 15.2;
  const first = (22.5 + 18.7) / 2;
  if (i === n - 1) return first * 2 + (n - 3) * 18.7;
  return first + (i - 1) * 18.7;
}

/** Positions (meters along the lane) of the slots currently on a lane (exported for tests). */
export function laneSlots(length: number, speed: number, spacing: number, phase: number, t: number): Array<{ slot: number; along: number }> {
  const s0 = t * speed + phase;
  const out: Array<{ slot: number; along: number }> = [];
  for (let i = Math.ceil(-s0 / spacing); i <= Math.floor((length - s0) / spacing); i++) {
    out.push({ slot: i, along: s0 + i * spacing });
  }
  return out;
}

export class AmbientTraffic {
  private readonly lanes: Lane[] = [];
  private readonly sprites = new SpriteCache();
  /** Vehicles drawn in the last frame, for hover and click. */
  hits: TrafficHit[] = [];

  constructor(
    roadChains: readonly Chain[],
    railChains: readonly Chain[] = [],
    private readonly region: RegionStyle = GENERIC_REGION,
    /**
     * True when a raised-deck vehicle at this world point and height must NOT be drawn because a
     * nearer building covers it.
     *
     * A vehicle on a viaduct is painted in the "deck" layer, after the blocks, so without this test a
     * car drives across a tower face. That is what the GCT review kept measuring after the deck itself
     * was clipped: deck slabs with "a car on each" on the MetLife tower (2026-12-10, #513 and #514).
     * The deck's own passes cannot fix it because vehicles are built here, from the chain's `z`,
     * not from the deck draw call. `null` keeps the old behaviour for scenes that pass nothing.
     */
    private readonly hiddenAt: ((x: number, y: number, z: number) => boolean) | null = null
  ) {
    const side = region.driveSide === "left" ? -1 : 1;
    for (const chain of roadChains) {
      const cls = ROAD_CLASS[chain.kind];
      if (!cls || chain.length < 160) continue;
      for (const dir of [1, -1] as const) {
        for (let lane = 0; lane < cls.lanes; lane++) {
          this.lanes.push({
            chain,
            dir,
            offset: (lane + 0.5) * LANE_W * side,
            speed: cls.speed - lane * 1.7,
            spacing: cls.spacing + lane * 9,
            seed: chain.pts[0][0] * 0.37 + chain.pts[0][1] * 0.11 + lane * 19 + dir * 23,
            rail: false,
          });
        }
      }
    }
    // A few trains on the longest tracks; each chain carries one train at a time.
    const rails = railChains
      .filter((c) => c.length > 500)
      .sort((a, b) => b.length - a.length)
      .slice(0, 6);
    rails.forEach((chain, i) => {
      this.lanes.push({
        chain,
        dir: i % 2 === 0 ? 1 : -1,
        offset: 0,
        speed: 14 + (i % 3) * 3,
        spacing: chain.length + 900 + i * 260,
        seed: chain.pts[0][0] * 0.21 + i * 7.7,
        rail: true,
      });
    });
  }

  get laneCount(): number {
    return this.lanes.length;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    layer: "ground" | "deck" = "ground",
    demand?: TrafficDemand
  ): void {
    if (layer === "ground") this.hits = [];
    if (camera.zoom < MIN_ZOOM || this.lanes.length === 0) return;
    const hs = heightScale(camera.zoom);
    // Vehicles are drawn larger than life when zoomed out so they stay readable.
    const big = 1 + Math.max(0, Math.min(1, (0.9 - camera.zoom) / 0.6));
    const night = palette.night > 0.35;
    // Volume follows the time of day; without a demand it falls back to a darkness-based guess.
    const fallback = 0.25 + 0.75 * (1 - palette.night);
    // Vehicles are drawn enlarged when zoomed out, so fewer of them fill the same road.
    const room = 0.5 + 0.5 / (big * big);
    const carLevel = (demand?.cars ?? fallback) * room;
    const freightLevel = (demand?.freight ?? fallback) * room;
    const busLevel = (demand?.buses ?? fallback) * room;
    const lamp = lampLevel(palette.night);
    const viewR = Math.hypot(camera.viewportW, camera.viewportH / camera.pitch) / (2 * camera.zoom);
    const pitchKey = Math.round(camera.pitch * 40);
    const modelPpm = quantisePpm(Math.min(14, Math.max(4, camera.zoom * big * 2)));
    const lights: VehicleLightSpec[] = [];

    interface Item {
      depth: number;
      sx: number;
      sy: number;
      sprite: HTMLCanvasElement | OffscreenCanvas;
      size: number;
      alpha: number;
    }
    const items: Item[] = [];

    const place = (
      lane: Lane,
      along: number,
      kind: VehicleKind,
      color: string,
      alpha: number,
      label: [string, string],
      accent?: string,
      part = 0,
      parts = 1
    ): void => {
      const chain = lane.chain;
      const s = lane.dir === 1 ? along : chain.length - along;
      if (s < 0 || s > chain.length) return;
      const p = pointAlong(chain.pts, chain.cum, s);
      const fx = p.dx * lane.dir;
      const fy = p.dy * lane.dir;
      const x = p.x - fy * lane.offset;
      const y = p.y + fx * lane.offset;
      if (Math.hypot(x - camera.x, y - camera.y) > viewR + 40) return;
      const zRaw = chain.z[p.i] + (chain.z[p.i + 1] - chain.z[p.i]) * p.t;
      // Vehicles on a raised deck are drawn after the deck, the rest before it.
      if ((zRaw > 0.4 || chain.edgeBridge[p.i]) !== (layer === "deck")) return;
      // A raised vehicle behind a nearer building is not drawn at all: the deck layer paints after the
      // blocks, so it would otherwise appear on that building's face or roof.
      const z = zRaw * hs;
      if (this.hiddenAt !== null && this.hiddenAt(x, y, z)) return;
      const scr = camera.worldToScreen(x, y, z);
      const fwd = camera.toScreenGround(fx, fy);
      const angle = Math.atan2(fwd.y, fwd.x);
      const bucket = ((Math.round((angle / (Math.PI * 2)) * HEADING_BUCKETS) % HEADING_BUCKETS) + HEADING_BUCKETS) % HEADING_BUCKETS;
      const model = vehicleModel(kind, color, accent);
      let radius = model.half + 2.2;
      let sprite: HTMLCanvasElement | OffscreenCanvas | null = null;
      // Real 3D model baked for this heading; the box model is only the loading fallback.
      const spec = trafficModel(kind, color, accent, label, part, parts);
      const baked = sharedModelSprites().get(spec.name, {
        angle: angle + (spec.flip ? Math.PI : 0),
        pitch: camera.pitch,
        lift: camera.lift,
        ppm: modelPpm,
        buckets: HEADING_BUCKETS,
        colors: spec.colors,
        livery: `${color}/${accent ?? ""}`,
        night,
        lit: kind === "bus" || kind === "ktx",
      });
      if (baked) {
        sprite = baked.sprite;
        radius = baked.radius;
      } else {
        sprite = this.sprites.get(`${kind}/${color}/${accent ?? ""}/${bucket}/${pitchKey}`, radius, SPRITE_PPM, (sctx, center) =>
          paintBoxes(sctx, model.boxes, {
            angle: (bucket / HEADING_BUCKETS) * Math.PI * 2,
            pitch: camera.pitch,
            lift: camera.lift,
            ppm: SPRITE_PPM,
            center,
          })
        );
      }
      if (!sprite) return;
      // Trains keep true scale so their cars stay coupled; road vehicles are enlarged when zoomed out.
      const vbig = kind === "ktx" || kind === "freight" ? 1 : big;
      const size = radius * 2 * camera.zoom * vbig;
      items.push({ depth: camera.depthOf(x, y), sx: scr.sx, sy: scr.sy, sprite, size, alpha });
      this.hits.push({ sx: scr.sx, sy: scr.sy, radius: Math.max(9, model.half * camera.zoom * big), kind, label });
      if (lamp > 0.02) {
        const mdl = sharedModelSprites().library.get(spec.name);
        const rail = kind === "ktx" || kind === "freight";
        lights.push({
          x,
          y,
          z,
          fx,
          fy,
          length: mdl?.length ?? model.half * 2,
          width: mdl ? Math.min(mdl.width, 2.6) : 1.9,
          scale: vbig,
          head: !rail || part === 0,
          tail: !rail || part === parts - 1,
          beamM: rail ? SCENE_LIGHT_RULES.railBeamLengthM : SCENE_LIGHT_RULES.roadBeamLengthM,
          lampZ: kind === "sedan" || kind === "suv" || kind === "taxi" || kind === "van" ? 0.7 : 1.0,
          alpha,
        });
      }
    };

    for (const lane of this.lanes) {
      const chain = lane.chain;
      if (Math.hypot(chain.cx - camera.x, chain.cy - camera.y) > viewR + chain.radius + 60) continue;
      const phase = hash01(lane.seed, 3.1) * lane.spacing;
      for (const { slot, along } of laneSlots(chain.length + (lane.rail ? TRAIN_CARS * CAR_PITCH_M : 0), lane.speed, lane.spacing, phase, nowSec)) {
        const r = hash01(lane.seed + slot * 17.7, slot * 3.3 + 1);
        if (lane.rail) {
          const kind: VehicleKind = r > 0.45 ? "ktx" : "freight";
          for (let car = 0; car < TRAIN_CARS; car++) {
            const a = along - trainOffset(kind, car, TRAIN_CARS);
            if (a < 0 || a > chain.length) continue;
            const color =
              kind === "freight"
                ? FREIGHT_COLORS[Math.floor(hash01(slot * 5.1 + car, lane.seed) * 9973) % FREIGHT_COLORS.length]
                : "#f4f5f6";
            place(lane, a, kind, color, 1, LABELS[kind], undefined, car, TRAIN_CARS);
          }
          continue;
        }
        const heavy = chain.kind === "motorway" || chain.kind === "trunk";
        const variant = pickVariant(heavy ? this.region.heavyMix : this.region.streetMix, r);
        const level =
          variant.kind === "truck" || variant.kind === "tanker"
            ? freightLevel
            : variant.kind === "bus"
              ? busLevel
              : carLevel;
        // A slot is occupied while the demand level is above its fixed threshold; it fades at the edge.
        const present = Math.min(1, (level - hash01(slot * 9.1, lane.seed)) / 0.05);
        if (present <= 0) continue;
        // Stable gap variation so the stream does not look like a conveyor belt.
        const a = along + (hash01(slot * 2.7, lane.seed + 5) - 0.5) * lane.spacing * 0.5;
        const alpha = Math.max(0, Math.min(1, a / FADE_M, (chain.length - a) / FADE_M)) * present;
        if (alpha <= 0.02) continue;
        place(lane, a, variant.kind, variant.color, alpha, variant.label, variant.accent);
      }
    }

    items.sort((a, b) => a.depth - b.depth);
    ctx.save();
    // Light order: beams on the road, then the vehicles, then their lamps on top.
    for (const l of lights) drawVehicleBeam(ctx, camera, l, lamp);
    for (const it of items) {
      ctx.globalAlpha = it.alpha;
      ctx.drawImage(it.sprite as CanvasImageSource, it.sx - it.size / 2, it.sy - it.size / 2, it.size, it.size);
    }
    ctx.globalAlpha = 1;
    for (const l of lights) drawVehicleLamps(ctx, camera, l, lamp);
    ctx.restore();
  }

  pick(sx: number, sy: number): TrafficHit | null {
    let best: TrafficHit | null = null;
    let bestDist = Infinity;
    for (const h of this.hits) {
      const d = Math.hypot(sx - h.sx, sy - h.sy);
      if (d <= h.radius && d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    return best;
  }
}
