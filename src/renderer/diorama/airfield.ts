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
  /** Validated mapped bridge, oriented from the terminal to the aircraft door. */
  bridges: Pt[][];
  seed: number;
  /**
   * How the bridge reaches the wall: mapped to it ("wall"), through a fixed link
   * evidenced by a gate node ("linked": bridges[0][0] -> bridges[0][1] is that
   * link), or a wall-mounted bridge at a gate node of a terminal whose bridges
   * are not mapped at all ("gate").
   */
  source: "wall" | "linked" | "gate";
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

/** Distance between closed segments, including crossings and collinear overlap. */
function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const pointDistance = (p: Pt, q: Pt, r: Pt) => {
    const dx = r[0] - q[0], dy = r[1] - q[1];
    const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy);
  };
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
  return Math.min(pointDistance(a, c, d), pointDistance(b, c, d), pointDistance(c, a, b), pointDistance(d, a, b));
}

function pathClashes(a: readonly Pt[], b: readonly Pt[], clearance = 3.6): boolean {
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      if (segmentDistance(a[i - 1], a[i], b[j - 1], b[j]) < clearance) return true;
    }
  }
  return false;
}

function pathHitsRing(path: readonly Pt[], ring: readonly Pt[], clearance = 0): boolean {
  return path.some(([x, y]) => pointInPolygon(x, y, ring)) || pathClashes(path, [...ring, ring[0]], clearance + 1e-6);
}

/** Conservative top-down fuselage, wing and tail envelopes, in scene metres. */
export function standFootprints(s: Pick<StandPlan, "x" | "y" | "headingRad" | "heavy">): Pt[][] {
  const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
  const fx = Math.cos(s.headingRad), fy = Math.sin(s.headingRad);
  const world = (ring: Pt[]): Pt[] => ring.map(([u, v]) => [s.x + fx * u + fy * v, s.y + fy * u - fx * v]);
  return [
    world([[-f.halfLen, -f.halfW], [f.halfLen, -f.halfW], [f.halfLen, f.halfW], [-f.halfLen, f.halfW]]),
    world([[f.halfLen * 0.24, 0], [-f.halfLen * 0.2, -f.span / 2], [-f.halfLen * 0.42, -f.span / 2], [-f.halfLen * 0.22, 0], [-f.halfLen * 0.42, f.span / 2], [-f.halfLen * 0.2, f.span / 2]]),
    world([[-f.halfLen * 0.55, 0], [-f.halfLen * 0.9, -f.span * 0.23], [-f.halfLen, -f.span * 0.23], [-f.halfLen * 0.8, 0], [-f.halfLen, f.span * 0.23], [-f.halfLen * 0.9, f.span * 0.23]]),
  ];
}

/** Where each mapped bridge left the planner (counts only, for reproduction tests). */
export interface StandStats {
  /** Open mapped bridge polylines offered to the planner. */
  bridges: number;
  /** Near end touches or starts inside a terminal wall (within 12 m). */
  wallContact: number;
  /** Near end detached from the wall but joined by a fixed link that a mapped gate node evidences. */
  gateLinked: number;
  /** Near end detached and no mapped gate evidences a fixed link. */
  detached: number;
  /** Door end too close to, too far from, or inside a terminal. */
  doorRange: number;
  /** Duplicate, crossing or rotunda-sharing path of an already accepted stand. */
  pathClash: number;
  /** No airframe fits: bridge enters the fuselage or wing away from the front port door. */
  doorPath: number;
  /** No airframe fits: airframe would touch a building. */
  building: number;
  /** No airframe fits: airframe or bridge would touch another stand. */
  standOverlap: number;
  /** Stand limit reached. */
  capped: number;
  /** Planned stands. */
  stands: number;
  /** Planned stands served by a gate-evidenced fixed link. */
  linkedStands: number;
  /** Wall gate nodes of terminals that have no mapped bridge at all (offered as wall-mounted bridges). */
  gateOnly: number;
  /** Planned stands at such gate nodes. */
  gateStands: number;
  /** Planned stands with a wide-body airframe. */
  heavy: number;
}

/** A detached bridge may start this far from the wall at a rotunda. */
const MAX_FIXED_LINK = 60;
/** A gate node within this distance of the wall marks a boarding door in it. */
const GATE_WALL = 15;
/** A gate this close to the rotunda end is the one it serves. */
const GATE_ROTUNDA = 45;
/** ...and it sits this close to the fixed link's foot on the wall. */
const GATE_FOOT = 15;
/** Bridge ends this close share one rotunda (multi-door wide-body stand). */
const SHARED_ROTUNDA = 8;
/** A terminal with at least this many wall gates and no mapped bridge has unmapped bridges. */
const GATE_ONLY_MIN = 6;
/** Nose clearance in front of the door line a gate node marks (wall-mounted bridge). */
const GATE_NOSE = 5;
/** Wall-mounted bridge angle from the wall normal toward the front port door. */
const GATE_BRIDGE_ANGLE = (35 * Math.PI) / 180;
/**
 * Clearance between adjacent parked airframe envelopes. A wide-body (code E)
 * pair uses the ICAO Annex 14 (3.13.6) code D/E/F value, 7.5 m: the old 3 m let
 * Incheon T1 wide-body wingtips sit 4 m apart. Two narrow-bodies keep the
 * envelope's 3 m (their wing envelope is already drawn wider than the A321's
 * swept tip), which is what the SFO fixture plan of 75 stands was built on.
 */
const STAND_CLEARANCE = { narrow: 3, heavy: 7.5 } as const;
/** An apron-drive tunnel parked with no aircraft on the stand retracts to about this length. */
export const RETRACTED_TUNNEL = 15;

/**
 * Bridge drawn while its stand is empty: the telescopic last span is retracted
 * toward its rotunda (or the wall for a wall-mounted bridge) instead of
 * reaching for a door that is not there.
 */
export function retractedBridge(path: readonly Pt[]): Pt[] {
  if (path.length < 2) return path.map((p) => [p[0], p[1]] as Pt);
  const out = path.map((p) => [p[0], p[1]] as Pt);
  const a = out[out.length - 2], b = out[out.length - 1];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len > RETRACTED_TUNNEL) {
    const k = RETRACTED_TUNNEL / len;
    out[out.length - 1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  return out;
}

/**
 * Mapped bridges create stands. Next to mapped bridges a gate node does not
 * prove a bridge exists (it may be a bus gate). Only a terminal with many wall
 * gates and not one mapped bridge gets wall-mounted bridges at its gate nodes
 * (see below). Keep one complete, validated path per stand, rather than
 * drawing raw OSM paths plus guessed links independently.
 *
 * Some airports (Incheon T1/T2) map only the movable apron-drive tunnel: its
 * rotunda end sits 15-60 m off the pier wall and the fixed walkway is not
 * mapped. Such a bridge is joined to the wall only when a mapped gate node sits
 * at that wall next to the rotunda, and the straight fixed link from the wall
 * clears every other building. Without that gate evidence it stays rejected.
 * References: https://www.flysfo.com/maps, https://www.openstreetmap.org/relation/3917466
 * and the OSM source bundled per scene.
 */
export function planStands(input: StandInput, stats?: StandStats): StandPlan[] {
  const { bridges, terminals, obstacles, gates } = input;
  const max = input.maxStands ?? 140;
  const st: StandStats = stats ?? {
    bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
    doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0, heavy: 0,
  };
  if (!terminals.length) return [];
  const inside = (p: Pt) => terminals.some((ring) => pointInPolygon(p[0], p[1], ring));
  const nonTerminal = obstacles.filter((o) => !terminals.includes(o));
  // Gate nodes at (or just inside) a terminal wall: mapped boarding doors.
  const wallGates = gates.filter((g) => inside(g) || (nearestOnPolys(g, terminals)?.d ?? Infinity) <= GATE_WALL);
  const oriented: Pt[][] = [];
  for (const raw of bridges) {
    if (raw.length < 2) continue;
    const a = nearestOnPolys(raw[0], terminals), z = nearestOnPolys(raw[raw.length - 1], terminals);
    if (!a || !z) continue;
    const path = (a.d <= z.d ? [...raw] : [...raw].reverse()).filter((p, i, pts) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.01);
    if (path.length >= 2) oriented.push(path);
  }
  st.bridges = oriented.length;
  type Source = StandPlan["source"];
  const candidates: { path: Pt[]; nx: number; ny: number; distance: number; source: Source; shared: boolean }[] = [];
  for (const path of oriented) {
    const near = nearestOnPolys(path[0], terminals)!;
    const far = nearestOnPolys(path[path.length - 1], terminals)!;
    const shared = oriented.some((o) => o !== path && Math.hypot(o[0][0] - path[0][0], o[0][1] - path[0][1]) < SHARED_ROTUNDA);
    let linked = false;
    if (!inside(path[0]) && near.d > 12) {
      // Do not invent missing links from unrelated detached geometry.
      const foot: Pt = [near.x, near.y];
      // The link lands where the mapped door is: the gate node sits next to
      // the link's wall foot, not merely somewhere near the rotunda.
      const evidenced = near.d <= MAX_FIXED_LINK &&
        wallGates.some((g) => Math.hypot(g[0] - path[0][0], g[1] - path[0][1]) <= GATE_ROTUNDA &&
          Math.hypot(g[0] - foot[0], g[1] - foot[1]) <= GATE_FOOT &&
          (nearestOnPolys(g, terminals)?.d ?? 0) < near.d) &&
        !nonTerminal.some((o) => pathHitsRing([foot, path[0]], o));
      if (!evidenced) { st.detached++; continue; }
      path.unshift(foot);
      linked = true;
      st.gateLinked++;
    } else st.wallContact++;
    if (far.d < 8 || far.d > 95 || inside(path[path.length - 1])) { st.doorRange++; continue; }
    // Clip at the actual wall intersection, retaining short two-node bridges.
    while (path.length > 1 && inside(path[1])) path.shift();
    if (inside(path[0])) {
      let lo = path[0], hi = path[1];
      for (let i = 0; i < 32; i++) {
        const mid: Pt = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
        if (inside(mid)) lo = mid; else hi = mid;
      }
      path[0] = hi;
    }
    const end = path[path.length - 1];
    let nx = near.ey, ny = -near.ex;
    if ((end[0] - near.x) * nx + (end[1] - near.y) * ny < 0) { nx = -nx; ny = -ny; }
    candidates.push({ path, nx, ny, distance: far.d, source: linked ? "linked" : "wall", shared });
  }
  // A terminal with many wall gates but not one mapped bridge (Incheon's
  // concourse, relation 6309696: 30 gate nodes, 0 jet_bridge ways) has its
  // bridges unmapped, not absent. Each wall gate there gets one straight
  // wall-mounted bridge to the front port door of a nose-in airframe; every
  // fit and overlap check below still applies. Terminals with any mapped
  // bridge keep the rule that a gate node alone proves nothing.
  const mapped = new Set(oriented.map((o) => nearestOnPolys(o[0], terminals)!.poly));
  const gatesPer = new Map<number, { g: Pt; hit: NearestHit }[]>();
  for (const g of wallGates) {
    const hit = nearestOnPolys(g, terminals)!;
    if (mapped.has(hit.poly)) continue;
    gatesPer.set(hit.poly, [...(gatesPer.get(hit.poly) ?? []), { g, hit }]);
  }
  for (const list of gatesPer.values()) {
    if (list.length < GATE_ONLY_MIN) continue;
    for (const { g, hit } of list) {
      st.gateOnly++;
      let nx = hit.ey, ny = -hit.ex;
      // Outward normal: away from the terminal interior.
      if (inside([hit.x + nx * 0.5, hit.y + ny * 0.5])) { nx = -nx; ny = -ny; }
      const gateDepth = inside(g) ? 0 : hit.d;
      const depth = gateDepth + GATE_NOSE + (AIRFRAME.heavy.halfLen - AIRFRAME.heavy.doorF);
      const side = depth * Math.tan(GATE_BRIDGE_ANGLE);
      // Port side of a nose-in airframe (heading -n) is (-ny, nx); the bridge
      // stands on that side and angles in to the door.
      const door: Pt = [hit.x + nx * depth + ny * side, hit.y + ny * depth - nx * side];
      const path: Pt[] = [[hit.x, hit.y], door];
      if (inside(door) || nonTerminal.some((o) => pathHitsRing(path, o))) { st.doorRange++; continue; }
      candidates.push({ path, nx, ny, distance: depth, source: "gate", shared: false });
    }
  }
  // Paths mapped to the wall come first; gate-evidenced links never displace
  // them, and wall-mounted bridges at bare gate nodes come last.
  const rank: Record<Source, number> = { wall: 0, linked: 1, gate: 2 };
  candidates.sort((a, b) => rank[a.source] - rank[b.source] || a.distance - b.distance);
  const stands: StandPlan[] = [];
  for (const { path, nx, ny, distance, source, shared } of candidates) {
    const linked = source === "linked";
    if (stands.length >= max) { st.capped++; continue; }
    // Reversed duplicates, branched duplicates and crossings share the same check.
    if (stands.some((s) => s.bridges.some((b) => pathClashes(path, b)))) { st.pathClash++; continue; }
    const [doorX, doorY] = path[path.length - 1];
    const seed = hash01(doorX * 0.31, doorY * 0.23);
    // Two apron-drive tunnels from one detached rotunda serve the two forward
    // doors of a wide-body. (Wall-attached branches are duplicates, not doors.)
    // Bare gate nodes at a wide-body concourse take either type.
    const order = linked && shared ? [true, false] : (distance > 40 || source === "gate") && seed > 0.4 ? [true, false] : [false];
    let reason: "doorPath" | "building" | "standOverlap" = "doorPath";
    let placed = false;
    for (const heavy of order) {
      const f = heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = -nx, fy = -ny, lx = fy, ly = -fx;
      const s: StandPlan = {
        x: doorX - fx * f.doorF - lx * f.halfW,
        y: doorY - fy * f.doorF - ly * f.halfW,
        headingRad: Math.atan2(fy, fx), heavy, occupied: hash01(seed * 91.7, 3.3) > 0.2,
        doorX, doorY, bridges: [path], seed, source,
      };
      const hulls = standFootprints(s);
      // A bridge must approach the port/front door from outside, never travel
      // through the fuselage or behind the door across the wing. Permit only
      // the cab's final 2 metres to touch the fuselage at the door.
      const safePath: Pt[] = path.slice(0, -1);
      const prev = path[path.length - 2];
      const len = Math.hypot(prev[0] - doorX, prev[1] - doorY);
      safePath.push([doorX + (prev[0] - doorX) * Math.min(1, 2 / len), doorY + (prev[1] - doorY) * Math.min(1, 2 / len)]);
      if (hulls.some((h) => pathHitsRing(safePath, h))) { reason = "doorPath"; continue; }
      if (hulls.some((h) => obstacles.some((o) => pathHitsRing([...h, h[0]], o, 2) || pointInPolygon(o[0][0], o[0][1], h)))) { reason = "building"; continue; }
      if (stands.some((other) => {
        const others = standFootprints(other);
        const clearance = heavy || other.heavy ? STAND_CLEARANCE.heavy : STAND_CLEARANCE.narrow;
        return hulls.some((h) => others.some((o) => pathHitsRing([...h, h[0]], o, clearance) || pointInPolygon(o[0][0], o[0][1], h))) ||
          other.bridges.some((b) => hulls.some((h) => pathHitsRing(b, h, 1.8))) ||
          others.some((h) => pathHitsRing(path, h, 1.8));
      })) { reason = "standOverlap"; continue; }
      stands.push(s);
      placed = true;
      if (linked) st.linkedStands++;
      if (source === "gate") st.gateStands++;
      if (heavy) st.heavy++;
      break;
    }
    if (!placed) st[reason]++;
  }
  st.stands = stands.length;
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

/** Ground traffic keeps its reported position; do not snap ADS-B to a guessed
 * gate. Reject an unsafe visual footprint instead of painting it on a roof,
 * across a bridge or on an already occupied decorative stand. */
export function groundFootprintClear(
  footprint: readonly Pt[],
  obstacles: readonly (readonly Pt[])[],
  bridges: readonly (readonly Pt[])[],
  occupied: readonly (readonly Pt[])[]
): boolean {
  const closed = [...footprint, footprint[0]];
  return ![...obstacles, ...occupied].some((ring) =>
    pathHitsRing(closed, ring, 2) || pointInPolygon(ring[0][0], ring[0][1], footprint)
  ) && !bridges.some((path) => pathHitsRing(path, footprint, 1.8));
}

/** Cache visibility decisions, not telemetry objects: a fresh array and changed
 * callsign/route/airborne position must still reach the renderer each frame.
 * One instance belongs to one immutable airport geometry. Exact coordinates
 * avoid quantisation letting a moving aircraft cross a collision boundary. */
export class GroundTrafficVisibilityCache {
  private signature = "";
  private visible = new Set<string>();

  filter<T extends { id: string; onGround: boolean; x: number; y: number; heading: number; aircraftType: string }>(
    flights: readonly T[],
    modelSignature: string,
    resolve: (ground: readonly T[]) => ReadonlySet<string>
  ): T[] {
    // Linear signature scan is deliberately independent of input array identity.
    // Only geometry-affecting ground data invalidate expensive polygon checks.
    const ground = flights.filter((ac) => ac.onGround);
    const signature = JSON.stringify([modelSignature, ground.map((ac) => [ac.id, ac.x, ac.y, ac.heading, ac.aircraftType])]);
    if (signature !== this.signature) {
      this.visible = new Set(resolve(ground));
      this.signature = signature;
    }
    return flights.filter((ac) => !ac.onGround || this.visible.has(ac.id));
  }
}
