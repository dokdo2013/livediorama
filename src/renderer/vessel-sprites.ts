import { shipCategoryKey } from "../i18n";
import { quantisePpm, sharedModelSprites, type SpriteResult } from "./models/sprites";
import { drawLampAt, lampLevel } from "./diorama/lights";
import { SCENE_LIGHTS } from "../design-system/scene-tokens";
import type { DioramaCamera } from "../core/camera";
import type { LocalProjection } from "../core/projection";
import type { ResolvedMapPalette } from "./palette";
import type { RenderedVessel, ShipCategory, VesselRecord } from "../types/diorama";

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
const FUNNELS = ["#1f3a6e", "#c8442e", "#e2b93b", "#1d5c4a", "#f1f1ee", "#22262b", "#d6337f"];

/** 3D model and paint for a vessel, from its AIS ship type and size. */
export function shipModel(
  cat: ShipCategory,
  length: number,
  seed: number
): { name: string; colors: Record<string, string> } {
  const pick = (list: readonly string[], salt: number): string => list[(seed + salt) % list.length];
  const funnel = pick(FUNNELS, 3);
  switch (cat) {
    case "cargo": {
      const name =
        length >= 230
          ? "ship-container-large"
          : length >= 120
            ? seed % 3 === 0
              ? "ship-bulk"
              : "ship-container-feeder"
            : "ship-general-cargo";
      return { name, colors: { hull: pick(CARGO_HULLS, 0), funnel } };
    }
    case "tanker":
      return { name: "ship-tanker", colors: { hull: pick(TANKER_HULLS, 0), funnel } };
    case "passenger":
      return length >= 45
        ? { name: "ship-ferry", colors: { hull: "#f4f6f8", boot: "#1d4ed8", funnel: pick(FUNNELS, 1) } }
        : { name: "ship-small", colors: { hull: "#f4f6f8", boot: "#1d4ed8" } };
    case "tug":
      return { name: "ship-tug", colors: { hull: "#22262b", funnel: pick(FUNNELS, 2), house: "#f3ead2" } };
    case "fishing":
      return { name: "ship-fishing", colors: { hull: pick(FISHING_HULLS, 0) } };
    case "pleasure":
      return { name: "ship-small", colors: { hull: "#f4f6f8", boot: "#30363d" } };
    default:
      return length >= 60
        ? { name: "ship-general-cargo", colors: { hull: pick(CARGO_HULLS, 2), funnel } }
        : { name: "ship-small", colors: { hull: "#30363d", house: "#e8c545" } };
  }
}

function shipSprite(
  v: RenderedVessel,
  cat: ShipCategory,
  length: number,
  beam: number,
  camera: DioramaCamera,
  night: boolean,
  lengthPx: number
): SpriteResult | null {
  const sprites = sharedModelSprites();
  const seed = hashInt(String(v.mmsi || v.name || "ship"));
  const spec = shipModel(cat, length, seed);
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
    livery: String(seed % 1000),
    night,
    lit: true,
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

export function getEffectiveDimensions(vessel: Pick<VesselRecord, "shipType" | "length" | "beam">): {
  length: number;
  beam: number;
  cat: ShipCategory;
} {
  const cat = shipCategoryKey(vessel.shipType);
  const def = DEFAULT_SIZE[cat] ?? DEFAULT_SIZE.other;
  const length = vessel.length && vessel.length >= 12 ? Math.min(400, vessel.length) : def.length;
  const beam =
    vessel.beam && vessel.beam >= 4
      ? Math.min(68, vessel.beam)
      : Math.max(def.beam, length * 0.17);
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

export class VesselRenderer {
  projection: LocalProjection;
  hitTargets: HitTarget[] = [];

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
    opts: { selectedId: string | null; hoveredId: string | null; nowSec: number }
  ): void {
    const { selectedId, hoveredId, nowSec } = opts;
    this.hitTargets = [];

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

    // 3. Vessels + collect candidate callout labels
    const labelCandidates: LabelCandidate[] = [];
    const labelFont = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.font = labelFont;

    for (const v of vessels) {
      const { sx, sy } = camera.worldToScreen(v.x, v.y);
      const { length, beam, cat } = getEffectiveDimensions(v);
      const scaleLen = Math.max(15, length * camera.zoom);
      const scaleBeam = Math.max(6.2, Math.min(scaleLen * 0.44, beam * camera.zoom));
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
      const ship = shipSprite(v, cat, length, beam, camera, palette.night > 0.35, scaleLen);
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
          drawLampAt(ctx, camera, at, -length * 0.22, -beam * 0.5, deck, r, SCENE_LIGHTS.navPort, lamp);
          drawLampAt(ctx, camera, at, -length * 0.22, beam * 0.5, deck, r, SCENE_LIGHTS.navStarboard, lamp);
          drawLampAt(ctx, camera, at, -length * 0.18, 0, deck * 2.4, r * 1.2, SCENE_LIGHTS.navWhite, lamp);
          drawLampAt(ctx, camera, at, -length * 0.5, 0, deck * 0.8, r * 0.9, SCENE_LIGHTS.navWhite, lamp * 0.8);
          if (length >= 50) drawLampAt(ctx, camera, at, length * 0.42, 0, deck * 1.6, r, SCENE_LIGHTS.navWhite, lamp * 0.9);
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
        labelCandidates.push({
          id: v.id,
          text,
          px: sx,
          py: sy - Math.max(14, scaleLen * 0.55) - 12,
          width: tw,
          height: 18,
          priority,
          isSelected,
        });
      }
    }

    // 4. Render non-overlapping vessel callout labels (verified WCAG contrast)
    const placedLabels = resolveNonOverlappingLabels(labelCandidates, 4);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placedLabels) {
      ctx.font = lbl.isSelected
        ? '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif'
        : labelFont;

      if (lbl.isSelected) {
        ctx.fillStyle = palette.night > 0.45 ? "#5CC8F0" : "#0B6E87";
      } else {
        ctx.fillStyle =
          palette.night > 0.45 ? "rgba(14, 24, 38, 0.92)" : "rgba(251, 248, 241, 0.94)";
      }

      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();

      ctx.strokeStyle = lbl.isSelected
        ? "transparent"
        : palette.night > 0.45
          ? "rgba(52, 73, 106, 0.9)"
          : "rgba(201, 191, 174, 0.9)";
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
