import { LocalProjection, bearingDegrees, distanceMeters } from "./projection";
import type { TimeEngine } from "./time-engine";
import type { AircraftRecord, SampleFlightSeed } from "../adapters/adsb-flights";

export type FlightPhase = "ground" | "approach" | "climb" | "cruise";

export interface RenderedAircraft extends AircraftRecord {
  x: number;
  y: number;
  phase: FlightPhase;
  airline: string;
}

interface LiveTrackState {
  record: AircraftRecord;
  receivedAtMs: number;
}

interface CompiledSampleFlight {
  seed: SampleFlightSeed;
  cumDist: number[];
  totalLenM: number;
  cycleSec: number;
}

/**
 * Aviation entity engine fusing live ADS-B aircraft with 4-runway timetable replay.
 * Dead-reckons live aircraft smoothly between 20s ADS-B polls and lifts aircraft
 * along real glide slopes and climb profiles.
 */
export class AviationEntityStore {
  private projection: LocalProjection;
  private liveMap = new Map<string, LiveTrackState>();
  private samples: CompiledSampleFlight[] = [];
  renderList: RenderedAircraft[] = [];
  private byId = new Map<string, RenderedAircraft>();
  liveCount = 0;

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  resetForScene(projection: LocalProjection): void {
    this.projection = projection;
    this.liveMap.clear();
    this.samples = [];
    this.renderList = [];
    this.byId.clear();
    this.liveCount = 0;
  }

  setSampleFlights(seeds: readonly SampleFlightSeed[]): void {
    this.samples = [];
    for (const seed of seeds) {
      if (!seed.waypoints || seed.waypoints.length < 2) continue;
      const cumDist: number[] = [0];
      for (let i = 0; i < seed.waypoints.length - 1; i++) {
        const a = seed.waypoints[i];
        const b = seed.waypoints[i + 1];
        cumDist.push(cumDist[i] + Math.max(1, distanceMeters(a[0], a[1], b[0], b[1])));
      }
      const totalLenM = cumDist[cumDist.length - 1] || 1000;
      const effMps = Math.max(8, seed.speedKt * 0.514444 * (seed.mode === "taxi" ? 0.65 : 0.45));
      const cycleSec = Math.max(55, totalLenM / effMps);
      this.samples.push({ seed, cumDist, totalLenM, cycleSec });
    }
  }

  ingestLiveAircraft(list: readonly AircraftRecord[]): void {
    const now = Date.now();
    const b = this.projection.bbox;
    // Allow generous approach margin around airport bbox
    const padLon = (b.maxLon - b.minLon) * 0.55;
    const padLat = (b.maxLat - b.minLat) * 0.55;

    const freshIds = new Set<string>();
    for (const a of list) {
      if (
        a.lon < b.minLon - padLon ||
        a.lon > b.maxLon + padLon ||
        a.lat < b.minLat - padLat ||
        a.lat > b.maxLat + padLat
      ) {
        continue;
      }
      freshIds.add(a.id);
      this.liveMap.set(a.id, { record: a, receivedAtMs: now });
    }
    // Prune stale aircraft older than 90s
    for (const [id, st] of this.liveMap.entries()) {
      if (!freshIds.has(id) && now - st.receivedAtMs > 90_000) {
        this.liveMap.delete(id);
      }
    }
    this.liveCount = this.liveMap.size;
  }

  getById(id: string | null): RenderedAircraft | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  private inferAirline(callsign: string): string {
    const cs = callsign.toUpperCase();
    if (cs.startsWith("KAL")) return "Korean Air";
    if (cs.startsWith("AAR")) return "Asiana Airlines";
    if (cs.startsWith("JJA")) return "Jeju Air";
    if (cs.startsWith("JNA")) return "Jin Air";
    if (cs.startsWith("TWB")) return "T'way Air";
    if (cs.startsWith("ABL")) return "Air Busan";
    if (cs.startsWith("APZ")) return "Air Premia";
    if (cs.startsWith("UAE")) return "Emirates";
    if (cs.startsWith("DLH")) return "Lufthansa";
    if (cs.startsWith("THY")) return "Turkish Airlines";
    if (cs.startsWith("ANA")) return "ANA";
    if (cs.startsWith("JAL")) return "Japan Airlines";
    if (cs.startsWith("SIA")) return "Singapore Airlines";
    if (cs.startsWith("CPA")) return "Cathay Pacific";
    if (cs.startsWith("FDX") || cs.startsWith("UPS") || cs.startsWith("GTI")) return "Cargo";
    return "International";
  }

  private classifyPhase(onGround: boolean, altM: number, vrateFpm: number): FlightPhase {
    if (onGround || altM < 15) return "ground";
    if (vrateFpm < -250) return "approach";
    if (vrateFpm > 250) return "climb";
    return altM < 900 ? "approach" : "cruise";
  }

  update(timeEngine: TimeEngine): RenderedAircraft[] {
    const out: RenderedAircraft[] = [];
    this.byId.clear();
    const nowMs = Date.now();

    // 1. Live ADS-B aircraft in live mode
    if (timeEngine.mode === "live" && this.liveMap.size > 0) {
      for (const st of this.liveMap.values()) {
        const a = st.record;
        const dtSec = Math.min(30, Math.max(0, (nowMs - st.receivedAtMs) / 1000));
        const rad = (a.heading * Math.PI) / 180;
        const dist = a.speedMps * dtSec;
        const baseW = this.projection.lonLatToWorld(a.lon, a.lat);
        const x = baseW.x + Math.sin(rad) * dist;
        const y = baseW.y - Math.cos(rad) * dist;
        const geo = this.projection.worldToLonLat(x, y);
        const altM = a.onGround
          ? 0
          : Math.max(0, Math.round(a.altitudeM + (a.verticalRateFpm / 196.85) * dtSec));

        const item: RenderedAircraft = {
          ...a,
          x,
          y,
          lon: geo.lon,
          lat: geo.lat,
          altitudeM: altM,
          phase: this.classifyPhase(a.onGround, altM, a.verticalRateFpm),
          airline: this.inferAirline(a.callsign),
        };
        out.push(item);
        this.byId.set(item.id, item);
      }
    }

    // 2. Supplement with runway pattern flights in replay mode or when live traffic is light (e.g., late night)
    const needSamples = timeEngine.mode === "replay" || out.length < 6;
    if (needSamples) {
      const clockSec =
        timeEngine.mode === "live"
          ? nowMs / 1000
          : timeEngine.replayProgress * 6 * 3600;
      const limit = timeEngine.mode === "replay" ? this.samples.length : Math.max(0, 10 - out.length);

      for (let i = 0; i < Math.min(limit, this.samples.length); i++) {
        const cs = this.samples[i];
        const { seed, cumDist, totalLenM, cycleSec } = cs;
        const frac = ((clockSec / cycleSec) + seed.phaseOffset) % 1;
        const distM = frac * totalLenM;

        let seg = 0;
        for (let k = 0; k < cumDist.length - 1; k++) {
          if (distM <= cumDist[k + 1]) {
            seg = k;
            break;
          }
          seg = k;
        }
        const d0 = cumDist[seg];
        const d1 = cumDist[seg + 1] ?? d0 + 1;
        const f = d1 > d0 ? (distM - d0) / (d1 - d0) : 0;
        const p0 = seed.waypoints[seg];
        const p1 = seed.waypoints[seg + 1] ?? p0;

        const lon = p0[0] + (p1[0] - p0[0]) * f;
        const lat = p0[1] + (p1[1] - p0[1]) * f;
        const altM = Math.max(0, Math.round(p0[2] + (p1[2] - p0[2]) * f));
        const heading = bearingDegrees(p0[0], p0[1], p1[0], p1[1]) ?? 335;
        const w = this.projection.lonLatToWorld(lon, lat);
        const onGround = altM <= 2 || seed.mode === "taxi";
        const vrate =
          seed.mode === "arrival" && !onGround
            ? -700
            : seed.mode === "departure" && !onGround
              ? 1800
              : 0;
        const spdKt = onGround
          ? seed.mode === "taxi"
            ? 18
            : Math.round(seed.speedKt * 0.45)
          : seed.speedKt;

        const item: RenderedAircraft = {
          id: seed.id,
          icao24: seed.id.slice(0, 6),
          callsign: seed.callsign,
          aircraftType: seed.aircraftType,
          lon,
          lat,
          x: w.x,
          y: w.y,
          altitudeM: altM,
          speedKt: spdKt,
          speedMps: Number((spdKt * 0.514444).toFixed(1)),
          heading,
          verticalRateFpm: vrate,
          onGround,
          source: "schedule",
          route: seed.route,
          runway: seed.runway,
          phase: this.classifyPhase(onGround, altM, vrate),
          airline: seed.airline,
        };
        out.push(item);
        this.byId.set(item.id, item);
      }
    }

    this.renderList = out;
    return out;
  }
}
