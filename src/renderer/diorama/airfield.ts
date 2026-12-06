import { hash01, pointInPolygon, signedArea, type Pt } from "./geometry";

/**
 * Airfield planning and drawing helpers: where aircraft park relative to the
 * terminal and its boarding bridges, what sits on a terminal roof, and a small
 * prism painter for bridges, ground equipment and rooftop units.
 */

export interface NearestHit {
  x: number;
  y: number;
  d: number;
  /** Unit direction of the edge that was hit. */
  ex: number;
  ey: number;
  poly: number;
}

/** Nearest point on the outline of any polygon. */
export function nearestOnPolys(p: Pt, polys: readonly (readonly Pt[])[]): NearestHit | null {
  let best: NearestHit | null = null;
  for (let k = 0; k < polys.length; k++) {
    const ring = polys[k];
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const qx = a[0] + dx * t;
      const qy = a[1] + dy * t;
      const d = Math.hypot(p[0] - qx, p[1] - qy);
      if (!best || d < best.d) {
        const len = Math.sqrt(len2);
        best = { x: qx, y: qy, d, ex: dx / len, ey: dy / len, poly: k };
      }
    }
  }
  return best;
}

/** Real airframe proportions (meters): the door is where a boarding bridge meets the fuselage. */
export const AIRFRAME = {
  narrow: { halfLen: 22.3, span: 36, doorF: 16.7, halfW: 2.0 },
  heavy: { halfLen: 37, span: 65, doorF: 29, halfW: 3.1 },
} as const;

export interface StandPlan {
  /** Airframe centre and nose direction (radians, world axes). */
  x: number;
  y: number;
  headingRad: number;
  heavy: boolean;
  occupied: boolean;
  doorX: number;
  doorY: number;
  /** Extra bridge segments to draw: fixed links to the terminal, or a whole bridge where the map has none. */
  bridges: Pt[][];
  seed: number;
}

export interface StandInput {
  /** Open boarding-bridge polylines from the map. */
  bridges: readonly (readonly Pt[])[];
  gates: readonly Pt[];
  terminals: readonly (readonly Pt[])[];
  /** Every building footprint: an airframe may not touch any of them. */
  obstacles: readonly (readonly Pt[])[];
  maxStands?: number;
}

/**
 * Park aircraft nose-in at the outer end of each boarding bridge, perpendicular
 * to the terminal wall, so airframe, bridge and building interlock. Gates with
 * no mapped bridge get a stand and a bridge derived from the wall itself.
 */
export function planStands(input: StandInput): StandPlan[] {
  const { bridges, gates, terminals, obstacles } = input;
  const max = input.maxStands ?? 140;
  if (terminals.length === 0) return [];
  const inAny = (x: number, y: number): boolean => obstacles.some((o) => pointInPolygon(x, y, o));

  interface End {
    x: number;
    y: number;
    nx: number;
    ny: number;
    d: number;
    near: Pt;
    nearD: number;
    qx: number;
    qy: number;
  }
  const ends: End[] = [];
  for (const b of bridges) {
    if (b.length < 2) continue;
    const a = b[0];
    const z = b[b.length - 1];
    const ha = nearestOnPolys(a, terminals);
    const hz = nearestOnPolys(z, terminals);
    if (!ha || !hz) continue;
    const farIsA = ha.d > hz.d;
    const far = farIsA ? a : z;
    const near = farIsA ? z : a;
    const hf = farIsA ? ha : hz;
    const hn = farIsA ? hz : ha;
    if (hf.d < 8 || hf.d > 95) continue;
    if (inAny(far[0], far[1])) continue;
    // Park square to the wall the bridge leaves from; fall back to the direction away from the nearest wall.
    let nx = hn.ey;
    let ny = -hn.ex;
    const out = (far[0] - hn.x) * nx + (far[1] - hn.y) * ny;
    if (out < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (Math.abs(out) < 0.6 * Math.hypot(far[0] - hn.x, far[1] - hn.y)) {
      nx = (far[0] - hf.x) / hf.d;
      ny = (far[1] - hf.y) / hf.d;
    }
    ends.push({
      x: far[0],
      y: far[1],
      nx,
      ny,
      d: hf.d,
      near,
      nearD: hn.d,
      qx: hn.x,
      qy: hn.y,
    });
  }
  ends.sort((p, q) => p.d - q.d);

  const stands: StandPlan[] = [];
  const tryPlace = (
    doorX: number,
    doorY: number,
    nx: number,
    ny: number,
    wantHeavy: boolean,
    extra: Pt[][],
    seed: number
  ): boolean => {
    for (const heavy of wantHeavy ? [true, false] : [false]) {
      const f = heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = -nx;
      const fy = -ny;
      const lx = fy;
      const ly = -fx;
      const cx = doorX - fx * f.doorF - lx * f.halfW;
      const cy = doorY - fy * f.doorF - ly * f.halfW;
      const probes: Pt[] = [
        [cx + fx * (f.halfLen + 5), cy + fy * (f.halfLen + 5)],
        [cx + fx * f.halfLen, cy + fy * f.halfLen],
        [cx - fx * 4 + (lx * f.span) / 2, cy - fy * 4 + (ly * f.span) / 2],
        [cx - fx * 4 - (lx * f.span) / 2, cy - fy * 4 - (ly * f.span) / 2],
        [cx - fx * f.halfLen, cy - fy * f.halfLen],
        [cx, cy],
      ];
      if (probes.some(([x, y]) => inAny(x, y))) continue;
      const clash = stands.some(
        (s) => Math.hypot(s.x - cx, s.y - cy) < 0.5 * (f.span + (s.heavy ? AIRFRAME.heavy.span : AIRFRAME.narrow.span)) * 1.04
      );
      if (clash) continue;
      stands.push({
        x: cx,
        y: cy,
        headingRad: Math.atan2(fy, fx),
        heavy,
        occupied: hash01(seed * 91.7, 3.3) > 0.2,
        doorX,
        doorY,
        bridges: extra,
        seed,
      });
      return true;
    }
    return false;
  };

  const used = new Array<boolean>(ends.length).fill(false);
  for (let i = 0; i < ends.length && stands.length < max; i++) {
    if (used[i]) continue;
    used[i] = true;
    const e = ends[i];
    const group = [e];
    for (let j = i + 1; j < ends.length; j++) {
      if (used[j]) continue;
      const o = ends[j];
      if (Math.hypot(o.x - e.x, o.y - e.y) < 26 && o.nx * e.nx + o.ny * e.ny > 0.8) {
        used[j] = true;
        group.push(o);
      }
    }
    const seed = hash01(e.x * 0.31, e.y * 0.23);
    const links: Pt[][] = [];
    for (const g of group) {
      if (g.nearD > 4 && g.nearD < 70) links.push([[g.qx, g.qy], [g.near[0], g.near[1]]]);
    }
    tryPlace(e.x, e.y, e.nx, e.ny, group.length >= 2 || (e.d > 40 && seed > 0.4), links, seed);
  }

  for (const g of gates) {
    if (stands.length >= max) break;
    if (stands.some((s) => Math.hypot(s.doorX - g[0], s.doorY - g[1]) < 60)) continue;
    const h = nearestOnPolys(g, terminals);
    if (!h || h.d > 40) continue;
    let nx: number;
    let ny: number;
    if (h.d > 3 && !pointInPolygon(g[0], g[1], terminals[h.poly])) {
      nx = (g[0] - h.x) / h.d;
      ny = (g[1] - h.y) / h.d;
    } else {
      nx = h.ey;
      ny = -h.ex;
      if (pointInPolygon(h.x + nx * 3, h.y + ny * 3, terminals[h.poly])) {
        nx = -nx;
        ny = -ny;
      }
    }
    const seed = hash01(g[0] * 0.31, g[1] * 0.23);
    const heavy = seed > 0.7;
    const f = heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
    const lx = -ny;
    const ly = nx;
    const out = 13 + f.halfLen - f.doorF;
    const doorX = h.x + nx * out + lx * f.halfW;
    const doorY = h.y + ny * out + ly * f.halfW;
    const bridge: Pt[] = [
      [h.x + lx * (f.halfW + 9), h.y + ly * (f.halfW + 9)],
      [doorX, doorY],
    ];
    tryPlace(doorX, doorY, nx, ny, heavy, [bridge], seed);
  }
  return stands;
}

export interface RoofCell {
  x: number;
  y: number;
  /** Unit direction of the cell's long side. */
  ux: number;
  uy: number;
  /** 0 solar panel, 1 skylight, 2 rooftop unit. */
  kind: 0 | 1 | 2;
}

/**
 * Solar arrays on a large roof: rows of panels that run parallel to each wall,
 * set back from the edge, so they follow piers and curved wings alike.
 */
export function planRoofCells(ring: readonly Pt[], seed: number, max = 2400): RoofCell[] {
  const n = ring.length;
  if (n < 3) return [];
  const ccw = signedArea(ring) > 0;
  const rings = [ring];
  const out: RoofCell[] = [];
  const pitch = 11.8;
  const rows = [9, 17.6];
  const clear = (x: number, y: number): boolean => {
    for (const c of out) {
      if (Math.abs(c.x - x) < 8.4 && Math.abs(c.y - y) < 8.4 && Math.hypot(c.x - x, c.y - y) < 8.4) return false;
    }
    return true;
  };
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.floor((len - 3) / pitch);
    if (count < 1) continue;
    const dx = (b[0] - a[0]) / len;
    const dy = (b[1] - a[1]) / len;
    // Inward normal (outward is (dy, -dx) for a positively wound ring)
    const ix = ccw ? -dy : dy;
    const iy = ccw ? dx : -dx;
    const start = (len - (count - 1) * pitch) / 2;
    for (let r = 0; r < rows.length; r++) {
      for (let k = 0; k < count; k++) {
        // A walkway every sixth panel; a few blocks stay bare.
        if (count > 7 && k % 6 === 5) continue;
        if (hash01(Math.floor(k / 6) * 5.3 + i * 1.7 + seed * 50, r * 2.1 + i) < 0.12) continue;
        const s = start + k * pitch;
        const x = a[0] + dx * s + ix * rows[r];
        const y = a[1] + dy * s + iy * rows[r];
        if (!pointInPolygon(x, y, ring)) continue;
        const h = nearestOnPolys([x, y], rings);
        if (!h || h.d < rows[r] - 1.5) continue;
        if (!clear(x, y)) continue;
        out.push({ x, y, ux: dx, uy: dy, kind: 0 });
        if (out.length >= max) return out;
      }
    }
  }
  // Rooftop plant along the spine of wide roofs
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 40) continue;
    const dx = (b[0] - a[0]) / len;
    const dy = (b[1] - a[1]) / len;
    const ix = ccw ? -dy : dy;
    const iy = ccw ? dx : -dx;
    for (let s = 20; s < len - 20; s += 34) {
      if (hash01(s * 0.37 + i, seed * 9 + i * 0.7) > 0.5) continue;
      const x = a[0] + dx * s + ix * 28;
      const y = a[1] + dy * s + iy * 28;
      if (!pointInPolygon(x, y, ring)) continue;
      const h = nearestOnPolys([x, y], rings);
      if (!h || h.d < 24 || !clear(x, y)) continue;
      out.push({ x, y, ux: dx, uy: dy, kind: 2 });
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** Rectangle footprint centred on (cx, cy), long side along the unit direction (dx, dy). */
export function boxRing(cx: number, cy: number, dx: number, dy: number, len: number, wid: number): Pt[] {
  const hx = (dx * len) / 2;
  const hy = (dy * len) / 2;
  const wx = (-dy * wid) / 2;
  const wy = (dx * wid) / 2;
  return [
    [cx + hx + wx, cy + hy + wy],
    [cx + hx - wx, cy + hy - wy],
    [cx - hx - wx, cy - hy - wy],
    [cx - hx + wx, cy - hy + wy],
  ];
}

export interface PrismStyle {
  top: string;
  sideLit: string;
  sideDark: string;
  /** Outline color and width (world units); omitted = no outline. */
  ink?: string;
  inkWidth?: number;
}

/**
 * Paint a prism between heights z0 and z1 in ground-transformed world space:
 * the walls that face the viewer, then the top. `up` is the camera's up vector,
 * `view` its toward-viewer vector, `sun` the direction shadows fall.
 */
export function drawPrism(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  ring: readonly Pt[],
  z0: number,
  z1: number,
  up: { ux: number; uy: number },
  view: { vx: number; vy: number },
  sun: { dx: number; dy: number },
  style: PrismStyle
): void {
  const n = ring.length;
  if (n < 3) return;
  const ccw = signedArea(ring) > 0;
  const bx = up.ux * z0;
  const by = up.uy * z0;
  const tx = up.ux * z1;
  const ty = up.uy * z1;
  const ink = style.ink && style.inkWidth ? style.ink : null;
  if (ink) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = style.inkWidth ?? 1;
    ctx.lineJoin = "round";
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const c = ring[(i + 1) % n];
    const ex = c[0] - a[0];
    const ey = c[1] - a[1];
    const nx = ccw ? ey : -ey;
    const ny = ccw ? -ex : ex;
    if (nx * view.vx + ny * view.vy <= 0) continue;
    ctx.beginPath();
    ctx.moveTo(a[0] + bx, a[1] + by);
    ctx.lineTo(c[0] + bx, c[1] + by);
    ctx.lineTo(c[0] + tx, c[1] + ty);
    ctx.lineTo(a[0] + tx, a[1] + ty);
    ctx.closePath();
    ctx.fillStyle = -nx * sun.dx - ny * sun.dy > 0 ? style.sideLit : style.sideDark;
    ctx.fill();
    if (ink) ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (i === 0) ctx.moveTo(ring[i][0] + tx, ring[i][1] + ty);
    else ctx.lineTo(ring[i][0] + tx, ring[i][1] + ty);
  }
  ctx.closePath();
  ctx.fillStyle = style.top;
  ctx.fill();
  if (ink) ctx.stroke();
}

/** Blend two '#rrggbb' colors (k = 0 first, 1 second) into an 'rgb()' string. */
export function mixHex(a: string, b: string, k: number): string {
  const t = Math.max(0, Math.min(1, k));
  const pa = parseInt(a.slice(1, 7), 16);
  const pb = parseInt(b.slice(1, 7), 16);
  const ch = (shift: number): number => {
    const va = (pa >> shift) & 255;
    const vb = (pb >> shift) & 255;
    return Math.round(va + (vb - va) * t);
  };
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
