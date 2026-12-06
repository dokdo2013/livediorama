import { LocalProjection, bearingDegrees, distanceMeters } from "./projection";
import type { TimeEngine } from "./time-engine";

export interface CorridorVehicleSeed {
  domain: "rail" | "transit";
  id: string;
  name: string;
  nameKo?: string;
  // Rail fields
  lineCode?: string;
  trainNumber?: string;
  cars?: number;
  level?: number;
  altitudeM?: number;
  platform?: string;
  nextStation?: string;
  nextStationKo?: string;
  // Transit (Express Bus) fields
  operator?: string;
  operatorKo?: string;
  routeName?: string;
  routeNameKo?: string;
  busClass?: "premium" | "honors" | "general";
  bay?: string;
  destination?: string;
  destinationKo?: string;
  // Motion fields
  speedMps: number;
  source: string;
  stopRatio: number;
  phaseOffset: number;
  track: [number, number][];
}

export interface CorridorSamplePayload {
  scene: string;
  domain: "rail" | "transit";
  recordedAt: string;
  attribution: string;
  trains?: CorridorVehicleSeed[];
  buses?: CorridorVehicleSeed[];
}

export interface ArticulatedSegment {
  x: number;
  y: number;
  headingDeg: number;
}

export interface RenderedCorridorVehicle extends CorridorVehicleSeed {
  x: number;
  y: number;
  lon: number;
  lat: number;
  heading: number;
  speedKmh: number;
  status: "boarding" | "running" | "approaching";
  /** For multi-car trains, world positions of each car along the curved track */
  carSegments: ArticulatedSegment[];
}

interface CompiledTrack {
  seed: CorridorVehicleSeed;
  worldPts: [number, number][];
  cumDist: number[];
  totalLenM: number;
  cycleSec: number;
}

/**
 * Shared Corridor Movement Engine for Rail (trains) and Transit (express buses).
 * Animates vehicles smoothly along real OSM polylines with realistic station/bay dwell pauses
 * and multi-car track-following articulation.
 */
export class CorridorEntityStore {
  private projection: LocalProjection;
  private compiled: CompiledTrack[] = [];
  renderList: RenderedCorridorVehicle[] = [];
  private byId = new Map<string, RenderedCorridorVehicle>();

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  resetForScene(projection: LocalProjection): void {
    this.projection = projection;
    this.compiled = [];
    this.renderList = [];
    this.byId.clear();
  }

  setSeeds(seeds: readonly CorridorVehicleSeed[]): void {
    this.compiled = [];
    for (const seed of seeds) {
      if (!seed.track || seed.track.length < 2) continue;
      const worldPts: [number, number][] = seed.track.map(([lon, lat]) => {
        const w = this.projection.lonLatToWorld(lon, lat);
        return [w.x, w.y];
      });
      const cumDist: number[] = [0];
      for (let i = 0; i < seed.track.length - 1; i++) {
        const d = distanceMeters(
          seed.track[i][0],
          seed.track[i][1],
          seed.track[i + 1][0],
          seed.track[i + 1][1]
        );
        cumDist.push(cumDist[i] + Math.max(0.5, d));
      }
      const totalLenM = cumDist[cumDist.length - 1] || 100;
      const effSpeed = Math.max(4, seed.speedMps);
      // Include a 22% dwell pause at the station/bay in the cycle duration
      const travelSec = totalLenM / effSpeed;
      const cycleSec = Math.max(45, travelSec * 1.32);
      this.compiled.push({ seed, worldPts, cumDist, totalLenM, cycleSec });
    }
  }

  getById(id: string | null): RenderedCorridorVehicle | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  private sampleAtDistance(
    ct: CompiledTrack,
    distM: number
  ): { x: number; y: number; lon: number; lat: number; heading: number } {
    const clamped = Math.max(0, Math.min(ct.totalLenM, distM));
    const cum = ct.cumDist;
    let seg = 0;
    for (let i = 0; i < cum.length - 1; i++) {
      if (clamped <= cum[i + 1]) {
        seg = i;
        break;
      }
      seg = i;
    }
    const d0 = cum[seg];
    const d1 = cum[seg + 1] ?? d0 + 1;
    const f = d1 > d0 ? (clamped - d0) / (d1 - d0) : 0;

    const w0 = ct.worldPts[seg];
    const w1 = ct.worldPts[seg + 1] ?? w0;
    const x = w0[0] + (w1[0] - w0[0]) * f;
    const y = w0[1] + (w1[1] - w0[1]) * f;

    const g0 = ct.seed.track[seg];
    const g1 = ct.seed.track[seg + 1] ?? g0;
    const lon = g0[0] + (g1[0] - g0[0]) * f;
    const lat = g0[1] + (g1[1] - g0[1]) * f;
    const heading = bearingDegrees(g0[0], g0[1], g1[0], g1[1]) ?? 0;

    return { x, y, lon, lat, heading };
  }

  update(timeEngine: TimeEngine): RenderedCorridorVehicle[] {
    // Use real wall-clock epoch in live mode, or scaled replay timeline in 6h timelapse
    const clockSec =
      timeEngine.mode === "live"
        ? Date.now() / 1000
        : timeEngine.replayProgress * 6 * 3600;

    const out: RenderedCorridorVehicle[] = [];
    this.byId.clear();

    for (const ct of this.compiled) {
      const { seed, totalLenM, cycleSec } = ct;
      const rawPhase = ((clockSec / cycleSec) + seed.phaseOffset) % 1;
      const stopR = Math.max(0.15, Math.min(0.85, seed.stopRatio || 0.45));

      // Split [0..1] cycle into: approach [0..stopStart], dwell [stopStart..stopEnd], depart [stopEnd..1]
      const dwellFrac = 0.22;
      const moveFrac = 1 - dwellFrac;
      const stopStart = stopR * moveFrac;
      const stopEnd = stopStart + dwellFrac;

      let trackFrac = 0;
      let speedFactor = 1;
      let status: "boarding" | "running" | "approaching" = "running";

      if (rawPhase < stopStart) {
        const u = stopStart > 0 ? rawPhase / stopStart : 1;
        // Smooth ease-out braking into station/bay
        const eased = u < 0.72 ? u : 0.72 + (1 - Math.pow(1 - (u - 0.72) / 0.28, 2)) * 0.28;
        trackFrac = eased * stopR;
        speedFactor = u > 0.75 ? Math.max(0.12, 1 - (u - 0.75) / 0.25) : 1;
        status = u > 0.65 ? "approaching" : "running";
      } else if (rawPhase <= stopEnd) {
        trackFrac = stopR;
        speedFactor = 0;
        status = "boarding";
      } else {
        const u = (rawPhase - stopEnd) / Math.max(0.01, 1 - stopEnd);
        // Smooth ease-in acceleration departing station/bay
        const eased = u < 0.28 ? Math.pow(u / 0.28, 2) * 0.28 : u;
        trackFrac = stopR + eased * (1 - stopR);
        speedFactor = u < 0.25 ? Math.max(0.12, u / 0.25) : 1;
        status = "running";
      }

      const headDist = trackFrac * totalLenM;
      const head = this.sampleAtDistance(ct, headDist);

      const carSegments: ArticulatedSegment[] = [];
      if (seed.domain === "rail") {
        // Render 4..8 visual cars articulated cleanly along the track curve
        const visualCars = Math.max(4, Math.min(8, Math.round((seed.cars ?? 8) * 0.45)));
        const carPitchM = 20;
        for (let c = 0; c < visualCars; c++) {
          const sample = this.sampleAtDistance(ct, headDist - c * carPitchM);
          carSegments.push({ x: sample.x, y: sample.y, headingDeg: sample.heading });
        }
      } else {
        carSegments.push({ x: head.x, y: head.y, headingDeg: head.heading });
      }

      const item: RenderedCorridorVehicle = {
        ...seed,
        x: head.x,
        y: head.y,
        lon: head.lon,
        lat: head.lat,
        heading: head.heading,
        speedKmh: Math.round(seed.speedMps * 3.6 * speedFactor),
        status,
        carSegments,
      };
      out.push(item);
      this.byId.set(item.id, item);
    }

    this.renderList = out;
    return out;
  }
}
