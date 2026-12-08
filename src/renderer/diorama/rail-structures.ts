/**
 * Raised rail and bus structures of the urban scenes, drawn under the world-ground transform:
 *
 * - Train-shed roofs split per platform (Zurich Gleishalle): an opaque roof over the platform with
 *   glazed bands over the tracks, so the trains under the shed stay visible.
 * - Brick viaducts under OSM layer>=1 tracks (Tokyo): solid side walls with arch openings, the
 *   ballast and rails lifted onto the deck.
 * - Bus decks (Busta Shinjuku 4F): concrete volume with the bus loop, island and boarding bays.
 * - An elevation index so trains and buses standing on those decks are drawn on top of them.
 *
 * Everything here is static geometry, baked with the rest of the city; the elevation lookup is a
 * grid built once per scene.
 */
import { hash01, pointInPolygon, shade, type Pt } from "./geometry";

export interface HallRoofSpec {
  /** Ridge line over the platform, world metres. */
  ridge: [Pt, Pt];
  /** Strip width across the tracks, metres. */
  width: number;
}

type Up = { ux: number; uy: number };

function lifted(ctx: CanvasRenderingContext2D, pts: readonly Pt[], up: Up, z: number, closed: boolean): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0] + up.ux * z;
    const y = pts[i][1] + up.uy * z;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (closed) ctx.closePath();
}

/**
 * One bay of the Gleishalle: six 17.8 m roofs side by side, each over two tracks, with roof lights
 * at the ridge and along both sides (de.wikipedia "Zuerich Hauptbahnhof", Gleishalle).
 * The strip is the OSM roof outline between two platform midlines; `eave` is its OSM height.
 */
export function drawHallRoof(
  ctx: CanvasRenderingContext2D,
  strip: readonly Pt[],
  roof: HallRoofSpec,
  eave: number,
  up: Up,
  night: number
): void {
  const [a, b] = roof.ridge;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ridgeZ = eave + 1.6;
  // Glazed side bands over the tracks: a faint tint, the trains read through it.
  lifted(ctx, strip, up, eave, true);
  ctx.fillStyle = night > 0.45 ? "rgba(120, 150, 185, 0.16)" : "rgba(214, 226, 232, 0.24)";
  ctx.fill();
  ctx.strokeStyle = night > 0.45 ? "rgba(150, 175, 205, 0.55)" : "rgba(92, 102, 110, 0.65)";
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // Solid roof over the platform: two slopes meeting at the ridge.
  const half = Math.min(3.8, roof.width * 0.24);
  const slope = (side: number, tone: string): void => {
    const p: Pt[] = [
      [a[0], a[1]],
      [b[0], b[1]],
      [b[0] + nx * half * side, b[1] + ny * half * side],
      [a[0] + nx * half * side, a[1] + ny * half * side],
    ];
    ctx.beginPath();
    ctx.moveTo(p[0][0] + up.ux * ridgeZ, p[0][1] + up.uy * ridgeZ);
    ctx.lineTo(p[1][0] + up.ux * ridgeZ, p[1][1] + up.uy * ridgeZ);
    ctx.lineTo(p[2][0] + up.ux * eave, p[2][1] + up.uy * eave);
    ctx.lineTo(p[3][0] + up.ux * eave, p[3][1] + up.uy * eave);
    ctx.closePath();
    ctx.fillStyle = tone;
    ctx.fill();
  };
  const base = night > 0.45 ? "#46515d" : "#7a838a";
  slope(1, shade(base, 1.06));
  slope(-1, shade(base, 0.86));
  // Ridge roof light.
  ctx.beginPath();
  ctx.moveTo(a[0] + up.ux * (ridgeZ + 0.05), a[1] + up.uy * (ridgeZ + 0.05));
  ctx.lineTo(b[0] + up.ux * (ridgeZ + 0.05), b[1] + up.uy * (ridgeZ + 0.05));
  ctx.strokeStyle = night > 0.45 ? "rgba(255, 226, 160, 0.75)" : "#c9d6dc";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // Riveted frames every 14 m (de.wikipedia: Binder at 14 m).
  ctx.strokeStyle = night > 0.45 ? "rgba(30, 38, 50, 0.7)" : "rgba(70, 78, 84, 0.55)";
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  for (let s = 7; s < len; s += 14) {
    const px = a[0] + (dx / len) * s;
    const py = a[1] + (dy / len) * s;
    const w = roof.width / 2;
    ctx.moveTo(px + nx * w + up.ux * eave, py + ny * w + up.uy * eave);
    ctx.lineTo(px + up.ux * ridgeZ, py + up.uy * ridgeZ);
    ctx.lineTo(px - nx * w + up.ux * eave, py - ny * w + up.uy * eave);
  }
  ctx.stroke();
}

/**
 * Brick viaduct under elevated tracks. Drawn layer by layer from the ground up across every track,
 * so a nearer viaduct always covers the one behind it; arch openings are a dashed band low on the
 * wall (the openings line up because every layer uses the same dash phase).
 */
export function drawViaducts(
  ctx: CanvasRenderingContext2D,
  tracks: readonly { pts: Pt[]; elev: number }[],
  up: Up,
  night: number
): void {
  if (tracks.length === 0) return;
  const top = Math.max(...tracks.map((t) => t.elev));
  const brick = night > 0.45 ? "#4a3a36" : "#9a5a45";
  const brickDark = night > 0.45 ? "#2e2422" : "#6e3d2f";
  const opening = night > 0.45 ? "#14171c" : "#3a2c28";
  ctx.save();
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  // Ground shadow of the deck.
  ctx.strokeStyle = "rgba(10, 16, 24, 0.22)";
  ctx.lineWidth = 9;
  for (const t of tracks) {
    lifted(ctx, t.pts, up, 0, false);
    ctx.stroke();
  }
  for (let z = 0; z < top; z += 0.8) {
    for (const t of tracks) {
      if (z >= t.elev) continue;
      lifted(ctx, t.pts, up, z, false);
      const archZone = z > 0.2 && z < t.elev - 2.4;
      ctx.lineWidth = 7;
      ctx.setLineDash([]);
      ctx.strokeStyle = z < 0.8 ? brickDark : brick;
      ctx.stroke();
      if (archZone) {
        ctx.setLineDash([2.2, 6.8]);
        ctx.lineDashOffset = 0;
        ctx.strokeStyle = brickDark;
        ctx.stroke();
        ctx.setLineDash([6.8, 2.2]);
        ctx.lineDashOffset = -2.2;
        ctx.strokeStyle = opening;
        ctx.lineWidth = 6.9;
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash([]);
  // Deck slab edge.
  for (const t of tracks) {
    lifted(ctx, t.pts, up, t.elev, false);
    ctx.strokeStyle = night > 0.45 ? "#3c4652" : "#b9b0a2";
    ctx.lineWidth = 7.2;
    ctx.stroke();
  }
  ctx.restore();
}

/** Ballast, sleepers and rails of one lifted track (z in metres). */
export function drawLiftedTrack(ctx: CanvasRenderingContext2D, pts: readonly Pt[], up: Up, z: number, night: number): void {
  lifted(ctx, pts, up, z, false);
  ctx.strokeStyle = night > 0.45 ? "#263142" : "#BFB5A3";
  ctx.lineWidth = 6.2;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([2.2, 4.2]);
  ctx.strokeStyle = night > 0.45 ? "#39485E" : "#8E8473";
  ctx.lineWidth = 4.4;
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = night > 0.45 ? "#7C93B0" : "#5F5E5A";
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** Heights of decks that vehicles stand on (viaduct tracks, bus decks), indexed on a grid. */
export class ElevationIndex {
  private readonly cell = 40;
  private readonly grid = new Map<string, { a: Pt; b: Pt; z: number }[]>();
  constructor(
    segments: readonly { a: Pt; b: Pt; z: number }[],
    private readonly decks: readonly { pts: Pt[]; z: number; minX: number; maxX: number; minY: number; maxY: number }[],
    /** A vehicle within this distance of an elevated track centreline rides on it. */
    private readonly reach = 7
  ) {
    for (const s of segments) {
      const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - reach) / this.cell);
      const x1 = Math.floor((Math.max(s.a[0], s.b[0]) + reach) / this.cell);
      const y0 = Math.floor((Math.min(s.a[1], s.b[1]) - reach) / this.cell);
      const y1 = Math.floor((Math.max(s.a[1], s.b[1]) + reach) / this.cell);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx},${gy}`;
          const list = this.grid.get(k);
          if (list) list.push(s);
          else this.grid.set(k, [s]);
        }
      }
    }
  }

  get empty(): boolean {
    return this.grid.size === 0 && this.decks.length === 0;
  }

  /** Height in metres of the deck under a ground point (0 = street level). */
  at(x: number, y: number): number {
    for (const d of this.decks) {
      if (x < d.minX || x > d.maxX || y < d.minY || y > d.maxY) continue;
      if (pointInPolygon(x, y, d.pts)) return d.z;
    }
    const list = this.grid.get(`${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`);
    if (!list) return 0;
    let best = Infinity;
    let z = 0;
    for (const s of list) {
      const dx = s.b[0] - s.a[0];
      const dy = s.b[1] - s.a[1];
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / l2)) : 0;
      const d = Math.hypot(x - s.a[0] - dx * t, y - s.a[1] - dy * t);
      if (d < best) {
        best = d;
        z = s.z;
      }
    }
    return best <= this.reach ? z : 0;
  }
}

/**
 * The 4F boarding deck of Busta Shinjuku on its OSM outline (way 137189956, height 10, estimated).
 * Layout from the official 4F floor map (north up): a clockwise bus loop over the west two thirds,
 * a planted island in the middle, bays C7-C9 on the north side, D10-D12 on the west, B4-B6 on the
 * east side of the loop and A1-A3 on the south face of the island; the waiting hall, ticket
 * counters and lockers in the block east of the loop. Proportions follow the map, not a survey.
 */
export function drawBusDeck(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  h: number,
  up: Up,
  view: { vx: number; vy: number },
  night: number
): void {
  const ccw = signed(pts) > 0;
  const wallLight = night > 0.45 ? "#3c4450" : "#c9c6bf";
  const wallDark = night > 0.45 ? "#2a3039" : "#a29f98";
  // Facade: concrete with the dark 2F/3F openings of the deck structure.
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    const ex = c[0] - a[0];
    const ey = c[1] - a[1];
    const nx = ccw ? ey : -ey;
    const ny = ccw ? -ex : ex;
    if (nx * view.vx + ny * view.vy <= 0) continue;
    const quad = (z0: number, z1: number, fill: string): void => {
      ctx.beginPath();
      ctx.moveTo(a[0] + up.ux * z0, a[1] + up.uy * z0);
      ctx.lineTo(c[0] + up.ux * z0, c[1] + up.uy * z0);
      ctx.lineTo(c[0] + up.ux * z1, c[1] + up.uy * z1);
      ctx.lineTo(a[0] + up.ux * z1, a[1] + up.uy * z1);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    quad(0, h, nx > 0 ? wallLight : wallDark);
    const glow = night > 0.45 ? "rgba(255, 214, 150, 0.55)" : "#3d434b";
    quad(h * 0.18, h * 0.42, glow);
    quad(h * 0.55, h * 0.8, glow);
  }
  // Deck surface.
  lifted(ctx, pts, up, h, true);
  // Mid asphalt, not charcoal. At #6d7177 the deck read as a dark hole against the beige streets around
  // it ("the charcoal is much darker than the beige streets and plazas, so the deck looks like a dark
  // hole rather than raised paving", Shinjuku review). Surrounding roads sit near #8f9299, so the deck
  // moves into that range and still separates through its kerb and edge stroke.
  ctx.fillStyle = night > 0.45 ? "#39404a" : "#868a91";
  ctx.fill();
  ctx.strokeStyle = night > 0.45 ? "#8a97a8" : "#e4e0d6";
  ctx.lineWidth = 0.9;
  ctx.stroke();

  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  const W = x1 - x0;
  const H = y1 - y0;
  const zx = up.ux * h;
  const zy = up.uy * h;
  const rect = (ax: number, ay: number, bx: number, by: number): void => {
    ctx.beginPath();
    ctx.rect(ax + zx, ay + zy, bx - ax, by - ay);
  };
  ctx.save();
  lifted(ctx, pts, up, h, true);
  ctx.clip();
  // Waiting hall block east of the loop (pedestrian paving).
  const loopE = x0 + W * 0.66;
  rect(loopE, y0, x1, y1);
  ctx.fillStyle = night > 0.45 ? "#4a4f57" : "#d8d2c4";
  ctx.fill();
  // Bus loop (y grows south in world metres: y0 is the north edge): an asphalt ring around a
  // concrete island with a planted bed in its middle, as on the official 4F map.
  const lx0 = x0 + 3;
  const lx1 = loopE - 1.5;
  const ly0 = y0 + 3;
  const ly1 = y1 - 3;
  const lane = 15;
  rect(lx0, ly0, lx1, ly1);
  // Warm mid asphalt. The loop covers almost the whole deck, so this - not the deck base fill - is what
  // the eye reads: at #55595f it was the darkest surface on a map whose roads are cream (#F6F0E2 /
  // #E4DDD0), and every review called the deck "a dark hole" or "a dark roof" (#233/#234 changed the
  // deck base, which only shows on a 3 m rim, and so barely moved the picture). #a29d93 sits a clear
  // step under the road tone, keeps the asphalt/plaza contrast against the waiting hall (#d8d2c4), and
  // still carries white bay paint.
  ctx.fillStyle = night > 0.45 ? "#343a42" : "#a29d93";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 0.4;
  ctx.setLineDash([3, 3]);
  rect(lx0 + lane / 2, ly0 + lane / 2, lx1 - lane / 2, ly1 - lane / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // The island is inset by the bay depth plus the drive lane, not by a single lane. With only `lane` the
  // island filled 60-70 % of the deck and the review read it as a park on a roof ("the island takes up
  // roughly 60-70 % of the deck... a bus deck should be mostly paving with a small island"). The
  // official 4F layout has bays ringing a compact planted island, so the inset doubles and the paving
  // around it becomes the departure floor.
  const ix0 = lx0 + lane * 2;
  const ix1 = lx1 - lane * 2;
  const iy0 = ly0 + lane * 2;
  const iy1 = ly1 - lane * 2;
  // The island is a planted bed with a narrow concrete kerb (official map: green island), so it
  // never reads as a beige block standing on the deck.
  rect(ix0, iy0, ix1, iy1);
  ctx.fillStyle = night > 0.45 ? "#59606a" : "#a9a69c";
  ctx.fill();
  rect(ix0 + 1.6, iy0 + 1.6, ix1 - 1.6, iy1 - 1.6);
  // Muted, not lawn-green. The official 4F plan does have a planted island, so the bed stays - but at
  // #6f9a5a it read as a lawn or rooftop garden on the departure floor ("the green dotted square in the
  // middle reads as a park or lawn", Shinjuku review). A duller olive keeps the planting legible while
  // reading as a planted bed set into an asphalt deck rather than as open grass.
  ctx.fillStyle = night > 0.45 ? "#2b3a2d" : "#5f7350";
  ctx.fill();
  // Planting rows inside the bed. A flat #6f9a5a rectangle reads as a texture that failed to load
  // (2026-07 Shinjuku Busta review); the official 4F plan shows a planted island, so the bed gets
  // rows of shrubs at a fixed spacing. World-metre spacing, so the rows keep their density at every
  // zoom, and the night tone stays a dark green rather than a lit surface.
  {
    const shrubs = night > 0.45 ? "#22301f" : "#4e6142";
    const rim = night > 0.45 ? "#2c3d2b" : "#6a7d5a";
    // Jittered positions and varied radii: a strict grid of identical dots reads as a pegboard or
    // stamped texture rather than planting (review of the first pass). The inset is even on all four
    // sides so the rows do not look like a tile cut off by the shape.
    // Distribute the rows across the bed instead of stepping from one corner: a fixed step anchored
    // at the top-left left a bare strip on the right and clipped the bottom row (review of the
    // second pass). Columns and rows are now spread evenly inside a uniform inset.
    const inset = 3.2;
    const step = 4.0;
    const innerW = Math.max(0, ix1 - ix0 - inset * 2);
    const innerH = Math.max(0, iy1 - iy0 - inset * 2);
    const cols = Math.max(1, Math.round(innerW / step));
    const rows = Math.max(1, Math.round(innerH / step));
    const dx = cols > 1 ? innerW / (cols - 1) : 0;
    const dy = rows > 1 ? innerH / (rows - 1) : 0;
    ctx.fillStyle = shrubs;
    let row = 0;
    for (let py = iy0 + inset; py <= iy1 - inset + 0.01; py += (dy || 0.01), row++) {
      let col = 0;
      for (let px = ix0 + inset; px <= ix1 - inset + 0.01; px += (dx || 0.01), col++) {
        const jx = px + (hash01(row * 7.3, col * 3.1) - 0.5) * 1.6;
        const jy = py + (hash01(row * 2.9, col * 5.7) - 0.5) * 1.6;
        const r = 0.75 + hash01(row * 4.1, col * 1.9) * 0.9;
        ctx.beginPath();
        ctx.arc(jx + zx, jy + zy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = rim;
    ctx.lineWidth = 0.7;
    ctx.strokeRect(ix0 + 2.4 + zx, iy0 + 2.4 + zy, ix1 - ix0 - 4.8, iy1 - iy0 - 4.8);
  }
  // Clockwise lane arrows (official map: north lane eastbound, east lane southbound ...).
  ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
  const arrow = (x: number, y: number, dx: number, dy: number): void => {
    ctx.beginPath();
    ctx.moveTo(x + zx + dx * 2.2, y + zy + dy * 2.2);
    ctx.lineTo(x + zx - dy * 1.1 - dx * 1.2, y + zy + dx * 1.1 - dy * 1.2);
    ctx.lineTo(x + zx + dy * 1.1 - dx * 1.2, y + zy - dx * 1.1 - dy * 1.2);
    ctx.closePath();
    ctx.fill();
  };
  arrow((lx0 + lx1) / 2, ly0 + lane / 2, 1, 0);
  arrow(lx1 - lane / 2, (ly0 + ly1) / 2, 0, 1);
  arrow((lx0 + lx1) / 2, ly1 - lane / 2, -1, 0);
  arrow(lx0 + lane / 2, (ly0 + ly1) / 2, 0, -1);
  // Boarding curbs with three bays per area (12 in all): C on the north edge, D on the west edge,
  // B on the east side of the loop, A on the south face of the island.
  const curb = night > 0.45 ? "#9aa3ae" : "#ece8de";
  const bayCentres: { x: number; y: number; ax: number; ay: number }[] = [];
  const bays = (ax: number, ay: number, bx: number, by: number, inward: [number, number]): void => {
    ctx.fillStyle = curb;
    ctx.beginPath();
    ctx.moveTo(ax + zx, ay + zy);
    ctx.lineTo(bx + zx, by + zy);
    ctx.lineTo(bx + zx + inward[0] * 2.4, by + zy + inward[1] * 2.4);
    ctx.lineTo(ax + zx + inward[0] * 2.4, ay + zy + inward[1] * 2.4);
    ctx.closePath();
    ctx.fill();
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const tx = (bx - ax) / len;
    const ty = (by - ay) / len;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (let k = 0; k <= 3; k++) {
      const px = ax + (bx - ax) * (k / 3);
      const py = ay + (by - ay) * (k / 3);
      ctx.moveTo(px + zx, py + zy);
      ctx.lineTo(px + zx - inward[0] * 6 + tx * 4, py + zy - inward[1] * 6 + ty * 4);
    }
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const t = (k + 0.5) / 3;
      bayCentres.push({ x: ax + (bx - ax) * t - inward[0] * 2.2, y: ay + (by - ay) * t - inward[1] * 2.2, ax: tx, ay: ty });
    }
  };
  bays(lx0 + (lx1 - lx0) * 0.3, ly0 + 0.2, lx1 - 4, ly0 + 0.2, [0, -1]); // C7-C9
  bays(lx0 + 0.2, ly1 - 6, lx0 + 0.2, ly0 + 12, [-1, 0]); // D10-D12
  bays(lx1 - 0.2, ly0 + 8, lx1 - 0.2, ly1 - 10, [1, 0]); // B4-B6
  bays(ix0 + 2, iy1 - 0.2, ix0 + (ix1 - ix0) * 0.7, iy1 - 0.2, [0, -1]); // A1-A3
  // Boarding canopies. Busta's 4F is not an open apron: every berth row stands under a continuous
  // roof carried on posts along the curb (the official 4F plan shows the shelter line over C/D and B,
  // and reviews of this deck kept asking for a roof canopy: "the bus terminal is a placeholder... a
  // flat grey slab with a dashed outline"). A thin slab at 4.2 m on posts, translucent enough that the
  // coaches and bay paint stay readable underneath.
  const canopyH = 4.2;
  const canopy = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number): void => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 3) return;
    const depth = 6.5;
    // Posts every ~11 m along the curb, on the lane side of the kerb.
    const posts = Math.max(2, Math.round(len / 11));
    ctx.fillStyle = night > 0.45 ? "#8f9aa8" : "#e8e4da";
    for (let k = 0; k <= posts; k++) {
      const t = k / posts;
      const px = ax + (bx - ax) * t;
      const py = ay + (by - ay) * t;
      ctx.beginPath();
      ctx.moveTo(px + zx, py + zy);
      ctx.lineTo(px + zx - nx * 0.55, py + zy - ny * 0.55);
      ctx.lineTo(px + zx + up.ux * (h + canopyH), py + zy + up.uy * (h + canopyH));
      ctx.lineTo(px + zx + up.ux * (h + canopyH) + nx * 0.55, py + zy + up.uy * (h + canopyH) + ny * 0.55);
      ctx.closePath();
      ctx.fill();
    }
    const slab: Pt[] = [
      [ax, ay],
      [bx, by],
      [bx - nx * depth, by - ny * depth],
      [ax - nx * depth, ay - ny * depth],
    ];
    lifted(ctx, slab, up, h + canopyH, true);
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = night > 0.45 ? "#3b444f" : "#f4f1e8";
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = night > 0.45 ? "#7d8794" : "#cfcabf";
    ctx.lineWidth = 0.5;
    ctx.stroke();
  };
  canopy(lx0 + (lx1 - lx0) * 0.28, ly0 + 2.5, lx1 - 3, ly0 + 2.5, 0, 1); // C7-C9
  canopy(lx1 - 2.5, ly0 + 9, lx1 - 2.5, ly1 - 9, -1, 0); // B4-B6
  ctx.restore();

  // Coaches standing at the bays. Illustrative occupancy, not live positions: the official feeds
  // carry almost no Busta departures (docs/fidelity/shinjuku-busta.md). Two of three bays per area.
  bayCentres.forEach((c, i) => {
    if (i % 3 === 2) return;
    drawCoach(ctx, c.x, c.y, c.ax, c.ay, h, up, view, night, i);
  });
  // Waiting hall: a low glazed pavilion on the deck.
  const hx0 = loopE + 3;
  const hx1 = x1 - 6;
  const hy0 = y0 + H * 0.2;
  const hy1 = y1 - H * 0.18;
  if (hx1 - hx0 > 4) {
    const hh = 4.5;
    const wallPts: Pt[] = [
      [hx0, hy1],
      [hx1, hy1],
      [hx1, hy0],
      [hx0, hy0],
    ];
    const hallCcw = signed(wallPts) > 0;
    for (let i = 0; i < 4; i++) {
      const a = wallPts[i];
      const c = wallPts[(i + 1) % 4];
      const nx = hallCcw ? c[1] - a[1] : a[1] - c[1];
      const ny = hallCcw ? a[0] - c[0] : c[0] - a[0];
      if (nx * view.vx + ny * view.vy <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(a[0] + up.ux * h, a[1] + up.uy * h);
      ctx.lineTo(c[0] + up.ux * h, c[1] + up.uy * h);
      ctx.lineTo(c[0] + up.ux * (h + hh), c[1] + up.uy * (h + hh));
      ctx.lineTo(a[0] + up.ux * (h + hh), a[1] + up.uy * (h + hh));
      ctx.closePath();
      ctx.fillStyle = night > 0.45 ? "rgba(255, 220, 160, 0.8)" : "#4f6672";
      ctx.fill();
    }
    lifted(ctx, wallPts, up, h + hh, true);
    ctx.fillStyle = night > 0.45 ? "#5a626d" : "#f1efe9";
    ctx.fill();
    ctx.strokeStyle = night > 0.45 ? "#8a97a8" : "#b9b5ab";
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

/** A highway coach (12 x 2.5 x 3.4 m) standing on the deck at height h, long axis along (ax, ay). */
function drawCoach(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ax: number,
  ay: number,
  h: number,
  up: Up,
  view: { vx: number; vy: number },
  night: number,
  seed: number
): void {
  const L = 6;
  const Wd = 1.25;
  const H = 3.4;
  const nx = -ay;
  const ny = ax;
  const base: Pt[] = [
    [cx - ax * L - nx * Wd, cy - ay * L - ny * Wd],
    [cx + ax * L - nx * Wd, cy + ay * L - ny * Wd],
    [cx + ax * L + nx * Wd, cy + ay * L + ny * Wd],
    [cx - ax * L + nx * Wd, cy - ay * L + ny * Wd],
  ];
  const ccw = signed(base) > 0;
  const body = ["#f3f3f0", "#e8edf3", "#f4efe2"][seed % 3];
  for (let i = 0; i < 4; i++) {
    const a = base[i];
    const c = base[(i + 1) % 4];
    const ex = c[0] - a[0];
    const ey = c[1] - a[1];
    const wnx = ccw ? ey : -ey;
    const wny = ccw ? -ex : ex;
    if (wnx * view.vx + wny * view.vy <= 0) continue;
    const quad = (z0: number, z1: number, fill: string): void => {
      ctx.beginPath();
      ctx.moveTo(a[0] + up.ux * (h + z0), a[1] + up.uy * (h + z0));
      ctx.lineTo(c[0] + up.ux * (h + z0), c[1] + up.uy * (h + z0));
      ctx.lineTo(c[0] + up.ux * (h + z1), c[1] + up.uy * (h + z1));
      ctx.lineTo(a[0] + up.ux * (h + z1), a[1] + up.uy * (h + z1));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    quad(0.3, H, night > 0.45 ? shade(body, 0.45) : shade(body, i % 2 ? 0.84 : 0.94));
    quad(1.9, 3.0, night > 0.45 ? "rgba(255, 220, 160, 0.85)" : "#2c3440");
  }
  lifted(ctx, base, up, h + H, true);
  ctx.fillStyle = night > 0.45 ? shade(body, 0.5) : body;
  ctx.fill();
  ctx.strokeStyle = "rgba(60, 66, 74, 0.6)";
  ctx.lineWidth = 0.2;
  ctx.stroke();
}

function signed(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
