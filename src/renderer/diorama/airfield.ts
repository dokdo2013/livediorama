import { hash01, openRing, pointInPolygon, signedArea, type Pt } from "./geometry";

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
  gateRef?: string;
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

/** A mapped `aeroway=gate` node; `dir` is its tagged outward direction (radians) when OSM has one. */
export interface GateNode {
  ref?: string;
  pt: Pt;
  dir?: number;
}

/** Gate nodes arrive as bare points (no direction evidence) or with a tagged direction. */
export type GateInput = Pt | GateNode;

export interface StandInput {
  /** Open boarding-bridge polylines from the map, plus closed-ring bridges reduced to centre lines. */
  bridges: readonly (readonly Pt[])[];
  gates: readonly GateInput[];
  terminals: readonly (readonly Pt[])[];
  /** Every building footprint: an airframe may not touch any of them. */
  obstacles: readonly (readonly Pt[])[];
  maxStands?: number;
  /** Actual airframe class, when a gateboard identifies this gate. */
  gateHeavy?: (ref: string | undefined) => boolean | undefined;
}

/**
 * How far a mapped gate node can sit from a bridge start and still label that
 * stand. Measured over the 11 hubs from each bridge's terminal-side endpoint:
 * Incheon 85/85 bridges within 80 m of a ref gate (median 20 m, max 71),
 * San Francisco 135/136, JFK 144/149, Haneda 78/84, Changi 79/79, Dubai
 * 194/198, Heathrow 15/16, CDG 31/31, Sao Paulo 52/52. Frankfurt maps only 9
 * bridges and most sit hundreds of metres from a ref gate; those stands keep
 * no label and stay magical rather than borrowing a neighbour's airframe.
 */
const GATE_REF_RADIUS = 80;

const gatePoint = (g: GateInput): Pt => (Array.isArray(g) ? (g as Pt) : (g as GateNode).pt);

/**
 * OSM `direction` (compass degrees, 0 = north, clockwise) to the planner's world angle.
 * World axes are x east, y south (LocalProjection), so north is -y: bearing 0 -> (0, -1), 90 -> (1, 0).
 */
export function compassToWorldRad(bearingDeg: number): number {
  return ((bearingDeg - 90) * Math.PI) / 180;
}

/** Tagged outward direction of a gate node, or undefined when OSM carries none. */
const gateDirection = (g: GateInput): number | undefined =>
  Array.isArray(g) ? undefined : (g as GateNode).dir;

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

interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const EMPTY_BOUNDS: Bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };

function growBounds(b: Bounds, r: readonly Pt[]): void {
  for (const [x, y] of r) {
    if (x < b.x0) b.x0 = x;
    if (y < b.y0) b.y0 = y;
    if (x > b.x1) b.x1 = x;
    if (y > b.y1) b.y1 = y;
  }
}

function pathHitsRing(path: readonly Pt[], ring: readonly Pt[], clearance = 0): boolean {
  return path.some(([x, y]) => pointInPolygon(x, y, ring)) || pathClashes(path, [...ring, ring[0]], clearance + 1e-6);
}

/**
 * `pathHitsRing` after a bounding-box rejection. A ring and a path that never
 * come within `clearance` of each other cannot touch, and the box test is two
 * comparisons per ring corner against a full segment distance per pair, which is
 * what made the per-candidate building scan the dominant cost (Paris CDG has 380
 * building rings and 86 stands).
 */
function pathHitsRingBoxed(path: readonly Pt[], ring: readonly Pt[], box: Bounds, clearance = 0): boolean {
  let px0 = Infinity, py0 = Infinity, px1 = -Infinity, py1 = -Infinity;
  for (const [x, y] of path) {
    if (x < px0) px0 = x;
    if (y < py0) py0 = y;
    if (x > px1) px1 = x;
    if (y > py1) py1 = y;
  }
  if (px1 + clearance < box.x0 || box.x1 + clearance < px0) return false;
  if (py1 + clearance < box.y0 || box.y1 + clearance < py0) return false;
  return pathHitsRing(path, ring, clearance);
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
  /** Wall gate nodes whose OSM tag carried an outward direction (used as is). */
  gateDirected: number;
  /** Gate stands parked nose-in off the pier flank along the pier's row direction. */
  gateSide: number;
  /** Gate stands that kept their own wall facet normal (no pier row to follow). */
  gateFacet: number;
  /** Gate feet on a rounded pier end cap, where no airframe fits inside the footprint. */
  gateEndCap: number;
}

/** A detached bridge may start this far from the wall at a rotunda. */
const MAX_FIXED_LINK = 60;
/** A gate node within this distance of the wall marks a boarding door in it. */
const GATE_WALL = 15;
/** Projecting glass boarding rotundas (e.g. Incheon T2 gates 248-253) sit 15-26 m off the roof footprint. */
const GATE_ROTUNDA_WALL = 26;
/** Maximum standoff depth attributed to a rotunda-placed gate node so its bridge stays <= GATE_MAX_BRIDGE. */
const GATE_ROTUNDA_MAX_DEPTH = 15;
/** Minimum fraction of a pier's mapped gates already backed by accepted bridges before treating the pier as mapped. */
const PIER_MAPPED_COVERAGE = 0.90;
/** A wall gate this far from every accepted bridge on a mostly-mapped pier marks an unmapped wing (e.g. ICN T1 east). */
const GATE_UNMAPPED_WING = 55;
/** A wall gate within this distance of an accepted bridge foot is already served by that bridge. */
const GATE_BRIDGE_COVER = 35;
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
/**
 * Extra metres out from the wall a wall-mounted stand may be set back while
 * its airframe still fits. OSM maps the gate node, not where the nose stops, so
 * the planner searches this band outwards and takes the first setback that
 * clears every building and neighbouring stand.
 */
const GATE_SETBACKS = [3, 6, 9, 12, 16, 20] as const;
/** Longest wall-mounted bridge a gate node can evidence (m). */
const GATE_MAX_BRIDGE = 40;
/**
 * How far into the wall of its own pier a wing or stabiliser envelope may reach
 * (m). The mapped pier outline is a rounded façade and the envelope is a
 * rectangle drawn slightly wider than a real wingtip, so a nose-in stand at the
 * correct standoff still overlaps it by a fraction of a metre. Measured on
 * Heathrow T5A/T5C and Frankfurt A/J: the flank stands that fit overlap 0.25 to
 * 2.4 m; the ones 19 m in are crossing a different building entirely and stay
 * rejected. Keeping 0 m here dropped 15 of T5A's 25 gates.
 */
const WALL_SETBACK = 3;
/** Cell size and margin of the placed-stand index (m); see `placeIndex`. */
const STAND_INDEX_CELL = 120;
const STAND_INDEX_MARGIN = 60;
/** Wall-mounted bridge angle from the wall normal toward the front port door. */
const GATE_BRIDGE_ANGLE = (35 * Math.PI) / 180;
/**
 * Clearance between adjacent parked airframe envelopes. Any pair with a
 * wide-body (code E) uses the ICAO Annex 14 (3.13.6) code D/E/F value, 7.5 m:
 * the old 3 m let Incheon T1 wide-body wingtips sit 4.0 m and 6.3 m apart. The
 * mixed narrow/wide pair takes the same 7.5 m, the upper end of the 4.5-7.5 m
 * band, because the wide-body's wing envelope dominates the closest approach.
 * Every pair is checked, not only wide-wide ones (tests/incheon-stands.test.ts
 * measures the smallest gap per pair type). Two narrow-bodies keep 3 m, which is
 * this envelope's own wing allowance (drawn wider than an A321's swept tip) and
 * what the SFO fixture plan of 75 stands was built on.
 */
export const STAND_CLEARANCE = { narrow: 3, mixed: 7.5, heavy: 7.5 } as const;
/**
 * An apron-drive tunnel parked with no aircraft on the stand retracts to about
 * this length: the last span never sticks out further than this from its rotunda
 * or wall foot. tests/incheon-stands.test.ts measures the drawn reach.
 */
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
 * A gate foot counts as being on the pier's rounded end cap when its wall facet
 * faces along the pier axis more than across it, by at least this margin
 * (cosine difference). Below it, the gate is on the flank and parks off the flank.
 */
const GATE_END_CAP_BIAS = 0.15;
/** A gate foot this close to a pier end, along the axis, is on the end cap. */
const GATE_END_ZONE = 25;
/**
 * Below this length-to-width ratio a building has no pier row: its principal
 * axis is meaningless, so gate headings keep the mapped wall normal instead of
 * being snapped to an invented axis. Incheon's concourse is 10.8, Heathrow's
 * square blocks 1.0.
 */
const GATE_AXIS_MIN_ASPECT = 2.5;

/**
 * Long axis of a pier footprint: the direction its gate rows run in, plus the
 * footprint's own proportions so callers can tell a real pier from a block.
 */
function pierAxis(ring: readonly Pt[]): { ux: number; uy: number; min: number; max: number; aspect: number } {
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
  const cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of ring) {
    const dx = p[0] - cx, dy = p[1] - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  const along = ring.map((p) => p[0] * ux + p[1] * uy);
  const across = ring.map((p) => -p[0] * uy + p[1] * ux);
  const min = Math.min(...along), max = Math.max(...along);
  const width = Math.max(...across) - Math.min(...across);
  return { ux, uy, min, max, aspect: width > 1 ? (max - min) / width : 0 };
}

/**
 * Centre line of a closed boarding-bridge footprint (Frankfurt maps every
 * jet_bridge as a closed polygon, so the open-way filter used to drop all of
 * them and the scene planned 0 stands from bridges). The footprint's long axis
 * is its principal component; the centre line runs between the extremes along
 * it, through the centroid. Pure function: same ring in, same line out.
 */
export function bridgeRingCenterline(ring: readonly Pt[]): Pt[] {
  const pts = openRing(ring);
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]] as Pt);
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) {
    const dx = p[0] - cx, dy = p[1] - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  const along = pts.map((p) => (p[0] - cx) * ux + (p[1] - cy) * uy);
  const lo = Math.min(...along), hi = Math.max(...along);
  // A footprint with no usable long axis (round hut) yields the centroid twice; skip it.
  if (!(hi - lo > 4)) return [];
  return [[cx + ux * lo, cy + uy * lo], [cx + ux * hi, cy + uy * hi]];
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
  const max = input.maxStands ?? 260;
  const st: StandStats = stats ?? {
    bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
    doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0,
    heavy: 0, gateDirected: 0, gateSide: 0, gateFacet: 0, gateEndCap: 0,
  };
  if (!terminals.length) return [];
  /**
   * One physical pier is often mapped as several overlapping footprint ways:
   * Frankfurt's Terminal 1 Flugsteig A is drawn twice (170 and 159 vertices,
   * 46% of one's vertices inside the other), Heathrow has five such pairs and
   * Paris CDG twelve. Attribution by footprint index then splits one pier's
   * gates between two ids, and the duplicate copy, which owns no gates of its
   * own, is listed as a pier with 0 stands.
   *
   * `canonical[i]` maps every footprint to the first footprint it duplicates, so
   * gate, bridge and stand attribution agree on one id per physical pier. The
   * outlines are never merged geometrically: building clearance and drawing are
   * unchanged, only attribution is unified.
   */
  // A duplicate way shares at least this share of its vertices with the other
  // footprint. Measured: Frankfurt #10/#11 sit at 0.46/0.50, Heathrow's five
  // pairs at 0.44-0.51, CDG's twelve at 0.30-0.53; genuinely separate piers of
  // one terminal are below 0.1 (they touch along a wall, they do not nest).
  const DUPLICATE_SHARE = 0.3;
  const canonical: number[] = terminals.map((_, i) => i);
  for (let i = terminals.length - 1; i >= 0; i--) {
    for (let j = 0; j < i; j++) {
      const inner = terminals[i].filter(([x, y]) => pointInPolygon(x, y, terminals[j])).length / terminals[i].length;
      const outer = terminals[j].filter(([x, y]) => pointInPolygon(x, y, terminals[i])).length / terminals[j].length;
      if (Math.max(inner, outer) >= DUPLICATE_SHARE) { canonical[i] = canonical[j]; break; }
    }
  }
  /** The id a terminal wall belongs to, so duplicates count as one pier. */
  const pierOf = (index: number | undefined): number | undefined =>
    index === undefined ? undefined : canonical[index];
  const inside = (p: Pt) => terminals.some((ring) => pointInPolygon(p[0], p[1], ring));
  const nonTerminal = obstacles.filter((o) => !terminals.includes(o));
  // Building boxes once, so the per-candidate scan rejects by box first.
  const obstacleBoxes = obstacles.map((o) => {
    const b: Bounds = { ...EMPTY_BOUNDS };
    growBounds(b, o);
    return b;
  });
  // Gate nodes at (or just inside) a terminal wall: mapped boarding doors.
  const wallGates = gates.filter((g) => inside(gatePoint(g)) || (nearestOnPolys(gatePoint(g), terminals)?.d ?? Infinity) <= GATE_WALL);
  const rotundaGates = gates.filter((g) => inside(gatePoint(g)) || (nearestOnPolys(gatePoint(g), terminals)?.d ?? Infinity) <= GATE_ROTUNDA_WALL);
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
  /**
   * A gate stand also carries its mapped wall foot and the depth of that foot
   * behind the wall: OSM marks where the gate is, not where the nose stops, so
   * the placement loop searches the setback band (GATE_SETBACKS) around it.
   */
  const candidates: {
    path: Pt[];
    nx: number;
    ny: number;
    distance: number;
    source: Source;
    shared: boolean;
    gateRef?: string;
    gate?: { foot: Pt; depth: number };
    rotunda?: boolean;
    partial?: boolean;
  }[] = [];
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
        wallGates.some((g) => Math.hypot(gatePoint(g)[0] - path[0][0], gatePoint(g)[1] - path[0][1]) <= GATE_ROTUNDA &&
          Math.hypot(gatePoint(g)[0] - foot[0], gatePoint(g)[1] - foot[1]) <= GATE_FOOT &&
          (nearestOnPolys(gatePoint(g), terminals)?.d ?? 0) < near.d) &&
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
  // A terminal with many wall gates whose boarding bridges are unmapped or only
  // partially mapped (Incheon Concourse 0/30, Incheon T2 1/75, Incheon T1 east
  // wing, Heathrow T3/T4/T5, Frankfurt piers) gets straight wall-mounted bridges
  // at its gate nodes. Fully-mapped piers (>= 90% of wall gates backed by
  // accepted bridges, e.g. SFO 94-100%, JFK 98-100%, Dubai A/B/C/D 92-100%)
  // keep the rule that bare gate nodes add nothing.
  const acceptedByPier = new Map<number, Pt[]>();
  for (const c of candidates) {
    const foot = c.path[0];
    const pier = pierOf(nearestOnPolys(foot, terminals)?.poly);
    if (pier === undefined) continue;
    const list = acceptedByPier.get(pier);
    if (list) list.push(foot);
    else acceptedByPier.set(pier, [foot]);
  }
  const rawMappedEnds = new Map<number, number>();
  for (const o of oriented) {
    const end = pierOf(nearestOnPolys(o[o.length - 1], terminals)?.poly);
    if (end !== undefined) rawMappedEnds.set(end, (rawMappedEnds.get(end) ?? 0) + 1);
  }
  // Grouped by physical pier, not by footprint: a pier mapped as two overlapping
  // ways keeps all its gates together, so neither copy is left with too few
  // gates to qualify and neither is skipped as "already handled".
  const gatesPer = new Map<number, { g: Pt; hit: NearestHit; dir?: number; ref?: string; rotunda: boolean }[]>();
  for (const raw of rotundaGates) {
    const g = gatePoint(raw);
    const hit = nearestOnPolys(g, terminals)!;
    const pier = pierOf(hit.poly)!;
    const rotunda = !inside(g) && hit.d > GATE_WALL;
    const ref = Array.isArray(raw) ? undefined : (raw as GateNode).ref?.trim() || undefined;
    // Outer rotunda gates (15-26 m off the roof outline, e.g. Incheon T2 248-253)
    // require a mapped gate ref so distant unlabelled apron nodes are ignored.
    if (rotunda && !ref) continue;
    const list = gatesPer.get(pier);
    const item = { g, hit, dir: gateDirection(raw), ref, rotunda };
    if (list) list.push(item);
    else gatesPer.set(pier, [item]);
  }
  for (const [pier, list] of gatesPer.entries()) {
    if (list.length < GATE_ONLY_MIN) continue;
    const foots = acceptedByPier.get(pier) ?? [];
    // Sort any pier that had >= GATE_ONLY_MIN raw bridges AFTER unmapped piers so
    // newly unlocked partially-mapped piers strictly add stands without displacing existing ones.
    const partial = (rawMappedEnds.get(pier) ?? 0) >= GATE_ONLY_MIN;
    let unmappedWingOnly = false;
    if (partial && foots.length >= GATE_ONLY_MIN) {
      const covered = list.filter(({ hit }) =>
        foots.some((f) => Math.hypot(hit.x - f[0], hit.y - f[1]) <= GATE_BRIDGE_COVER)
      ).length;
      if (covered >= list.length * PIER_MAPPED_COVERAGE) {
        const remote = list.filter(({ hit }) =>
          foots.every((f) => Math.hypot(hit.x - f[0], hit.y - f[1]) > GATE_UNMAPPED_WING)
        );
        if (remote.length < GATE_ONLY_MIN) continue;
        unmappedWingOnly = true;
      }
    }
    // The footprint the most of this pier's gates land on decides the heading
    // axis; the pier's other copies describe the same building.
    const votes = new Map<number, number>();
    for (const { hit, rotunda } of list) if (!rotunda) votes.set(hit.poly, (votes.get(hit.poly) ?? 0) + 1);
    if (votes.size === 0) for (const { hit } of list) votes.set(hit.poly, (votes.get(hit.poly) ?? 0) + 1);
    const ring = terminals[[...votes.entries()].sort((a, b) => b[1] - a[1])[0][0]];
    const axis = pierAxis(ring);
    for (const { g, hit, dir, ref, rotunda } of list) {
      if (unmappedWingOnly && foots.some((f) => Math.hypot(hit.x - f[0], hit.y - f[1]) <= GATE_UNMAPPED_WING)) {
        continue;
      }
      st.gateOnly++;
      let nx: number, ny: number;
      if (dir !== undefined) {
        // A tagged gate direction is the way the gate faces: use it as is.
        nx = Math.cos(dir);
        ny = Math.sin(dir);
        if (inside([hit.x + nx * 0.5, hit.y + ny * 0.5])) { nx = -nx; ny = -ny; }
        st.gateDirected++;
      } else if (axis.aspect < GATE_AXIS_MIN_ASPECT) {
        // A block-shaped building has no pier row to follow: its principal axis is
        // arbitrary, so snapping to it would invent a heading. Keep the mapped
        // wall normal, which is the only evidence there is.
        nx = hit.ey;
        ny = -hit.ex;
        if (inside([hit.x + nx * 0.5, hit.y + ny * 0.5])) { nx = -nx; ny = -ny; }
        st.gateFacet++;
      } else {
        // No tagged direction. The wall facet the gate node lands on is the only
        // local evidence, but a rounded pier end is a fan of short facets: taking
        // each one's normal fanned neighbouring Incheon concourse airframes up to
        // 93 deg apart, turned the end ones ~45 deg against their row, and pointed
        // the outermost one nose-out past the building (review (5)).
        // Snap the facet normal to the pier's two real parking axes instead:
        // - a gate on the pier flank parks nose-in off the flank (perpendicular to
        //   the axis its gate rows run in), which is the normal case;
        // - a gate on the rounded end cap parks nose-in along the axis, standing on
        //   the apron beyond the pier end, which is how an end stand really works.
        // The facet decides which of the two the gate belongs to, so a straight
        // pier keeps its own angle and only the fan is resolved.
        const outward: [number, number] = [hit.ey, -hit.ex];
        if (inside([hit.x + outward[0] * 0.5, hit.y + outward[1] * 0.5])) { outward[0] = -outward[0]; outward[1] = -outward[1]; }
        const sides: [number, number][] = [[-axis.uy, axis.ux], [axis.uy, -axis.ux]];
        const ends: [number, number][] = [[axis.ux, axis.uy], [-axis.ux, -axis.uy]];
        const best = (opts: [number, number][]): [number, number, number] =>
          opts.map((o): [number, number, number] => [o[0], o[1], o[0] * outward[0] + o[1] * outward[1]])
            .sort((a, b) => b[2] - a[2])[0];
        const along = hit.x * axis.ux + hit.y * axis.uy;
        const atEnd = along < axis.min + GATE_END_ZONE || along > axis.max - GATE_END_ZONE;
        const flank = best(sides);
        const cap = best(ends);
        if (atEnd && cap[2] > flank[2] + GATE_END_CAP_BIAS) {
          // The foot is on the rounded end cap, where the wall faces along the
          // pier. Parking there either turned the airframe ~45-90 deg against its
          // row or put it past the building end pointing outboard (both seen in
          // review (5)), and OSM has no geometry to place an end-cap stand from.
          // Emit no aircraft at this gate rather than invent one.
          st.gateEndCap++;
          continue;
        }
        nx = flank[0];
        ny = flank[1];
        st.gateSide++;
      }
      const gateDepth = inside(g) ? 0 : Math.min(GATE_ROTUNDA_MAX_DEPTH, hit.d);
      const depth = gateDepth + GATE_NOSE + (AIRFRAME.heavy.halfLen - AIRFRAME.heavy.doorF);
      const side = depth * Math.tan(GATE_BRIDGE_ANGLE);
      // Port side of a nose-in airframe (heading -n) is (-ny, nx); the bridge
      // stands on that side and angles in to the door.
      const door: Pt = [hit.x + nx * depth + ny * side, hit.y + ny * depth - nx * side];
      const path: Pt[] = [[hit.x, hit.y], door];
      if (inside(door) || nonTerminal.some((o) => pathHitsRing(path, o))) { st.doorRange++; continue; }
      candidates.push({ path, nx, ny, distance: depth, source: "gate", shared: false, gateRef: ref, gate: { foot: [hit.x, hit.y], depth: gateDepth }, rotunda, partial });
    }
  }
  // Paths mapped to the wall come first; gate-evidenced links never displace
  // them, unmapped-pier wall gates come next, partially-mapped pier gates after,
  // and outer rotunda gates last (strictly monotonic over prior plans).
  const rank: Record<Source, number> = { wall: 0, linked: 1, gate: 2 };
  candidates.sort((a, b) =>
    rank[a.source] - rank[b.source] ||
    Number(Boolean(a.partial)) - Number(Boolean(b.partial)) ||
    Number(Boolean(a.rotunda)) - Number(Boolean(b.rotunda)) ||
    a.distance - b.distance
  );
  const stands: StandPlan[] = [];
  /**
   * Placed stands indexed by the same grid, each with its hull boxes. The
   * clearance test only has to look at stands near the candidate: wide-body
   * clearance is 7.5 m and an airframe envelope is 80 m, so one cell is enough
   * with a one-cell margin.
   */
  const placedCells = new Map<string, { plan: StandPlan; hulls: Pt[][]; box: Bounds }[]>();
  const placeIndex = (plan: StandPlan): void => {
    const hulls = standFootprints(plan);
    const box: Bounds = { ...EMPTY_BOUNDS };
    for (const h of hulls) growBounds(box, h);
    const entry = { plan, hulls, box };
    for (let cx = Math.floor((box.x0 - STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cx <= Math.floor((box.x1 + STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cx++) {
      for (let cy = Math.floor((box.y0 - STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cy <= Math.floor((box.y1 + STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cy++) {
        const k = `${cx},${cy}`;
        const cell = placedCells.get(k);
        if (cell) cell.push(entry); else placedCells.set(k, [entry]);
      }
    }
  };
  const nearbyStands = (plan: StandPlan): { plan: StandPlan; hulls: Pt[][]; box: Bounds }[] => {
    const hulls = standFootprints(plan);
    const box: Bounds = { ...EMPTY_BOUNDS };
    for (const h of hulls) growBounds(box, h);
    const seen = new Set<{ plan: StandPlan; hulls: Pt[][]; box: Bounds }>();
    for (let cx = Math.floor((box.x0 - STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cx <= Math.floor((box.x1 + STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cx++) {
      for (let cy = Math.floor((box.y0 - STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cy <= Math.floor((box.y1 + STAND_INDEX_MARGIN) / STAND_INDEX_CELL); cy++) {
        for (const e of placedCells.get(`${cx},${cy}`) ?? []) seen.add(e);
      }
    }
    return [...seen];
  };
  // Wall-mounted and linked bridges start at the terminal gate or its rotunda,
  // not at the airframe centre, so the parked stand inherits the ref of the
  // mapped gate node its bridge starts from. The ref-bearing nodes are collected
  // once (an airport has at most a few hundred gates), so this stays a short
  // scan per candidate and never re-reads the gate input.
  const refGates: { pt: Pt; ref: string }[] = [];
  for (const g of gates) {
    const ref = Array.isArray(g) ? undefined : (g as GateNode).ref?.trim();
    if (ref) refGates.push({ pt: gatePoint(g), ref });
  }
  const gateRefAt = (p: Pt): string | undefined => {
    let best: string | undefined, bestD = GATE_REF_RADIUS;
    for (const { pt, ref } of refGates) {
      const d = Math.hypot(pt[0] - p[0], pt[1] - p[1]);
      if (d <= bestD) { bestD = d; best = ref; }
    }
    return best;
  };
  for (const candidate of candidates) {
    const { path, nx, ny, distance, source, shared, gate } = candidate;
    const gateRef = candidate.gateRef ?? gateRefAt(path[0]);
    const actualHeavy = input.gateHeavy?.(gateRef);
    const linked = source === "linked";
    if (stands.length >= max) { st.capped++; continue; }
    // Reversed duplicates, branched duplicates and crossings share the same check.
    if (stands.some((s) => s.bridges.some((b) => pathClashes(path, b)))) { st.pathClash++; continue; }
    const doorEnd = path[path.length - 1];
    const seed = hash01(doorEnd[0] * 0.31, doorEnd[1] * 0.23);
    // Two apron-drive tunnels from one detached rotunda serve the two forward
    // doors of a wide-body. (Wall-attached branches are duplicates, not doors.)
    // Bare gate nodes at a wide-body concourse take either type.
    const defaultOrder = linked && shared ? [true, false] : (distance > 40 || source === "gate") && seed > 0.4 ? [true, false] : [false];
    // A gateboard names the real airframe class, so try its footprint first. The
    // stand still exists if only the other class fits: dropping it would erase
    // the gate's slab and paint too, and the drawn model comes from the board
    // type either way.
    const order = actualHeavy === undefined ? defaultOrder
      : [actualHeavy, ...defaultOrder.filter((h) => h !== actualHeavy)];
    let reason: "doorPath" | "building" | "standOverlap" | "doorRange" = "doorPath";
    let placed = false;
    for (const heavy of order) {
      const f = heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = -nx, fy = -ny, lx = fy, ly = -fx;
      // A mapped bridge's cab already sits on the mapped end, so its stand is
      // fixed. A gate node only marks the door in the wall: the airframe stands
      // some metres out on the apron and OSM never says how far, so search the
      // setback band and take the first position that clears. Without the
      // search every gate on a pier flank whose wing bay passes over a service
      // road, a roof or a neighbour was dropped as "touches a building", which
      // is why Heathrow's T5A/T5C and Frankfurt's A/J piers stayed empty.
      // Only setbacks whose wall-mounted bridge stays within the length a gate
      // node can evidence. A gate that needs a longer walkway than that gets no
      // stand: the node proves a door in the wall, not a 45 m tunnel.
      const outreach = (setback: number): number =>
        (gate!.depth + setback + GATE_NOSE + (f.halfLen - f.doorF)) / Math.cos(GATE_BRIDGE_ANGLE);
      const setbacks = gate ? GATE_SETBACKS.filter((k) => outreach(k) <= GATE_MAX_BRIDGE) : [0];
      if (!setbacks.length) { reason = "doorRange"; continue; }
      for (const setback of setbacks) {
        let standPath = path;
        let doorX = doorEnd[0], doorY = doorEnd[1];
        if (gate) {
          const along = gate.depth + setback + GATE_NOSE + (f.halfLen - f.doorF);
          const lateral = along * Math.tan(GATE_BRIDGE_ANGLE);
          doorX = gate.foot[0] + nx * along + ny * lateral;
          doorY = gate.foot[1] + ny * along - nx * lateral;
          standPath = [gate.foot, [doorX, doorY]];
        }
        // A bridge-planned stand puts its door on the mapped cab end. Where that cab is mapped
        // INSIDE the pier outline, the airframe lands in the wall (San Francisco G5: its cab sits
        // 2.8-4.8 m from the gate point while G6/G2/G1 sit further out, and only G5 shows no apron
        // strip). Rejecting such stands wholesale emptied SFO (20+ -> 2, #322), so only the door is
        // pushed out by the nose clearance - and only when the cab really is inside a wall ring.
        // Every other bridge-planned stand, which is almost all of them, keeps its mapped cab exactly.
        if (!gate && inside(doorEnd)) {
          doorX = doorEnd[0] + nx * GATE_NOSE;
          doorY = doorEnd[1] + ny * GATE_NOSE;
          standPath = [...path.slice(0, -1), [doorX, doorY]];
        }
        const s: StandPlan = {
          x: doorX - fx * f.doorF - lx * f.halfW,
          y: doorY - fy * f.doorF - ly * f.halfW,
          headingRad: Math.atan2(fy, fx), heavy, occupied: hash01(seed * 91.7, 3.3) > 0.2,
          doorX, doorY, bridges: [standPath], seed, source, gateRef,
        };
        const hulls = standFootprints(s);
        // A bridge must approach the port/front door from outside, never travel
        // through the fuselage or behind the door across the wing. Permit only
        // the cab's final 2 metres to touch the fuselage at the door.
        const safePath: Pt[] = standPath.slice(0, -1);
        const prev = standPath[standPath.length - 2];
        const len = Math.hypot(prev[0] - doorX, prev[1] - doorY) || 1;
        safePath.push([doorX + (prev[0] - doorX) * Math.min(1, 2 / len), doorY + (prev[1] - doorY) * Math.min(1, 2 / len)]);
        if (hulls.some((h) => pathHitsRing(safePath, h))) { reason = "doorPath"; continue; }
        // An airframe keeps 2 m to every building it does not serve, and may not
        // intersect any building at all. The pier it is docked to is the one
        // exception: its inboard wing and inboard stabiliser reach across the
        // apron right into that pier's own wall corner (a nose-in stand stands
        // only as far out as its nose clearance, and the mapped pier outline is
        // a rounded façade while the wing envelope is a rectangle). Demanding
        // 2 m there rejected nearly every flank gate on Heathrow's T5 piers and
        // Frankfurt's A/J piers, so the served pier allows WALL_SETBACK metres.
        // The pier this stand is docked to, as every footprint of that pier: a
        // duplicate way of the same building is the same wall.
        const servedId = gate ? pierOf(nearestOnPolys(gate.foot, terminals)?.poly) : undefined;
        const servedRings = servedId === undefined ? [] : terminals.filter((_, i) => canonical[i] === servedId);
        let hitBuilding = false;
        for (const h of hulls) {
          const closed = [...h, h[0]];
          for (let oi = 0; oi < obstacles.length && !hitBuilding; oi++) {
            const o = obstacles[oi];
            const clear = servedRings.includes(o as Pt[]) ? WALL_SETBACK : 2;
            if (pathHitsRingBoxed(closed, o, obstacleBoxes[oi], clear)) hitBuilding = true;
            else if (pointInPolygon(o[0][0], o[0][1], h)) hitBuilding = true;
          }
          if (hitBuilding) break;
        }
        if (hitBuilding) { reason = "building"; continue; }
        // An airframe may not be straddled by another stand's boarding bridge.
        // Screen review of Heathrow's T5A east side (1160,745) and (1170,800)
        // saw aircraft sitting on a bridge bundle. That was a reversed duplicate
        // tunnel: its own stand was rejected as a path clash, so the "other
        // stand bridges" rule below never saw it, and nothing checked the raw
        // mapped lines. A line that only ends on the airframe is fine (its cab
        // belongs to this very stand), so test the interior of each span.
        // Only spans whose grid cell the airframe reaches are tested, and each
        // mapped line once.
        // Only stands whose box can reach within the widest clearance are
        // compared: a linear scan over every placed stand each attempt was the
        // remaining cost on Paris CDG.
        if (nearbyStands(s).some((other) => {
          const others = other.hulls;
          const clearance = heavy && other.plan.heavy ? STAND_CLEARANCE.heavy
            : heavy || other.plan.heavy ? STAND_CLEARANCE.mixed
              : STAND_CLEARANCE.narrow;
          return hulls.some((h) => others.some((o) => pathHitsRingBoxed([...h, h[0]], o, other.box, clearance) || pointInPolygon(o[0][0], o[0][1], h))) ||
            other.plan.bridges.some((b) => hulls.some((h) => pathHitsRing(b, h, 1.8))) ||
            others.some((h) => pathHitsRingBoxed(standPath, h, other.box, 1.8));
        })) { reason = "standOverlap"; continue; }
        stands.push(s);
        placeIndex(s);
        placed = true;
        if (linked) st.linkedStands++;
        if (source === "gate") st.gateStands++;
        if (heavy) st.heavy++;
        break;
      }
      if (placed) break;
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
  // Bounding-box rejection first. Every test below needs the two shapes within `clearance` of each
  // other (a vertex inside, or two segments closer than the clearance), so a pair whose boxes are
  // farther apart cannot hit and the answer is unchanged. Without it every ground aircraft was tested
  // against every building, tower and stand outline of the airport - and a taxiing aircraft changes
  // position every frame, so this ran every frame: 85 % of the frame on Heathrow (34.5 fps) and Haneda
  // (47.7 fps), production profile 2026-12-12.
  const fb: Bounds = { ...EMPTY_BOUNDS };
  growBounds(fb, footprint);
  const closed = [...footprint, footprint[0]];
  const hitsRing = (ring: readonly Pt[]): boolean =>
    !boxesApart(fb, ringBounds(ring), 2 + BOX_SLACK) &&
    (pathHitsRing(closed, ring, 2) || pointInPolygon(ring[0][0], ring[0][1], footprint));
  return !obstacles.some(hitsRing) && !occupied.some(hitsRing) &&
    !bridges.some((path) => !boxesApart(fb, ringBounds(path), 1.8 + BOX_SLACK) && pathHitsRing(path, footprint, 1.8));
}

/** The test above without the box rejection: the reference its answers must match (tests only). */
export function groundFootprintClearFullScan(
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

/** Extra margin on the box rejection so floating-point rounding can never reject a real hit. */
const BOX_SLACK = 1;
const ringBoundsCache = new WeakMap<readonly Pt[], Bounds>();

/** Bounds of an outline, memoised per array (obstacle outlines are built once per airport). */
function ringBounds(ring: readonly Pt[]): Bounds {
  let b = ringBoundsCache.get(ring);
  if (!b) {
    b = { ...EMPTY_BOUNDS };
    growBounds(b, ring);
    ringBoundsCache.set(ring, b);
  }
  return b;
}

function boxesApart(a: Bounds, b: Bounds, clearance: number): boolean {
  return a.x1 + clearance < b.x0 || b.x1 + clearance < a.x0 || a.y1 + clearance < b.y0 || b.y1 + clearance < a.y0;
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
