import type { CorridorVehicleSeed } from "./corridor-entities";
import type { LiveBusRecord } from "../adapters/live-buses";

/**
 * Turns official bus records (TAGO / ODPT / GTFS-JP) into corridor seeds anchored to real clock time.
 * Records without their own geometry reuse the scene's OSM bus corridors as path templates.
 */

/** How long a bus sits at the terminal around its official event time. */
export function dwellWindowMs(rec: Pick<LiveBusRecord, "terminal" | "kind">): { boardMs: number; unloadMs: number } {
  if (rec.terminal === "nishiguchi") {
    // Toei city buses: short layover at the West Exit stop
    return { boardMs: 2 * 60_000, unloadMs: 60_000 };
  }
  if (rec.terminal === "seoul-city") {
    // Seoul city buses passing the Express Bus Terminal median stop: board and alight, then drive on
    return { boardMs: 40_000, unloadMs: 40_000 };
  }
  // Express / highway coaches: boarding opens ~15 min before departure, unloading ~5 min
  return { boardMs: 15 * 60_000, unloadMs: 5 * 60_000 };
}

export interface AnchoredProgress {
  visible: boolean;
  /** 0..1 along the track */
  frac: number;
  speedFactor: number;
  status: "boarding" | "running" | "approaching";
}

/**
 * Deterministic position for an anchored bus at nowMs.
 * Arrival: drives in and stops at stopRatio at atMs, unloads, then leaves the rest of the track.
 * Departure: arrives at the bay boardMs before atMs, boards, then departs at atMs.
 * Outside that span the bus is not in the diorama (visible = false).
 */
export function anchoredProgress(p: {
  nowMs: number;
  atMs: number;
  kind: "arrival" | "departure";
  stopRatio: number;
  totalLenM: number;
  speedMps: number;
  boardMs: number;
  unloadMs: number;
}): AnchoredProgress {
  const stopR = Math.max(0, Math.min(1, p.stopRatio));
  const v = Math.max(2, p.speedMps);
  const approachMs = ((stopR * p.totalLenM) / v) * 1000;
  const departMs = (((1 - stopR) * p.totalLenM) / v) * 1000;
  const dwellStart = p.kind === "arrival" ? p.atMs : p.atMs - p.boardMs;
  const dwellEnd = p.kind === "arrival" ? p.atMs + p.unloadMs : p.atMs;
  const t = p.nowMs;

  if (t < dwellStart - approachMs || t > dwellEnd + departMs) {
    return { visible: false, frac: 0, speedFactor: 0, status: "running" };
  }
  if (t < dwellStart) {
    const u = approachMs > 0 ? 1 - (dwellStart - t) / approachMs : 1;
    const eased = 1 - Math.pow(1 - u, 1.6);
    return {
      visible: true,
      frac: eased * stopR,
      speedFactor: u > 0.7 ? Math.max(0.15, (1 - u) / 0.3) : 1,
      status: u > 0.6 ? "approaching" : "running",
    };
  }
  if (t <= dwellEnd) {
    return { visible: true, frac: stopR, speedFactor: 0, status: "boarding" };
  }
  const u = departMs > 0 ? (t - dwellEnd) / departMs : 1;
  const eased = Math.pow(Math.min(1, u), 1.3);
  return {
    visible: true,
    frac: stopR + eased * (1 - stopR),
    speedFactor: u < 0.25 ? Math.max(0.15, u / 0.25) : 1,
    status: "running",
  };
}

function templateTerminal(seed: CorridorVehicleSeed): string {
  const hay = `${seed.bay ?? ""} ${seed.routeName ?? ""}`;
  return /central/i.test(hay) ? "central" : "gyeongbu";
}

function templateKind(seed: CorridorVehicleSeed): "arrival" | "departure" {
  return (seed.stopRatio ?? 0.4) > 0.5 ? "arrival" : "departure";
}

/** Pick template tracks for a record: same terminal + direction, then same direction, then any. */
export function pickTemplates(
  templates: readonly CorridorVehicleSeed[],
  rec: Pick<LiveBusRecord, "terminal" | "kind">
): CorridorVehicleSeed[] {
  const usable = templates.filter((s) => s.domain === "transit" && Array.isArray(s.track) && s.track.length >= 2);
  const exact = usable.filter((s) => templateTerminal(s) === rec.terminal && templateKind(s) === rec.kind);
  if (exact.length) return exact;
  const sameKind = usable.filter((s) => templateKind(s) === rec.kind);
  return sameKind.length ? sameKind : usable;
}

export function busRecordsToSeeds(
  records: readonly LiveBusRecord[],
  templates: readonly CorridorVehicleSeed[]
): CorridorVehicleSeed[] {
  const rr = new Map<string, number>();
  const out: CorridorVehicleSeed[] = [];
  for (const rec of records) {
    if (!rec || !rec.id || !Number.isFinite(rec.atMs)) continue;
    let track: [number, number][] | undefined;
    let stopRatio: number;
    let speedMps: number;
    if (Array.isArray(rec.track) && rec.track.length >= 2) {
      track = rec.track;
      stopRatio = rec.stopRatio ?? (rec.kind === "arrival" ? 1 : 0);
      speedMps = rec.speedMps ?? 6;
    } else {
      const pool = pickTemplates(templates, rec);
      if (!pool.length) continue;
      const key = `${rec.terminal}|${rec.kind}`;
      const i = rr.get(key) ?? 0;
      rr.set(key, i + 1);
      const tpl = pool[i % pool.length];
      track = tpl.track;
      stopRatio = tpl.stopRatio;
      speedMps = rec.speedMps ?? tpl.speedMps;
    }
    const { boardMs, unloadMs } = dwellWindowMs(rec);
    out.push({
      domain: "transit",
      id: rec.id,
      name: rec.routeName,
      nameKo: rec.routeNameKo,
      operator: rec.operator || undefined,
      operatorKo: rec.operatorKo || undefined,
      routeName: rec.routeName,
      routeNameKo: rec.routeNameKo,
      busClass: rec.busClass,
      bay: rec.bay,
      bayKo: rec.bayKo,
      destination: rec.destination,
      destinationKo: rec.destinationKo,
      locationKo: rec.locationKo || undefined,
      speedMps,
      source: rec.source === "live" ? "bus_live" : "bus_timetable",
      stopRatio,
      // Only used by the 6h timelapse loop; spreads vehicles that share a template path
      phaseOffset: (out.length * 0.137) % 1,
      track,
      anchorMs: rec.atMs,
      anchorKind: rec.kind,
      boardMs,
      unloadMs,
    });
  }
  return out;
}

export type BusStatusKey =
  | "busStatusInbound"
  | "busStatusArrived"
  | "busStatusLeaving"
  | "busStatusToBay"
  | "busStatusBoarding"
  | "busStatusDeparted";

/**
 * Card status for an anchored official bus, from the official time only (never claims more than the feed says).
 * Arrival: before the predicted time it is still due (its reported location is the last one the feed sent);
 * after it the bus is shown at the stop for unloadMs, then leaving. Departure: pulling in, boarding until the
 * scheduled time, then departed.
 */
export function busStatusKey(p: {
  nowMs: number;
  atMs: number;
  kind: "arrival" | "departure";
  boardMs: number;
  unloadMs: number;
}): BusStatusKey {
  if (p.kind === "arrival") {
    if (p.nowMs < p.atMs) return "busStatusInbound";
    return p.nowMs <= p.atMs + p.unloadMs ? "busStatusArrived" : "busStatusLeaving";
  }
  if (p.nowMs < p.atMs - p.boardMs) return "busStatusToBay";
  return p.nowMs <= p.atMs ? "busStatusBoarding" : "busStatusDeparted";
}

/** "HH:MM" in UTC+9 (Korea and Japan, the two bus scenes; neither observes DST). */
export function formatUtc9Clock(ms: number): string {
  const d = new Date(ms + 9 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
