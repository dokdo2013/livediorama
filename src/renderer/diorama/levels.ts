import { pickLocale } from "../../i18n";
import type { DioramaCamera } from "../../core/camera";
import type { LocalProjection } from "../../core/projection";
import type { ResolvedMapPalette } from "../palette";
import { shade, type Pt } from "./geometry";
import { sceneOverlay, SCENE_TYPE } from "../../design-system/scene-tokens";
import { cumulativeLengths, offsetPolyline, pointAlong } from "./polyline";

/**
 * Multi-level stations. A big station is a stack: a pedestrian deck above,
 * a concourse over the tracks, surface platforms, and several underground
 * lines at different depths. In the normal view the underground is only an
 * x-ray under the ground; the "levels" view pulls every underground level
 * out of the ground like drawers, each on its own slab with its tracks,
 * platforms and live trains, tied back to the station by transfer shafts.
 */

export interface StationLevelDef {
  id: string;
  /** Floor tag shown on the tab (B2, 1F, ...). */
  floor: string;
  label: [en: string, ko: string];
  /** Height above ground in meters (negative below). Depths of underground levels are approximate. */
  z: number;
  color: string;
  kind: "deck" | "concourse" | "ground" | "underground";
  /** Regex (case-insensitive) matched against map track names and train line codes. */
  match?: string;
  /** Where to pin the tab of an above-ground level. */
  anchor?: { lon: number; lat: number };
}

export interface StationLevelsConfig {
  hub: { lon: number; lat: number; radiusM: number };
  levels: StationLevelDef[];
  /**
   * Open the levels view as a light preview when the scene loads. For a station whose every track
   * is underground (Grand Central: all Metro-North, subway and LIRR tracks are mapped tunnel=yes or
   * layer<0), the plain surface view has no train in it at all. The preview uses a lighter veil so
   * the city stays readable; the first toggle, tab or step turns it into the normal levels view.
   */
  openOnLoad?: boolean;
}

/**
 * Whether the station levels open on load: the scene's own default, overridden by `?levels=1`
 * (open) or `?levels=0` (closed) for links and captures.
 */
export function levelsOnLoad(sceneDefault: boolean | undefined, search = typeof window !== "undefined" ? window.location.search : ""): boolean {
  const v = new URLSearchParams(search).get("levels");
  if (v === "1") return true;
  if (v === "0") return false;
  return Boolean(sceneDefault);
}

export interface LevelTrackInput {
  pts: Pt[];
  name: string;
}

export interface LevelTrainInput {
  lineCode: string;
  pts: Pt[];
  stopRatio: number;
}

interface LevelGeom {
  def: StationLevelDef;
  /** 1-based drawer index for underground levels, 0 otherwise. */
  drawer: number;
  tracks: Pt[][];
  platforms: Pt[][];
  slab: Pt[];
  center: Pt;
  anchor: Pt;
  re: RegExp | null;
}

export interface LevelTab {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const TAB_FONT = SCENE_TYPE.title;
const TAB_SUB_FONT = SCENE_TYPE.detail;

/** Keep the runs of a polyline that lie inside a circle. */
export function clipToCircle(pts: readonly Pt[], cx: number, cy: number, r: number): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  for (const p of pts) {
    if (Math.hypot(p[0] - cx, p[1] - cy) <= r) run.push(p);
    else {
      if (run.length >= 2) runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

/** Oriented rectangle around points along a given axis, padded. Returns 4 corners. */
export function orientedBox(points: readonly Pt[], ax: number, ay: number, pad: number, minHalfWidth: number): Pt[] {
  const len = Math.hypot(ax, ay) || 1;
  const ux = ax / len;
  const uy = ay / len;
  const vx = -uy;
  const vy = ux;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of points) {
    const u = p[0] * ux + p[1] * uy;
    const v = p[0] * vx + p[1] * vy;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  const midV = (minV + maxV) / 2;
  const halfV = Math.max(minHalfWidth, (maxV - minV) / 2 + pad);
  minU -= pad;
  maxU += pad;
  const at = (u: number, v: number): Pt => [u * ux + v * vx, u * uy + v * vy];
  return [at(minU, midV - halfV), at(maxU, midV - halfV), at(maxU, midV + halfV), at(minU, midV + halfV)];
}

export class StationLevels {
  readonly levels: LevelGeom[];
  readonly hub: Pt;
  readonly radius: number;
  /** Station axis (unit, world). */
  private readonly axis: Pt;
  private readonly slabWidth: number;
  /** 0 = folded into the ground, 1 = fully pulled out. */
  t = 0;
  target = 0;
  selectedId: string | null = null;
  tabs: LevelTab[] = [];
  /** Opened on load (see StationLevelsConfig.openOnLoad): lighter veil until the user takes over. */
  preview = false;

  constructor(
    config: StationLevelsConfig,
    projection: LocalProjection,
    tracks: readonly LevelTrackInput[],
    trains: readonly LevelTrainInput[]
  ) {
    const h = projection.lonLatToWorld(config.hub.lon, config.hub.lat);
    this.hub = [h.x, h.y];
    this.radius = config.hub.radiusM;

    // Station axis: direction of the longest matched run through the hub.
    let axis: Pt = [0, 1];
    let longest = 0;
    const collected = config.levels.map((def) => {
      const re = def.match ? new RegExp(def.match, "i") : null;
      const runs: Pt[][] = [];
      if (re && def.kind === "underground") {
        for (const tr of tracks) {
          if (re.test(tr.name)) runs.push(...clipToCircle(tr.pts, this.hub[0], this.hub[1], this.radius));
        }
        for (const tn of trains) {
          if (re.test(tn.lineCode)) runs.push(...clipToCircle(tn.pts, this.hub[0], this.hub[1], this.radius));
        }
      }
      for (const run of runs) {
        const a = run[0];
        const b = run[run.length - 1];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d > longest) {
          longest = d;
          axis = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
        }
      }
      return { def, re, runs };
    });
    this.axis = axis;

    let drawer = 0;
    let widthSum = 0;
    let widthN = 0;
    const underground = collected
      .filter((c) => c.def.kind === "underground")
      .sort((a, b) => b.def.z - a.def.z);
    const drawerOf = new Map<string, number>();
    for (const c of underground) drawerOf.set(c.def.id, ++drawer);

    this.levels = collected.map(({ def, re, runs }) => {
      const anchorLL = def.anchor ?? config.hub;
      const aw = projection.lonLatToWorld(anchorLL.lon, anchorLL.lat);
      const anchor: Pt = [aw.x, aw.y];
      if (def.kind !== "underground") {
        return { def, drawer: 0, tracks: [], platforms: [], slab: [], center: anchor, anchor, re };
      }
      // Platforms: where trains of this level stop, else the track point nearest the hub.
      const platforms: Pt[][] = [];
      const stops: Array<{ pts: Pt[]; s: number }> = [];
      for (const tn of trains) {
        if (!re || !re.test(tn.lineCode) || tn.pts.length < 2) continue;
        const cum = cumulativeLengths(tn.pts);
        const s = cum[cum.length - 1] * Math.max(0.15, Math.min(0.85, tn.stopRatio || 0.45));
        const p = pointAlong(tn.pts, cum, s);
        if (Math.hypot(p.x - this.hub[0], p.y - this.hub[1]) <= this.radius) stops.push({ pts: tn.pts, s });
      }
      if (stops.length === 0) {
        for (const run of runs.slice(0, 2)) {
          const cum = cumulativeLengths(run);
          let best = 0;
          let bestD = Infinity;
          for (let i = 0; i < run.length; i++) {
            const d = Math.hypot(run[i][0] - this.hub[0], run[i][1] - this.hub[1]);
            if (d < bestD) {
              bestD = d;
              best = cum[i];
            }
          }
          stops.push({ pts: run, s: best });
        }
      }
      for (const st of stops) {
        const cum = cumulativeLengths(st.pts);
        const total = cum[cum.length - 1];
        const span: Pt[] = [];
        for (let s = Math.max(0, st.s - 105); s <= Math.min(total, st.s + 105); s += 15) {
          const p = pointAlong(st.pts, cum, s);
          span.push([p.x, p.y]);
        }
        if (span.length >= 2) {
          platforms.push(offsetPolyline(span, 4.6));
          platforms.push(offsetPolyline(span, -4.6));
        }
      }
      const all = [...runs.flat(), ...platforms.flat()];
      const slab = all.length >= 2 ? orientedBox(all, axis[0], axis[1], 16, 20) : [];
      if (slab.length === 4) {
        widthSum += Math.hypot(slab[3][0] - slab[0][0], slab[3][1] - slab[0][1]);
        widthN++;
      }
      const center: Pt =
        slab.length === 4
          ? [(slab[0][0] + slab[2][0]) / 2, (slab[0][1] + slab[2][1]) / 2]
          : anchor;
      return { def, drawer: drawerOf.get(def.id) ?? 0, tracks: runs, platforms, slab, center, anchor, re };
    });
    this.slabWidth = widthN > 0 ? widthSum / widthN : 60;
  }

  get active(): boolean {
    return this.t > 0.02;
  }

  /** Open as the light on-load preview. */
  openPreview(): void {
    // Ghost preview: the underground tracks and trains are painted over the city; no slabs yet.
    this.preview = true;
  }

  toggle(): void {
    this.preview = false;
    this.target = this.target > 0.5 ? 0 : 1;
    if (this.target === 0) this.selectedId = null;
  }

  /** Select a level (opens the levels view); selecting the current one clears the selection. */
  select(id: string | null): void {
    this.preview = false;
    this.selectedId = id !== null && this.selectedId === id ? null : id;
    if (id !== null) this.target = 1;
  }

  /** Step to the next / previous level in the stack (top to bottom). */
  step(dir: 1 | -1): StationLevelDef | null {
    this.preview = false;
    const order = [...this.levels].sort((a, b) => b.def.z - a.def.z);
    const i = order.findIndex((l) => l.def.id === this.selectedId);
    const next = order[Math.max(0, Math.min(order.length - 1, i < 0 ? (dir > 0 ? 0 : order.length - 1) : i + dir))];
    this.selectedId = next.def.id;
    this.target = 1;
    return next.def;
  }

  update(dtSec: number, instant = false): void {
    if (instant) this.t = this.target;
    else this.t += (this.target - this.t) * (1 - Math.exp(-Math.min(dtSec, 0.1) * 6));
    if (Math.abs(this.target - this.t) < 0.002) this.t = this.target;
  }

  /** Level a train belongs to, by its line code. */
  levelFor(lineCode: string | undefined): StationLevelDef | null {
    if (!lineCode) return null;
    for (const l of this.levels) {
      if (l.def.kind === "underground" && l.re && l.re.test(lineCode)) return l.def;
    }
    return null;
  }

  /** Screen direction the drawers slide toward (perpendicular to the station axis, pointing right). */
  private drawerDir(camera: DioramaCamera): { x: number; y: number } {
    const a = camera.toScreenGround(this.axis[0], this.axis[1]);
    const sx = a.x;
    const sy = a.y * camera.pitch;
    const len = Math.hypot(sx, sy) || 1;
    let px = -sy / len;
    let py = sx / len;
    if (px < 0) {
      px = -px;
      py = -py;
    }
    return { x: px, y: py };
  }

  /** Screen position of a world point on a level in the current (partly) pulled-out state. */
  private place(camera: DioramaCamera, geom: LevelGeom, x: number, y: number, dz = 0): { sx: number; sy: number } {
    const p = camera.worldToScreen(x, y, (geom.def.z + dz) * this.t);
    if (geom.drawer === 0) return p;
    const dir = this.drawerDir(camera);
    const gap = (this.slabWidth * 0.62 + 26) * camera.zoom * geom.drawer * this.t;
    return { sx: p.sx + dir.x * gap, sy: p.sy + dir.y * gap };
  }

  /**
   * Screen offset and opacity for a train car at a world point, or null to draw it in place.
   * Used by the vehicle renderer so live trains ride on their pulled-out slab.
   */
  trainPlacement(
    camera: DioramaCamera,
    lineCode: string | undefined,
    x: number,
    y: number
  ): { dx: number; dy: number; alpha: number } | null {
    if (!this.active) return null;
    const def = this.levelFor(lineCode);
    if (!def) return null;
    const geom = this.levels.find((l) => l.def.id === def.id);
    if (!geom || geom.slab.length !== 4) return null;
    const d = Math.hypot(x - this.hub[0], y - this.hub[1]);
    if (d > this.radius) return { dx: 0, dy: 0, alpha: 0.28 };
    const here = camera.worldToScreen(x, y, 0);
    const there = this.place(camera, geom, x, y, 1.2);
    const dim = this.selectedId && this.selectedId !== def.id ? 0.4 : 1;
    return {
      dx: there.sx - here.sx,
      dy: there.sy - here.sy,
      alpha: Math.max(0, Math.min(1, (this.radius - d) / 45)) * dim,
    };
  }

  /** Veil over the city, slabs, tracks, platforms, shafts and tabs. Draw after the ground scene. */
  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    trainCounts: ReadonlyMap<string, number>
  ): void {
    this.tabs = [];
    if (!this.active) return;
    const t = this.t;
    const dark = palette.night > 0.45;
    const ui = sceneOverlay(palette.night, palette.dusk);
    ctx.save();
    const veil = 1;
    ctx.fillStyle = dark ? `rgba(4, 10, 18, ${0.5 * t * veil})` : `rgba(20, 30, 44, ${0.42 * t * veil})`;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);

    const drawers = this.levels.filter((l) => l.drawer > 0 && l.slab.length === 4).sort((a, b) => a.drawer - b.drawer);
    const poly = (pts: ReadonlyArray<{ sx: number; sy: number }>): void => {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
      ctx.closePath();
    };

    // Footprint of each level on the ground, and guide lines down to its slab
    ctx.lineWidth = 1;
    for (const g of drawers) {
      const foot = g.slab.map((p) => camera.worldToScreen(p[0], p[1], 0));
      const top = g.slab.map((p) => this.place(camera, g, p[0], p[1]));
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = this.withAlpha(g.def.color, 0.55 * t);
      poly(foot);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(foot[i].sx, foot[i].sy);
        ctx.lineTo(top[i].sx, top[i].sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const g of [...drawers].reverse()) {
      const dim = this.selectedId && this.selectedId !== g.def.id ? 0.38 : 1;
      ctx.globalAlpha = t * dim;
      const top = g.slab.map((p) => this.place(camera, g, p[0], p[1]));
      const under = g.slab.map((p) => this.place(camera, g, p[0], p[1], -3.5));
      // Slab thickness
      ctx.fillStyle = dark ? "#0b1420" : "#3a4658";
      for (let i = 0; i < 4; i++) {
        poly([top[i], top[(i + 1) % 4], under[(i + 1) % 4], under[i]]);
        ctx.fill();
      }
      // Slab top
      poly(top);
      ctx.fillStyle = dark ? "#15202e" : "#e9e4d8";
      ctx.fill();
      ctx.fillStyle = this.withAlpha(g.def.color, dark ? 0.16 : 0.1);
      ctx.fill();
      ctx.strokeStyle = g.def.color;
      ctx.lineWidth = this.selectedId === g.def.id ? 2.6 : 1.4;
      ctx.stroke();

      // Platforms
      ctx.lineCap = "butt";
      ctx.lineJoin = "round";
      ctx.strokeStyle = dark ? "#3a4a60" : "#c9c2b2";
      ctx.lineWidth = Math.max(2, 5.4 * camera.zoom);
      for (const pf of g.platforms) {
        ctx.beginPath();
        pf.forEach((p, i) => {
          const s = this.place(camera, g, p[0], p[1], 0.9);
          if (i === 0) ctx.moveTo(s.sx, s.sy);
          else ctx.lineTo(s.sx, s.sy);
        });
        ctx.stroke();
      }
      // Platform edge safety line. Dimmed at night: it was a fixed daylight yellow, so at night it
      // outshone the trains' lit windows and pulled the eye away from them ("The brightest things on
      // screen are the yellow platform-edge lines. They stay at full daytime strength, so they
      // outshine the train windows" - Zurich night review). Safety paint does read under station
      // lighting, so it keeps its hue and only loses brightness.
      ctx.strokeStyle = palette.night > 0.45 ? "#8a7434" : "#e8c454";
      ctx.lineWidth = Math.max(0.6, 0.7 * camera.zoom);
      for (const pf of g.platforms) {
        ctx.beginPath();
        pf.forEach((p, i) => {
          const s = this.place(camera, g, p[0], p[1], 1);
          if (i === 0) ctx.moveTo(s.sx, s.sy);
          else ctx.lineTo(s.sx, s.sy);
        });
        ctx.stroke();
      }
      // Track bed and rails in the line color
      for (const [width, color] of [
        [Math.max(2.4, 4.4 * camera.zoom), dark ? "#0d1723" : "#8d8676"],
        [Math.max(1, 1.5 * camera.zoom), g.def.color],
      ] as Array<[number, string]>) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        for (const run of g.tracks) {
          ctx.beginPath();
          run.forEach((p, i) => {
            const s = this.place(camera, g, p[0], p[1], 0.2);
            if (i === 0) ctx.moveTo(s.sx, s.sy);
            else ctx.lineTo(s.sx, s.sy);
          });
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Transfer shafts: station hub on the ground down to every level, with people flowing
    const hubScreen = camera.worldToScreen(this.hub[0], this.hub[1], 0);
    for (const g of drawers) {
      const dim = this.selectedId && this.selectedId !== g.def.id ? 0.35 : 1;
      const end = this.place(camera, g, g.center[0], g.center[1], 1);
      ctx.strokeStyle = this.withAlpha(g.def.color, 0.7 * t * dim);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(hubScreen.sx, hubScreen.sy);
      ctx.lineTo(end.sx, end.sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = this.withAlpha(dark ? "#ffffff" : "#fff7e0", 0.95 * t * dim);
      for (let k = 0; k < 6; k++) {
        const down = k % 2 === 0;
        const f = ((nowSec * 0.11 + k / 6) % 1 + 1) % 1;
        const u = down ? f : 1 - f;
        ctx.beginPath();
        ctx.arc(
          hubScreen.sx + (end.sx - hubScreen.sx) * u + (down ? 2.2 : -2.2),
          hubScreen.sy + (end.sy - hubScreen.sy) * u,
          1.5,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
    ctx.fillStyle = ui.accent;
    ctx.beginPath();
    ctx.arc(hubScreen.sx, hubScreen.sy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Tabs: one per level, pinned to its slab (or its anchor for above-ground levels)
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const placedTabs: LevelTab[] = [];
    const order = [...this.levels].sort((a, b) => b.def.z - a.def.z);
    for (const g of order) {
      let pin: { sx: number; sy: number };
      if (g.drawer > 0 && g.slab.length === 4) {
        const corners = g.slab.map((p) => this.place(camera, g, p[0], p[1]));
        pin = corners.reduce((best, c) => (c.sy < best.sy ? c : best), corners[0]);
      } else {
        pin = camera.worldToScreen(g.anchor[0], g.anchor[1], Math.max(0, g.def.z) * t + 6);
      }
      const title = `${g.def.floor} · ${pickLocale(g.def.label[0], g.def.label[1])}`;
      const n = trainCounts.get(g.def.id) ?? 0;
      const depth =
        g.def.kind === "underground"
          ? pickLocale(`about ${Math.abs(g.def.z)} m below ground`, `지하 약 ${Math.abs(g.def.z)} m`)
          : g.def.z > 0
            ? pickLocale(`${g.def.z} m above ground`, `지상 ${g.def.z} m`)
            : pickLocale("ground level", "지상");
      const sub = n > 0 ? `${depth} · ${pickLocale(`${n} train${n > 1 ? "s" : ""}`, `열차 ${n}편`)}` : depth;
      ctx.font = TAB_FONT;
      const tw = ctx.measureText(title).width;
      ctx.font = TAB_SUB_FONT;
      const sw = ctx.measureText(sub).width;
      const w = Math.max(tw, sw) + 26;
      const h = 36;
      let x = Math.max(8, Math.min(camera.viewportW - w - 8, pin.sx - (g.drawer > 0 ? 0 : w / 2)));
      let y = Math.max(8, pin.sy - h - 10);
      for (let guard = 0; guard < 8; guard++) {
        const hit = placedTabs.find((o) => x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 4 && y + h + 4 > o.y);
        if (!hit) break;
        y = hit.y - h - 5;
        if (y < 8) {
          y = hit.y + hit.h + 5;
          x = Math.min(camera.viewportW - w - 8, x + 12);
        }
      }
      const tab = { id: g.def.id, x, y, w, h };
      placedTabs.push(tab);
      const selected = this.selectedId === g.def.id;
      ctx.strokeStyle = this.withAlpha(g.def.color, 0.9);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pin.sx, pin.sy);
      ctx.lineTo(Math.max(x + 8, Math.min(x + w - 8, pin.sx)), y + h);
      ctx.stroke();
      ctx.fillStyle = selected ? g.def.color : ui.panel;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 6);
      ctx.fill();
      ctx.strokeStyle = g.def.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = selected ? shade(g.def.color, 0.45) : g.def.color;
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 7, 5, h - 14, 2);
      ctx.fill();
      ctx.font = TAB_FONT;
      ctx.fillStyle = selected ? "#ffffff" : ui.textPrimary;
      ctx.fillText(title, x + 17, y + 12.5);
      ctx.font = TAB_SUB_FONT;
      ctx.fillStyle = selected ? "rgba(255,255,255,0.88)" : ui.textSecondary;
      ctx.fillText(sub, x + 17, y + 26);
    }
    this.tabs = placedTabs;
    ctx.restore();
  }

  /** Level tab under a screen point (levels view only). */
  pickTab(sx: number, sy: number): string | null {
    for (let i = this.tabs.length - 1; i >= 0; i--) {
      const tb = this.tabs[i];
      if (sx >= tb.x && sx <= tb.x + tb.w && sy >= tb.y && sy <= tb.y + tb.h) return tb.id;
    }
    return null;
  }

  private withAlpha(hex: string, a: number): string {
    const n = parseInt(hex.slice(1, 7), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  }
}
