/**
 * Canal lock flights (Panama Canal: Miraflores, Pedro Miguel, Cocoli): chamber walls, gates and
 * the towing locomotives ('mulas') on the wall tracks, plus keeping ships inside a chamber on its
 * axis, one hull per lane.
 *
 * Geometry is built once from the generated site table (src/scenes/panama-locks.ts, made from
 * OSM lock_gate ways). Walls, gates and mules are painted into the static ground layer; the
 * per-frame part is only `snapShips`, a few dot products per ship.
 *
 * Published sizes and sources: docs/fidelity/panama-canal.md.
 */
import type { DioramaCamera } from "../../core/camera";
import type { LocalProjection } from "../../core/projection";
import type { ResolvedMapPalette } from "../palette";
import { quantisePpm, sharedModelSprites } from "../models/sprites";
import type { Pt } from "./geometry";
import { mixHex } from "./terrain";

/**
 * Wall top above the water / ground plane (m), a diorama height (the real walls stand about 25 m
 * over the lower pool). Keep in step with WALL_TOP in tools/models/panama_canal.py.
 */
export const CANAL_WALL_TOP_M = 12;
/** Side wall thickness at the base: 45-55 ft published (Panama Canal Authority). */
export const CANAL_SIDE_WALL_M = 15;

export const MITER_GATE_MODEL = "landmark-panama-miter-gate";
export const ROLLING_GATE_MODEL = "landmark-panama-rolling-gate";
export const MULE_MODEL = "landmark-panama-mule";

export interface CanalLockChamber {
  /** Pacific end and lake end of the chamber on the lane centre line (lon, lat). */
  a: [number, number];
  b: [number, number];
  lengthM: number;
}

export interface CanalLockLane {
  chambers: CanalLockChamber[];
  gates: Array<{ osmWay: number; at: [number, number] }>;
}

export interface CanalLockSite {
  /** Published chamber width (m). */
  widthM: number;
  gate: "miter" | "rolling";
  /** Towing locomotives on the walls (original locks only; the Neopanamax locks use tugs). */
  mules: boolean;
  lanes: CanalLockLane[];
}

export interface MuleTrack {
  osmWay: number;
  service: string;
  pts: [number, number][];
}

export interface CanalLocksConfig {
  sites: Record<string, CanalLockSite>;
  muleTracks: MuleTrack[];
}

interface LaneGeom {
  site: string;
  /** Lane centre line: origin, unit axis toward the lake, unit normal (left of the axis). */
  ox: number;
  oy: number;
  ax: number;
  ay: number;
  nx: number;
  ny: number;
  /** Flight extent along the axis (outermost gates). */
  s0: number;
  s1: number;
  width: number;
}

interface Placed {
  x: number;
  y: number;
  /** Unit ground vector the model's +X points along. */
  ux: number;
  uy: number;
  model: string;
}

export interface LockShip {
  id: string;
  x: number;
  y: number;
  heading: number;
  length: number;
  beam: number;
}

export interface LockPose {
  x: number;
  y: number;
  heading: number;
  beam?: number;
}

const headingOf = (dx: number, dy: number): number => ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;

export class CanalLocks {
  readonly lanes: LaneGeom[] = [];
  /** Wall slabs (world rings). */
  readonly walls: Pt[][] = [];
  /** Wall-top track centre lines (world). */
  readonly tracks: Pt[][] = [];
  readonly gates: Placed[] = [];
  readonly mules: Placed[] = [];
  /** Floodlight poles along the walls. */
  readonly lights: Pt[] = [];
  /** Every mapped towing-locomotive track (spurs and yards), for keeping trains off them. */
  readonly allTracks: Pt[][] = [];
  /** Chamber floors (world rings) with their step index from the sea (0 = lowest pool). */
  readonly chambers: Array<{ ring: Pt[]; step: number }> = [];

  constructor(cfg: CanalLocksConfig, projection: LocalProjection) {
    const w = (p: readonly [number, number]): Pt => {
      const q = projection.lonLatToWorld(p[0], p[1]);
      return [q.x, q.y];
    };
    this.tracks = cfg.muleTracks.filter((t) => t.service === "spur").map((t) => t.pts.map(w));
    this.allTracks = cfg.muleTracks.map((t) => t.pts.map(w));

    for (const [name, site] of Object.entries(cfg.sites)) {
      const lanes: LaneGeom[] = [];
      for (const lane of site.lanes) {
        if (lane.chambers.length === 0) continue;
        const a = w(lane.chambers[0].a);
        const b = w(lane.chambers[lane.chambers.length - 1].b);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ax = (b[0] - a[0]) / len;
        const ay = (b[1] - a[1]) / len;
        const g = lane.gates.map((gt) => w(gt.at));
        const ss = g.map(([x, y]) => (x - a[0]) * ax + (y - a[1]) * ay);
        const geom: LaneGeom = {
          site: name,
          ox: a[0],
          oy: a[1],
          ax,
          ay,
          nx: ay,
          ny: -ax,
          s0: Math.min(0, ...ss),
          s1: Math.max(len, ...ss),
          width: site.widthM,
        };
        lanes.push(geom);
        const model = site.gate === "miter" ? MITER_GATE_MODEL : ROLLING_GATE_MODEL;
        for (const [x, y] of g) this.gates.push({ x, y, ux: ax, uy: ay, model });
        // A chamber end with no mapped gate (Cocoli's sea-side head) still has its gate.
        lane.chambers.forEach((c, step) => {
          for (const end of [c.a, c.b]) {
            const [x, y] = w(end);
            if (!g.some(([gx, gy]) => Math.hypot(gx - x, gy - y) < 30)) this.gates.push({ x, y, ux: ax, uy: ay, model });
          }
          const [x0, y0] = w(c.a);
          const [x1, y1] = w(c.b);
          const h = site.widthM / 2;
          this.chambers.push({
            ring: [
              [x0 + geom.nx * h, y0 + geom.ny * h],
              [x1 + geom.nx * h, y1 + geom.ny * h],
              [x1 - geom.nx * h, y1 - geom.ny * h],
              [x0 - geom.nx * h, y0 - geom.ny * h],
            ],
            step,
          });
        });
      }
      this.lanes.push(...lanes);
      this.buildWalls(lanes);
      if (site.mules) this.placeMules(lanes, site);
    }
  }

  /** Point at (s along, t across) of a lane. */
  private at(l: LaneGeom, s: number, t: number): Pt {
    return [l.ox + l.ax * s + l.nx * t, l.oy + l.ay * s + l.ny * t];
  }

  private lateral(l: LaneGeom, x: number, y: number): number {
    return (x - l.ox) * l.nx + (y - l.oy) * l.ny;
  }

  /**
   * Side walls outside the flight, a centre wall between two lanes (60 ft published; the mapped
   * lane spacing leaves about 17 m), all from the outermost gates plus a short sill.
   */
  private buildWalls(lanes: LaneGeom[]): void {
    if (lanes.length === 0) return;
    const ref = lanes[0];
    const ts = lanes.map((l) => this.lateral(ref, l.ox, l.oy)).sort((p, q) => p - q);
    const half = ref.width / 2;
    const s0 = Math.min(...lanes.map((l) => l.s0)) - 18;
    const s1 = Math.max(...lanes.map((l) => l.s1)) + 18;
    const slab = (t0: number, t1: number): void => {
      this.walls.push([this.at(ref, s0, t0), this.at(ref, s1, t0), this.at(ref, s1, t1), this.at(ref, s0, t1)]);
      const mid = (t0 + t1) / 2;
      for (let s = s0 + 25; s < s1; s += 55) this.lights.push(this.at(ref, s, mid));
    };
    slab(ts[0] - half - CANAL_SIDE_WALL_M, ts[0] - half);
    for (let i = 0; i + 1 < ts.length; i++) slab(ts[i] + half, ts[i + 1] - half);
    slab(ts[ts.length - 1] + half, ts[ts.length - 1] + half + CANAL_SIDE_WALL_M);
  }

  /**
   * Parked mules on the mapped towing tracks: at each chamber, two on the track nearest each
   * wall face of the lane (bow and stern positions). Never placed off a mapped track.
   */
  private placeMules(lanes: LaneGeom[], site: CanalLockSite): void {
    for (const l of lanes) {
      const chamberLen = site.lanes[0]?.chambers[0]?.lengthM ?? 300;
      const n = Math.max(1, Math.round((l.s1 - l.s0) / chamberLen));
      for (let c = 0; c < n; c++) {
        const cs0 = l.s0 + ((l.s1 - l.s0) * c) / n;
        const cs1 = l.s0 + ((l.s1 - l.s0) * (c + 1)) / n;
        for (const side of [1, -1]) {
          for (const f of [0.2, 0.8]) {
            const target = this.at(l, cs0 + (cs1 - cs0) * f, side * (l.width / 2 + 4));
            const hit = nearestOnTracks(this.tracks, target[0], target[1], 14);
            if (!hit) continue;
            this.mules.push({ x: hit.x, y: hit.y, ux: hit.ux, uy: hit.uy, model: MULE_MODEL });
          }
        }
      }
    }
  }

  /** True when (x, y) lies within `maxD` metres of a mapped towing track. */
  onMuleTrack(x: number, y: number, maxD: number): boolean {
    return nearestOnTracks(this.allTracks, x, y, maxD) !== null;
  }

  /**
   * Approach and guide walls over the water, as solid bands for the ship solver: a hull is kept
   * off them like off a quay, so a ship next to a lock entrance does not overlap the wall.
   */
  get approachWalls(): Pt[][] {
    const out: Pt[][] = [];
    for (const t of this.tracks) {
      for (let i = 0; i + 1 < t.length; i++) {
        const [x0, y0] = t[i];
        const [x1, y1] = t[i + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const l = Math.hypot(dx, dy) || 1;
        const nx = (-dy / l) * 4.5;
        const ny = (dx / l) * 4.5;
        out.push([
          [x0 + nx, y0 + ny],
          [x1 + nx, y1 + ny],
          [x1 - nx, y1 - ny],
          [x0 - nx, y0 - ny],
        ]);
      }
    }
    return out;
  }

  /** Lock wall slabs (solid, for the ship solver). */
  get wallRings(): Pt[][] {
    return this.walls;
  }

  /** Model files this layer draws (the static key waits for them). */
  get models(): string[] {
    const names = new Set<string>([...this.gates, ...this.mules].map((p) => p.model));
    return [...names];
  }

  /**
   * Concrete walls with their top raised by the wall height, the wall-top tracks, and at night
   * the floodlight pools. Called under the ground transform, inside the static bake.
   */
  /**
   * Lock floodlights along the wall tops.
   *
   * A lock chamber is worked at night under masts on both walls, and the walls are the only thing a
   * canal scene has to light: the 2026-12-11 Panama review measured "night locks barely lit" and the
   * whole canal read as "mostly flat darkness with few lights". One warm pool per 90 m of wall top,
   * drawn in the overhead pass so it sits on the coping rather than under it.
   */
  drawLockLights(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette, hs: number, nowSec: number): void {
    const night = palette.night;
    if (night < 0.25 || this.walls.length === 0) return;
    const up = camera.upVector();
    const lift = CANAL_WALL_TOP_M * hs;
    const step = 90; // metres between masts
    ctx.save();
    for (const ring of this.walls) {
      if (ring.length < 3) continue;
      // Walk the ring, placing a lamp every `step` metres of its perimeter.
      let acc = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (segLen < 1) continue;
        let along = step - acc;
        while (along < segLen) {
          const t = along / segLen;
          const wx = a[0] + (b[0] - a[0]) * t;
          const wy = a[1] + (b[1] - a[1]) * t;
          const p = camera.worldToScreen(wx + up.ux * lift, wy + up.uy * lift, 0);
          if (p.sx > -40 && p.sx < camera.viewportW + 40 && p.sy > -40 && p.sy < camera.viewportH + 40) {
            // Screen radius. Two reviews bracketed this: at `26 * zoom` (4 px here) the lamps were
            // invisible 1 px dots, and at a 9 px floor with 9 px spacing the halos overlapped into one
            // cream slab that washed out the locks and their labels. 3 px with a 0.34 peak alpha keeps
            // them as separate points at this zoom; the value still scales up when zoomed in.
            const r = Math.max(3, 22 * camera.zoom);
            const g = ctx.createRadialGradient(p.sx, p.sy, 0.5, p.sx, p.sy, r);
            g.addColorStop(0, `rgba(255, 232, 178, ${(0.34 * night).toFixed(3)})`);
            g.addColorStop(1, "rgba(255, 232, 178, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
            ctx.fill();
            // The lamp itself: a small bright dot that flickers very slightly so a row reads as lights.
            const flicker = 0.82 + 0.18 * Math.sin(nowSec * 1.7 + wx * 0.01 + wy * 0.013);
            ctx.fillStyle = `rgba(255, 244, 214, ${(0.9 * night * flicker).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, Math.max(1.1, 2 * camera.zoom), 0, Math.PI * 2);
            ctx.fill();
          }
          along += step;
        }
        acc = (acc + segLen) % step;
      }
    }
    ctx.restore();
  }

  drawWalls(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette, hs: number): void {
    const up = camera.upVector();
    const lift = CANAL_WALL_TOP_M * hs;
    const night = palette.night;
    const top = mixHex("#d9d4c7", "#5d6470", night * 0.8);
    const face = mixHex("#9f998c", "#2d333d", night * 0.85);
    const trace = (ring: readonly Pt[], dx: number, dy: number): void => {
      ctx.beginPath();
      ring.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + dx, y + dy) : ctx.lineTo(x + dx, y + dy)));
      ctx.closePath();
    };
    ctx.save();
    // Chamber pools: deeper tone in the sea-side step, lighter toward the lake (the water level
    // rises step by step), with a dark band where the wall shadows the water.
    for (const c of this.chambers) {
      trace(c.ring, 0, 0);
      ctx.fillStyle = mixHex(night > 0.5 ? "#16314a" : "#5f97ad", night > 0.5 ? "#21456a" : "#8cc3d3", c.step / 2);
      ctx.fill();
    }
    // Face: the slab swept from the water up to the top.
    ctx.fillStyle = face;
    for (const ring of this.walls) {
      for (let k = 0; k <= 4; k++) {
        trace(ring, (up.ux * lift * k) / 4, (up.uy * lift * k) / 4);
        ctx.fill();
      }
    }
    ctx.fillStyle = top;
    ctx.strokeStyle = mixHex("#f2eee4", "#7a828e", night * 0.8);
    ctx.lineWidth = 1.2;
    for (const ring of this.walls) {
      trace(ring, up.ux * lift, up.uy * lift);
      ctx.fill();
      ctx.stroke();
    }
    // Approach and guide walls carry the towing tracks out over the water.
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    ctx.strokeStyle = face;
    ctx.lineWidth = 9;
    for (const t of this.tracks) this.stroke(ctx, t, 0, 0);
    ctx.strokeStyle = top;
    for (const t of this.tracks) this.stroke(ctx, t, up.ux * lift, up.uy * lift);
    if (camera.zoom > 0.3) {
      ctx.strokeStyle = mixHex("#6f6a62", "#3b4452", night);
      ctx.lineWidth = 1.6;
      for (const t of this.tracks) this.stroke(ctx, t, up.ux * lift, up.uy * lift);
    }
    // Step reveal inside each chamber: a darker inner face on the lower chamber side and a bright
    // coping band on the upper, so the drop between two chambers reads as a step in the wall rather than
    // as two shades of blue water. Drawn at the wall top and pulled inward, because a stroke at water
    // level is the same colour as the water there and disappears (2026-07 Panama review, three passes).
    for (const c of this.chambers) {
      // Two fixes from the review: the band was flat black (unlit inner face, too harsh for the
      // diorama) and its width ignored the water level. The exposed wall above the water is now
      // proportional to each chamber's own step, so the drop at a gate is a jump in the band height,
      // and it is a shaded slate blue rather than black.
      const basinW = Math.max(2.0, 2.4 * hs);
      const exposed = (0.5 + c.step * 0.6) * basinW;
      const inward = basinW * 0.7;
      ctx.strokeStyle = mixHex("#8e9aa4", "#33414f", night * 0.8);
      ctx.lineWidth = Math.max(2.6, exposed * 2);
      trace(c.ring, up.ux * lift + up.ux * inward, up.uy * lift + up.uy * inward);
      ctx.stroke();
      ctx.strokeStyle = mixHex("#5d6873", "#1b2733", night * 0.85);
      ctx.lineWidth = Math.max(2.0, exposed * 1.1);
      trace(c.ring, up.ux * lift - up.ux * inward, up.uy * lift - up.uy * inward);
      ctx.stroke();
    }


    if (night > 0.3) {
      // Sodium floodlights: warm pools on the walls and the chamber water, bright lamp heads.
      ctx.globalCompositeOperation = "lighter";
      // Pools on the wall tops; the chamber water between them stays dark with a glint.
      const a = 0.2 * night;
      for (const [x0, y0] of this.lights) {
        const x = x0 + up.ux * lift;
        const y = y0 + up.uy * lift;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 30);
        g.addColorStop(0, `rgba(255, 196, 120, ${a.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(255, 170, 90, ${(a * 0.35).toFixed(3)})`);
        g.addColorStop(1, "rgba(255, 170, 90, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 30, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wall-top glow line: keeps the flight the brightest thing in the scene when zoomed out.
      ctx.strokeStyle = `rgba(255, 216, 150, ${(0.5 * night).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, 2.2 * camera.zoom);
      ctx.beginPath();
      for (const ring of this.walls) {
        ring.forEach(([x, y], i) => {
          const px = x + up.ux * lift;
          const py = y + up.uy * lift;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      }
      ctx.stroke();
      const pole = (CANAL_WALL_TOP_M + 16) * hs;
      ctx.fillStyle = `rgba(255, 232, 180, ${(0.95 * night).toFixed(3)})`;
      ctx.beginPath();
      for (const [x, y] of this.lights) {
        const px = x + up.ux * pole;
        const py = y + up.uy * pole;
        ctx.moveTo(px + 2.4, py);
        ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  private stroke(ctx: CanvasRenderingContext2D, pts: readonly Pt[], dx: number, dy: number): void {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + dx, y + dy) : ctx.lineTo(x + dx, y + dy)));
    ctx.stroke();
  }

  /** Gates and mules as baked model sprites, far to near. Returns false while a model is loading. */
  drawModels(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    hs: number,
    /** True when `ctx` already carries the camera's ground transform. */
    groundApplied = false
  ): boolean {
    const sprites = sharedModelSprites();
    const night = palette.night > 0.35;
    const items = [...this.gates, ...this.mules].sort(
      (p, q) => camera.depthOf(p.x, p.y) - camera.depthOf(q.x, q.y)
    );
    let ok = true;
    const ppm = quantisePpm(Math.min(6, Math.max(0.6, camera.zoom * 2)));
    for (const p of items) {
      const c = camera.worldToScreen(p.x, p.y);
      if (c.sx < -120 || c.sx > camera.viewportW + 120 || c.sy < -120 || c.sy > camera.viewportH + 120) continue;
      const v = camera.toScreenGround(p.ux, p.uy);
      // Mules drawn 1.6x so a 16 m locomotive still reads as a vehicle at diorama scale.
      const k = p.model === MULE_MODEL ? 1.6 : 1;
      const baked = sprites.get(p.model, {
        angle: Math.atan2(v.y, v.x),
        pitch: camera.pitch,
        lift: camera.lift,
        ppm,
        scale: [k, k, k * hs],
        night,
        shadow: false,
        nightLift: night ? 0.85 : 0,
        livery: night ? "floodlit" : "",
      });
      if (!baked) {
        ok = false;
        continue;
      }
      ctx.save();
      if (!groundApplied) camera.applyGroundTransform(ctx);
      if (p.model === MULE_MODEL) {
        const up = camera.upVector();
        ctx.translate(p.x + up.ux * CANAL_WALL_TOP_M * hs, p.y + up.uy * CANAL_WALL_TOP_M * hs);
      } else ctx.translate(p.x, p.y);
      ctx.rotate(-camera.rotation);
      ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
      ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
      ctx.restore();
    }
    return ok;
  }

  /**
   * Ships inside a flight: on the nearest lane's centre line, heading along the axis, drawn no
   * wider than the chamber, one hull per stretch of lane (a second ship takes the other lane or
   * lines up behind). Ships outside every flight are not returned.
   */
  /** A ship keeps the lane it entered: a lock chamber has no room to change lanes. */
  private readonly laneOf = new Map<string, LaneGeom>();
  private lastSnap = 0;

  snapShips(ships: readonly LockShip[], nowMs = 0): Map<string, LockPose> {
    const out = new Map<string, LockPose>();
    if (this.lanes.length === 0) return out;
    // Forget ships that have not been seen for ten minutes of scene time.
    if (nowMs - this.lastSnap > 600000) this.laneOf.clear();
    this.lastSnap = nowMs;
    const taken: Array<{ lane: LaneGeom; lo: number; hi: number }> = [];
    const order = [...ships].sort((p, q) => q.length - p.length || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    for (const s of order) {
      const pinned = this.laneOf.get(s.id);
      let best: { lane: LaneGeom; s: number; t: number } | null = null;
      if (pinned) {
        const rx = s.x - pinned.ox;
        const ry = s.y - pinned.oy;
        const along = rx * pinned.ax + ry * pinned.ay;
        if (along > pinned.s0 - 60 && along < pinned.s1 + 60) {
          best = { lane: pinned, s: along, t: rx * pinned.nx + ry * pinned.ny };
        }
      }
      for (const l of pinned ? [] : this.lanes) {
        const rx = s.x - l.ox;
        const ry = s.y - l.oy;
        const along = rx * l.ax + ry * l.ay;
        const t = rx * l.nx + ry * l.ny;
        if (along < l.s0 - 30 || along > l.s1 + 30 || Math.abs(t) > l.width / 2 + 45) continue;
        if (!best || Math.abs(t) < Math.abs(best.t)) best = { lane: l, s: along, t };
      }
      if (!best) continue;
      this.laneOf.set(s.id, best.lane);
      const half = s.length / 2 + 6;
      const free = (l: LaneGeom, at: number): boolean =>
        !taken.some((k) => k.lane === l && at - half < k.hi && at + half > k.lo);
      let lane = best.lane;
      let along = best.s;
      if (!free(lane, along)) {
        const other = this.lanes.find((l) => l !== lane && l.site === lane.site && free(l, along));
        if (other) lane = other;
        else {
          const blockers = taken.filter((k) => k.lane === lane).sort((p, q) => p.lo - q.lo);
          const behind = Math.min(...blockers.map((k) => k.lo)) - half;
          const ahead = Math.max(...blockers.map((k) => k.hi)) + half;
          along = Math.abs(behind - along) <= Math.abs(ahead - along) ? behind : ahead;
        }
      }
      taken.push({ lane, lo: along - half, hi: along + half });
      const [x, y] = this.at(lane, along, 0);
      const axisHeading = headingOf(lane.ax, lane.ay);
      const diff = (((s.heading - axisHeading) % 360) + 540) % 360 - 180;
      const pose: LockPose = { x, y, heading: Math.abs(diff) > 90 ? (axisHeading + 180) % 360 : axisHeading };
      if (s.beam > lane.width - 1) pose.beam = lane.width - 1;
      out.set(s.id, pose);
    }
    return out;
  }
}

/** Nearest point on any track within `maxD` metres, with the track direction there. */
export function nearestOnTracks(
  tracks: readonly (readonly Pt[])[],
  x: number,
  y: number,
  maxD: number
): { x: number; y: number; ux: number; uy: number } | null {
  let best: { x: number; y: number; ux: number; uy: number; d: number } | null = null;
  for (const t of tracks) {
    for (let i = 0; i + 1 < t.length; i++) {
      const [x0, y0] = t[i];
      const [x1, y1] = t[i + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) continue;
      const k = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
      const px = x0 + dx * k;
      const py = y0 + dy * k;
      const d = Math.hypot(px - x, py - y);
      if (d <= maxD && (!best || d < best.d)) {
        const l = Math.sqrt(l2);
        best = { x: px, y: py, ux: dx / l, uy: dy / l, d };
      }
    }
  }
  return best ? { x: best.x, y: best.y, ux: best.ux, uy: best.uy } : null;
}
