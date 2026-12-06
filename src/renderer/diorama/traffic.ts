import type { DioramaCamera } from "../../core/camera";
import type { ResolvedMapPalette } from "../palette";
import { hash01, heightScale } from "./geometry";
import { paintBoxes, SpriteCache, type ModelBox } from "./boxes";
import { pointAlong, type Chain } from "./polyline";

/**
 * Ambient road and rail traffic. Not live data: every vehicle is a
 * deterministic function of the clock (slot i on a lane sits at
 * speed * t + i * spacing), so nothing is stored or stepped per frame and a
 * vehicle keeps its identity for the whole drive along a stitched road.
 */

export type VehicleKind = "sedan" | "suv" | "taxi" | "van" | "bus" | "truck" | "tanker" | "ktx" | "freight";

const CAR_COLORS = ["#f1f1ed", "#adb4b8", "#30363d", "#496880", "#a94337", "#d4c5a6", "#293f5a", "#6b7278"];
const BOX_COLORS = ["#c84b3e", "#2d6a9f", "#d89228", "#357a5c", "#4b5a72", "#b75e3c"];
const BUS_COLORS = ["#2f6fb3", "#3d8f5a", "#c9a227"];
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
export function vehicleModel(kind: VehicleKind, color: string): { boxes: ModelBox[]; half: number } {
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
          b(-0.2, 0.22, 0.4, 1.45, 1.7, "#ffd84a"),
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
          b(0, 5.6, 1.25, 2.5, 3.1, "#eef1f2", color),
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
const HEADING_BUCKETS = 60;
const FADE_M = 30;
const TRAIN_CARS = 8;
const CAR_PITCH_M = 20;

export interface TrafficHit {
  sx: number;
  sy: number;
  radius: number;
  kind: VehicleKind;
}

function pickKind(r: number, heavy: boolean): VehicleKind {
  if (heavy) {
    if (r < 0.3) return "truck";
    if (r < 0.36) return "tanker";
  } else if (r < 0.07) return "truck";
  if (r < 0.44) return "sedan";
  if (r < 0.62) return "suv";
  if (r < 0.74) return "taxi";
  if (r < 0.84) return "van";
  if (r < 0.92) return "bus";
  return "sedan";
}

function pickColor(kind: VehicleKind, r: number): string {
  const at = (list: readonly string[]): string => list[Math.floor(r * 9973) % list.length];
  if (kind === "truck" || kind === "freight") return at(BOX_COLORS);
  if (kind === "bus") return at(BUS_COLORS);
  if (kind === "taxi") return r > 0.5 ? "#d7dadc" : "#2b2f33";
  if (kind === "van") return "#f1f1ed";
  if (kind === "tanker") return at(["#b3402f", "#2d6a9f", "#f2f0ea"]);
  return at(CAR_COLORS);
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

  constructor(roadChains: readonly Chain[], railChains: readonly Chain[] = []) {
    for (const chain of roadChains) {
      const cls = ROAD_CLASS[chain.kind];
      if (!cls || chain.length < 160) continue;
      for (const dir of [1, -1] as const) {
        for (let lane = 0; lane < cls.lanes; lane++) {
          this.lanes.push({
            chain,
            dir,
            offset: (lane + 0.5) * LANE_W,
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
    layer: "ground" | "deck" = "ground"
  ): void {
    if (layer === "ground") this.hits = [];
    if (camera.zoom < MIN_ZOOM || this.lanes.length === 0) return;
    const hs = heightScale(camera.zoom);
    // Vehicles are drawn larger than life when zoomed out so they stay readable.
    const big = 1 + Math.max(0, Math.min(1, (0.9 - camera.zoom) / 0.6));
    const night = palette.night > 0.35;
    const density = 0.4 + 0.6 * (1 - palette.night);
    const viewR = Math.hypot(camera.viewportW, camera.viewportH / camera.pitch) / (2 * camera.zoom);
    const pitchKey = Math.round(camera.pitch * 40);
    const lamps: Array<[number, number, number, number]> = [];

    interface Item {
      depth: number;
      sx: number;
      sy: number;
      sprite: HTMLCanvasElement | OffscreenCanvas;
      size: number;
      alpha: number;
    }
    const items: Item[] = [];

    const place = (lane: Lane, along: number, kind: VehicleKind, color: string, alpha: number): void => {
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
      const z = zRaw * hs;
      const scr = camera.worldToScreen(x, y, z);
      const fwd = camera.toScreenGround(fx, fy);
      const angle = Math.atan2(fwd.y, fwd.x);
      const bucket = ((Math.round((angle / (Math.PI * 2)) * HEADING_BUCKETS) % HEADING_BUCKETS) + HEADING_BUCKETS) % HEADING_BUCKETS;
      const model = vehicleModel(kind, color);
      const radius = model.half + 2.2;
      const sprite = this.sprites.get(`${kind}/${color}/${bucket}/${pitchKey}`, radius, SPRITE_PPM, (sctx, center) =>
        paintBoxes(sctx, model.boxes, {
          angle: (bucket / HEADING_BUCKETS) * Math.PI * 2,
          pitch: camera.pitch,
          lift: camera.lift,
          ppm: SPRITE_PPM,
          center,
        })
      );
      if (!sprite) return;
      const size = radius * 2 * camera.zoom * big;
      items.push({ depth: camera.depthOf(x, y), sx: scr.sx, sy: scr.sy, sprite, size, alpha });
      this.hits.push({ sx: scr.sx, sy: scr.sy, radius: Math.max(9, model.half * camera.zoom * big), kind });
      if (night) {
        const reach = model.half * camera.zoom * big;
        lamps.push([scr.sx + fwd.x * reach, scr.sy + fwd.y * reach * camera.pitch - 0.9 * camera.lift * camera.zoom * big, 1, alpha]);
        lamps.push([scr.sx - fwd.x * reach, scr.sy - fwd.y * reach * camera.pitch - 0.9 * camera.lift * camera.zoom * big, 0, alpha]);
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
            const a = along - car * CAR_PITCH_M;
            if (a < 0 || a > chain.length) continue;
            const color = kind === "freight" ? pickColor("freight", hash01(slot * 5.1 + car, lane.seed)) : "#f4f5f6";
            place(lane, a, kind, color, 1);
          }
          continue;
        }
        if (hash01(slot * 9.1, lane.seed) > density) continue;
        const kind = pickKind(r, chain.kind === "motorway" || chain.kind === "trunk");
        // Stable gap variation so the stream does not look like a conveyor belt.
        const a = along + (hash01(slot * 2.7, lane.seed + 5) - 0.5) * lane.spacing * 0.5;
        const alpha = Math.max(0, Math.min(1, a / FADE_M, (chain.length - a) / FADE_M));
        if (alpha <= 0.02) continue;
        place(lane, a, kind, pickColor(kind, r), alpha);
      }
    }

    items.sort((a, b) => a.depth - b.depth);
    ctx.save();
    for (const it of items) {
      ctx.globalAlpha = it.alpha;
      ctx.drawImage(it.sprite as CanvasImageSource, it.sx - it.size / 2, it.sy - it.size / 2, it.size, it.size);
    }
    ctx.globalAlpha = 1;
    if (lamps.length > 0) {
      const r = Math.max(1.1, 2.4 * camera.zoom * big);
      for (const head of [1, 0]) {
        ctx.fillStyle = head ? "rgba(255, 244, 200, 0.95)" : "rgba(255, 70, 60, 0.9)";
        ctx.beginPath();
        for (const [lx, ly, isHead] of lamps) {
          if (isHead !== head) continue;
          ctx.moveTo(lx + r, ly);
          ctx.arc(lx, ly, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.fillStyle = "rgba(255, 240, 190, 0.12)";
      ctx.beginPath();
      for (const [lx, ly, isHead] of lamps) {
        if (!isHead) continue;
        ctx.moveTo(lx + r * 4, ly);
        ctx.arc(lx, ly, r * 4, 0, Math.PI * 2);
      }
      ctx.fill();
    }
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
