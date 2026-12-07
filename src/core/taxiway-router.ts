/**
 * OSM Taxiway Graph, A* Gate-to-Runway Router, and Ground ADS-B Centerline Snapper.
 *
 * Works automatically across all 11 global airports from each scene's bundled map-osm.json
 * (`layers.taxiways` + `layers.runways`). Enables:
 * 1. Real schedule/event-driven taxiing along authentic curved OSM taxiway centerlines
 *    between an aircraft's real gate stand and the nearest runway entry/exit junction.
 * 2. Smooth centerline snapping for live ground ADS-B aircraft so they follow taxiway
 *    curves around corners instead of cutting across grass during 15 s dead-reckoning gaps.
 */

import type { LocalProjection } from "./projection";
import {
  compileSmoothPath,
  shortestAngleDeltaDeg,
  stepHeadingTowards,
  worldHeadingDeg,
  type SmoothPath,
} from "./path-kinematics";

export interface TaxiwayFeatureInput {
  pts: readonly [number, number][];
  name?: string;
}

export interface RunwayFeatureInput {
  pts: readonly [number, number][];
  name?: string;
  width?: number;
}

interface GraphEdge {
  to: number;
  len: number;
  headingDeg: number;
  isRunway: boolean;
}

interface GraphSegment {
  a: number;
  b: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  len: number;
  isRunway: boolean;
}

const NODE_MERGE_M = 14;
const SPLIT_TOL_M = 11;
const GRID_CELL_M = 140;
const GROUND_SNAP_MAX_M = 38;

function projOnSeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { t: number; qx: number; qy: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return { t: 0, qx: ax, qy: ay, dist: Math.hypot(px - ax, py - ay) };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const qx = ax + dx * t;
  const qy = ay + dy * t;
  return { t, qx, qy, dist: Math.hypot(px - qx, py - qy) };
}

export class TaxiwayNetwork {
  readonly nodes: [number, number][] = [];
  readonly adj: GraphEdge[][] = [];
  private readonly segments: GraphSegment[] = [];
  private readonly segGrid = new Map<string, number[]>();
  private readonly nodeGrid = new Map<string, number[]>();
  private readonly runwayNodes: number[] = [];
  private readonly routeCache = new Map<string, SmoothPath | null>();

  constructor(
    taxiways: readonly TaxiwayFeatureInput[],
    runways: readonly RunwayFeatureInput[],
    projection: LocalProjection
  ) {
    const worldLines: Array<{ pts: [number, number][]; isRunway: boolean }> = [];
    for (const tw of taxiways || []) {
      if (!tw.pts || tw.pts.length < 2) continue;
      worldLines.push({
        isRunway: false,
        pts: tw.pts.map(([lon, lat]) => {
          const w = projection.lonLatToWorld(lon, lat);
          return [w.x, w.y];
        }),
      });
    }
    const runwayWorldLines: [number, number][][] = [];
    for (const rw of runways || []) {
      if (!rw.pts || rw.pts.length < 2) continue;
      const pts: [number, number][] = rw.pts.map(([lon, lat]) => {
        const w = projection.lonLatToWorld(lon, lat);
        return [w.x, w.y];
      });
      runwayWorldLines.push(pts);
      worldLines.push({ isRunway: true, pts });
    }

    // 1. Collect snapped graph nodes & raw polylines
    const polyNodeIds: Array<{ ids: number[]; isRunway: boolean }> = [];
    for (const line of worldLines) {
      const ids: number[] = [];
      for (const [x, y] of line.pts) {
        const id = this.getOrAddNode(x, y);
        if (ids.length === 0 || ids[ids.length - 1] !== id) ids.push(id);
      }
      if (ids.length >= 2) polyNodeIds.push({ ids, isRunway: line.isRunway });
    }

    // 2. Build raw segments and split T-junctions where an existing node lands near a segment interior
    const rawSegs: Array<{ a: number; b: number; isRunway: boolean }> = [];
    const seenPair = new Set<string>();
    const addRawSeg = (a: number, b: number, isRunway: boolean) => {
      if (a === b) return;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seenPair.has(key)) return;
      seenPair.add(key);
      rawSegs.push({ a, b, isRunway });
    };
    for (const poly of polyNodeIds) {
      for (let i = 0; i < poly.ids.length - 1; i++) {
        addRawSeg(poly.ids[i], poly.ids[i + 1], poly.isRunway);
      }
    }

    // Index all nodes in spatial cells for fast T-junction detection
    const nodeCells = new Map<string, number[]>();
    for (let i = 0; i < this.nodes.length; i++) {
      const [x, y] = this.nodes[i];
      const k = `${Math.floor(x / GRID_CELL_M)},${Math.floor(y / GRID_CELL_M)}`;
      const arr = nodeCells.get(k);
      if (arr) arr.push(i);
      else nodeCells.set(k, [i]);
    }

    const finalEdges = new Set<string>();
    const pushFinalEdge = (a: number, b: number, isRunway: boolean) => {
      if (a === b) return;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (finalEdges.has(key)) return;
      finalEdges.add(key);
      const [ax, ay] = this.nodes[a];
      const [bx, by] = this.nodes[b];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 0.5) return;
      this.adj[a].push({ to: b, len, headingDeg: worldHeadingDeg(bx - ax, by - ay), isRunway });
      this.adj[b].push({ to: a, len, headingDeg: worldHeadingDeg(ax - bx, ay - by), isRunway });
      const segIdx = this.segments.length;
      this.segments.push({ a, b, ax, ay, bx, by, len, isRunway });
      this.indexSegment(segIdx, ax, ay, bx, by);
    };

    for (const seg of rawSegs) {
      const [ax, ay] = this.nodes[seg.a];
      const [bx, by] = this.nodes[seg.b];
      const segLen = Math.hypot(bx - ax, by - ay);
      if (segLen < 1) continue;
      // Check candidate nodes in bounding cells for T-junction splits
      const minCx = Math.floor((Math.min(ax, bx) - SPLIT_TOL_M) / GRID_CELL_M);
      const maxCx = Math.floor((Math.max(ax, bx) + SPLIT_TOL_M) / GRID_CELL_M);
      const minCy = Math.floor((Math.min(ay, by) - SPLIT_TOL_M) / GRID_CELL_M);
      const maxCy = Math.floor((Math.max(ay, by) + SPLIT_TOL_M) / GRID_CELL_M);
      const splits: Array<{ id: number; t: number }> = [];
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const list = nodeCells.get(`${cx},${cy}`);
          if (!list) continue;
          for (const nid of list) {
            if (nid === seg.a || nid === seg.b) continue;
            const [nx, ny] = this.nodes[nid];
            const p = projOnSeg(nx, ny, ax, ay, bx, by);
            if (p.t > 0.04 && p.t < 0.96 && p.dist <= SPLIT_TOL_M) {
              splits.push({ id: nid, t: p.t });
            }
          }
        }
      }
      if (splits.length === 0) {
        pushFinalEdge(seg.a, seg.b, seg.isRunway);
      } else {
        splits.sort((u, v) => u.t - v.t);
        let prevId = seg.a;
        for (const sp of splits) {
          pushFinalEdge(prevId, sp.id, seg.isRunway);
          prevId = sp.id;
        }
        pushFinalEdge(prevId, seg.b, seg.isRunway);
      }
    }

    // 3. Identify runway entry/exit nodes (taxiway nodes touching or near runway endpoints & rapid exits)
    const rwNodeSet = new Set<number>();
    for (const pts of runwayWorldLines) {
      const anchors: [number, number][] = [pts[0], pts[pts.length - 1]];
      // Also sample 25%, 50%, 75% along runway for rapid exit taxiways
      if (pts.length >= 2) {
        const p0 = pts[0];
        const p1 = pts[pts.length - 1];
        for (const frac of [0.22, 0.5, 0.78]) {
          anchors.push([p0[0] + (p1[0] - p0[0]) * frac, p0[1] + (p1[1] - p0[1]) * frac]);
        }
      }
      for (const [rx, ry] of anchors) {
        const hit = this.nearestTaxiwayNode(rx, ry, 110, true);
        if (hit >= 0) rwNodeSet.add(hit);
      }
    }
    this.runwayNodes = [...rwNodeSet];
  }

  private getOrAddNode(x: number, y: number): number {
    const cx = Math.floor(x / GRID_CELL_M);
    const cy = Math.floor(y / GRID_CELL_M);
    let bestId = -1;
    let bestD = NODE_MERGE_M;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = this.nodeGrid.get(`${cx + dx},${cy + dy}`);
        if (!list) continue;
        for (const id of list) {
          const d = Math.hypot(this.nodes[id][0] - x, this.nodes[id][1] - y);
          if (d < bestD) {
            bestD = d;
            bestId = id;
          }
        }
      }
    }
    if (bestId >= 0) return bestId;
    const id = this.nodes.length;
    this.nodes.push([x, y]);
    this.adj.push([]);
    const key = `${cx},${cy}`;
    const arr = this.nodeGrid.get(key);
    if (arr) arr.push(id);
    else this.nodeGrid.set(key, [id]);
    return id;
  }

  private indexSegment(idx: number, ax: number, ay: number, bx: number, by: number): void {
    const minCx = Math.floor(Math.min(ax, bx) / GRID_CELL_M);
    const maxCx = Math.floor(Math.max(ax, bx) / GRID_CELL_M);
    const minCy = Math.floor(Math.min(ay, by) / GRID_CELL_M);
    const maxCy = Math.floor(Math.max(ay, by) / GRID_CELL_M);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const k = `${cx},${cy}`;
        const arr = this.segGrid.get(k);
        if (arr) arr.push(idx);
        else this.segGrid.set(k, [idx]);
      }
    }
  }

  private nearestTaxiwayNode(x: number, y: number, maxDistM: number, requireNonRunwayEdge = false): number {
    const rCells = Math.ceil(maxDistM / GRID_CELL_M);
    const cx0 = Math.floor(x / GRID_CELL_M);
    const cy0 = Math.floor(y / GRID_CELL_M);
    let best = -1;
    let bestD = maxDistM;
    for (let dx = -rCells; dx <= rCells; dx++) {
      for (let dy = -rCells; dy <= rCells; dy++) {
        const list = this.nodeGrid.get(`${cx0 + dx},${cy0 + dy}`);
        if (!list) continue;
        for (const id of list) {
          const edges = this.adj[id];
          if (edges.length === 0) continue;
          if (requireNonRunwayEdge && !edges.some((e) => !e.isRunway)) continue;
          const d = Math.hypot(this.nodes[id][0] - x, this.nodes[id][1] - y);
          if (d < bestD) {
            bestD = d;
            best = id;
          }
        }
      }
    }
    return best;
  }

  /**
   * Computes a smooth OSM taxiway route between a gate stand and the nearest connected
   * runway entry/exit junction using A* with a gentle turn penalty (avoids zig-zags).
   * Cached per `(gateKey, direction)` so routing runs at most once per gate.
   */
  routeGateToRunway(
    gateKey: string,
    standX: number,
    standY: number,
    standHeadingRad: number,
    direction: "outbound" | "inbound"
  ): SmoothPath | null {
    const cacheKey = `${gateKey}|${direction}`;
    if (this.routeCache.has(cacheKey)) return this.routeCache.get(cacheKey) ?? null;
    if (this.nodes.length < 4 || this.runwayNodes.length === 0) {
      this.routeCache.set(cacheKey, null);
      return null;
    }

    // Point ~52 m behind the nose (apron taxilane behind the gate stand)
    const backX = standX - Math.cos(standHeadingRad) * 52;
    const backY = standY - Math.sin(standHeadingRad) * 52;
    const startNode = this.nearestTaxiwayNode(backX, backY, 260, true) >= 0
      ? this.nearestTaxiwayNode(backX, backY, 260, true)
      : this.nearestTaxiwayNode(standX, standY, 320, false);
    if (startNode < 0) {
      this.routeCache.set(cacheKey, null);
      return null;
    }

    // Pick nearest 3 runway targets within reasonable taxi distance (preferring >= 350 m taxi)
    const sortedTargets = [...this.runwayNodes]
      .filter((id) => id !== startNode)
      .map((id) => ({ id, d: Math.hypot(this.nodes[id][0] - backX, this.nodes[id][1] - backY) }))
      .sort((a, b) => a.d - b.d);
    const preferred = sortedTargets.filter((t) => t.d >= 320);
    const goalSet = new Set((preferred.length > 0 ? preferred : sortedTargets).slice(0, 4).map((t) => t.id));
    if (goalSet.size === 0) {
      this.routeCache.set(cacheKey, null);
      return null;
    }

    // Dijkstra / A* from startNode to nearest reachable goal in goalSet (preferring taxiway edges over runway edges)
    const n = this.nodes.length;
    const gScore = new Float64Array(n).fill(Infinity);
    const parent = new Int32Array(n).fill(-1);
    const visited = new Uint8Array(n);
    gScore[startNode] = 0;

    // Simple binary min-heap for fast O(E log V) routing across ~2,000-node airport graphs
    const heapNode: number[] = [startNode];
    const heapF: number[] = [0];
    const pushHeap = (node: number, f: number) => {
      let i = heapNode.length;
      heapNode.push(node);
      heapF.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapNode[i] = heapNode[p];
        heapF[i] = heapF[p];
        i = p;
      }
      heapNode[i] = node;
      heapF[i] = f;
    };
    const popHeap = (): number => {
      const top = heapNode[0];
      const lastN = heapNode.pop()!;
      const lastF = heapF.pop()!;
      if (heapNode.length > 0) {
        let i = 0;
        const len = heapNode.length;
        while (true) {
          let smallest = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < len && heapF[l] < heapF[smallest]) smallest = l;
          if (r < len && heapF[r] < heapF[smallest]) smallest = r;
          if (smallest === i) break;
          heapNode[i] = heapNode[smallest];
          heapF[i] = heapF[smallest];
          i = smallest;
        }
        heapNode[i] = lastN;
        heapF[i] = lastF;
      }
      return top;
    };

    let reached = -1;
    let expansions = 0;
    while (heapNode.length > 0 && expansions < 6000) {
      const u = popHeap();
      if (visited[u]) continue;
      visited[u] = 1;
      expansions++;
      if (goalSet.has(u) && gScore[u] >= 180) {
        reached = u;
        break;
      }
      const prev = parent[u];
      let prevHdg: number | null = null;
      if (prev >= 0) {
        prevHdg = worldHeadingDeg(this.nodes[u][0] - this.nodes[prev][0], this.nodes[u][1] - this.nodes[prev][1]);
      }
      for (const e of this.adj[u]) {
        if (visited[e.to]) continue;
        // Heavily penalize riding along runway surfaces so aircraft stay on taxiways until hold-short
        const surfaceCost = e.isRunway ? e.len * 3.5 : e.len;
        const turnPenalty = prevHdg === null ? 0 : Math.abs(shortestAngleDeltaDeg(prevHdg, e.headingDeg)) * 0.45;
        const cand = gScore[u] + surfaceCost + turnPenalty;
        if (cand < gScore[e.to]) {
          gScore[e.to] = cand;
          parent[e.to] = u;
          pushHeap(e.to, cand);
        }
      }
    }

    if (reached < 0) {
      this.routeCache.set(cacheKey, null);
      return null;
    }

    // Reconstruct world points: stand -> back -> startNode -> ... -> reached
    const graphPts: [number, number][] = [];
    for (let cur = reached; cur >= 0; cur = parent[cur]) {
      graphPts.push(this.nodes[cur]);
    }
    graphPts.reverse();

    const fullPts: [number, number][] = [[standX, standY], [backX, backY], ...graphPts];
    if (direction === "inbound") fullPts.reverse();

    const compiled = compileSmoothPath(fullPts, 24, 6);
    const result = compiled.totalLenM >= 120 ? compiled : null;
    this.routeCache.set(cacheKey, result);
    return result;
  }

  /**
   * Snaps a moving live ground ADS-B aircraft onto the nearest OSM taxiway centerline
   * (within 38 m) and advances it smoothly along connected taxiway edges around curves.
   */
  snapGroundMotion(
    x: number,
    y: number,
    headingDeg: number,
    speedMps: number,
    dtSec: number
  ): { x: number; y: number; headingDeg: number; snapped: boolean } {
    const cx0 = Math.floor(x / GRID_CELL_M);
    const cy0 = Math.floor(y / GRID_CELL_M);
    let bestSeg: GraphSegment | null = null;
    let bestProj: { t: number; qx: number; qy: number; dist: number } | null = null;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = this.segGrid.get(`${cx0 + dx},${cy0 + dy}`);
        if (!list) continue;
        for (const idx of list) {
          const seg = this.segments[idx];
          const p = projOnSeg(x, y, seg.ax, seg.ay, seg.bx, seg.by);
          if (p.dist <= GROUND_SNAP_MAX_M && (!bestProj || p.dist < bestProj.dist)) {
            bestProj = p;
            bestSeg = seg;
          }
        }
      }
    }

    if (!bestSeg || !bestProj) {
      const rad = (headingDeg * Math.PI) / 180;
      return {
        x: x + Math.sin(rad) * speedMps * dtSec,
        y: y - Math.cos(rad) * speedMps * dtSec,
        headingDeg,
        snapped: false,
      };
    }

    // Choose direction along segment most aligned with aircraft heading
    const hdgAB = worldHeadingDeg(bestSeg.bx - bestSeg.ax, bestSeg.by - bestSeg.ay);
    const hdgBA = (hdgAB + 180) % 360;
    const forward = Math.abs(shortestAngleDeltaDeg(headingDeg, hdgAB)) <= Math.abs(shortestAngleDeltaDeg(headingDeg, hdgBA));
    let curFrom = forward ? bestSeg.a : bestSeg.b;
    let curTo = forward ? bestSeg.b : bestSeg.a;
    let curHeading = forward ? hdgAB : hdgBA;
    let px = bestProj.qx;
    let py = bestProj.qy;
    let remaining = Math.max(0, speedMps * dtSec);

    // Walk along connected taxiway edges smoothly around intersections
    let hops = 0;
    while (remaining > 0.05 && hops < 6) {
      hops++;
      const [tx, ty] = this.nodes[curTo];
      const distToEnd = Math.hypot(tx - px, ty - py);
      if (remaining < distToEnd) {
        const f = distToEnd > 1e-4 ? remaining / distToEnd : 0;
        px += (tx - px) * f;
        py += (ty - py) * f;
        remaining = 0;
        break;
      }
      px = tx;
      py = ty;
      remaining -= distToEnd;
      // Pick next outgoing taxiway edge most aligned with current heading (<= 80 deg turn)
      let bestEdge: GraphEdge | null = null;
      let bestTurn = 82;
      for (const e of this.adj[curTo]) {
        if (e.to === curFrom) continue;
        const turn = Math.abs(shortestAngleDeltaDeg(curHeading, e.headingDeg));
        if (turn < bestTurn) {
          bestTurn = turn;
          bestEdge = e;
        }
      }
      if (!bestEdge) break;
      curFrom = curTo;
      curTo = bestEdge.to;
      curHeading = bestEdge.headingDeg;
    }

    // Gently pull lateral position onto the centerline (no abrupt jump) and steer heading smoothly
    const pull = 1 - Math.exp(-Math.min(dtSec, 0.2) * 3.2);
    const nx = x + (px - x) * Math.max(pull, 0.35);
    const ny = y + (py - y) * Math.max(pull, 0.35);
    const maxTurn = Math.max(4, Math.min(35, dtSec * 38));
    return {
      x: nx,
      y: ny,
      headingDeg: stepHeadingTowards(headingDeg, curHeading, maxTurn),
      snapped: true,
    };
  }
}
