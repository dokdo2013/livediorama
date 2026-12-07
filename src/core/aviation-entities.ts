import { LocalProjection, bearingDegrees, distanceMeters } from "./projection";
import type { TimeEngine } from "./time-engine";
import { cleanCallsign, type AircraftRecord, type SampleFlightSeed } from "../adapters/adsb-flights";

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
 * Aviation entity engine. Live mode draws live ADS-B aircraft only, dead-reckoned between 20s
 * polls. Simulated runway-pattern aircraft (no identifiers) are drawn only in the 6h Timelapse
 * or, in live mode, when the live feed is empty or failing (`simulatedFallback`). The two are
 * never mixed.
 */
export class AviationEntityStore {
  private projection: LocalProjection;
  private liveMap = new Map<string, LiveTrackState>();
  private samples: CompiledSampleFlight[] = [];
  renderList: RenderedAircraft[] = [];
  private byId = new Map<string, RenderedAircraft>();
  liveCount = 0;
  /** Set by the app when the live ADS-B feed returned nothing or failed. */
  simulatedFallback = false;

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
    this.simulatedFallback = false;
  }

  /** True when the current frame shows simulated aircraft instead of live ones. */
  showsSimulated(mode: TimeEngine["mode"]): boolean {
    if (this.samples.length === 0) return false;
    return mode === "replay" || (this.liveMap.size === 0 && this.simulatedFallback);
  }

  setSampleFlights(seeds: readonly SampleFlightSeed[]): void {
    this.samples = [];
    const prepared: Array<{ seed: SampleFlightSeed; cumDist: number[]; totalLenM: number; rawCycleSec: number }> = [];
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
      const rawCycleSec = Math.max(60, totalLenM / effMps);
      prepared.push({ seed, cumDist, totalLenM, rawCycleSec });
    }

    // Lock a shared deterministic cycleSec and evenly spaced slots per (runway, mode) group
    // so scheduled aircraft on the same runway never drift in phase or overtake/collide.
    const groups = new Map<string, typeof prepared>();
    for (const item of prepared) {
      const key = `${item.seed.runway ?? "RWY"}|${item.seed.mode}`;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    for (const list of groups.values()) {
      const sharedCycleSec =
        list.reduce((sum, it) => sum + it.rawCycleSec, 0) / Math.max(1, list.length);
      list.sort((a, b) => a.seed.phaseOffset - b.seed.phaseOffset);
      const count = list.length;
      const basePhase = list[0]?.seed.phaseOffset ?? 0;
      for (let idx = 0; idx < count; idx++) {
        const it = list[idx];
        const spacedOffset = count > 1 ? (basePhase + idx / count) % 1 : it.seed.phaseOffset;
        this.samples.push({
          seed: { ...it.seed, phaseOffset: spacedOffset },
          cumDist: it.cumDist,
          totalLenM: it.totalLenM,
          cycleSec: sharedCycleSec,
        });
      }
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
      const callsign = cleanCallsign(a.callsign, a.registration, a.icao24);
      this.liveMap.set(a.id, { record: callsign === a.callsign ? a : { ...a, callsign }, receivedAtMs: now });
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
    if (cs.startsWith("UAL") || cs.startsWith("SKW")) return "United Airlines";
    if (cs.startsWith("DAL") || cs.startsWith("EDV")) return "Delta Air Lines";
    if (cs.startsWith("AAL")) return "American Airlines";
    if (cs.startsWith("ASA")) return "Alaska Airlines";
    if (cs.startsWith("SWA")) return "Southwest Airlines";
    if (cs.startsWith("JBU")) return "JetBlue";
    if (cs.startsWith("ACA")) return "Air Canada";
    if (cs.startsWith("BAW")) return "British Airways";
    if (cs.startsWith("VIR")) return "Virgin Atlantic";
    if (cs.startsWith("EZY")) return "easyJet";
    if (cs.startsWith("AFR")) return "Air France";
    if (cs.startsWith("KLM")) return "KLM";
    if (cs.startsWith("DLH") || cs.startsWith("DLA")) return "Lufthansa";
    if (cs.startsWith("SWR")) return "SWISS";
    if (cs.startsWith("UAE")) return "Emirates";
    if (cs.startsWith("FDB")) return "flydubai";
    if (cs.startsWith("QTR")) return "Qatar Airways";
    if (cs.startsWith("ETD")) return "Etihad Airways";
    if (cs.startsWith("THY")) return "Turkish Airlines";
    if (cs.startsWith("ANA")) return "ANA";
    if (cs.startsWith("JAL")) return "Japan Airlines";
    if (cs.startsWith("SIA")) return "Singapore Airlines";
    if (cs.startsWith("CPA")) return "Cathay Pacific";
    if (cs.startsWith("QFA")) return "Qantas";
    if (cs.startsWith("ELY")) return "El Al";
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

    // 2. Simulated runway pattern: Timelapse, or live mode with no live aircraft (feed empty or
    //    failing). Never added on top of live aircraft.
    if (out.length === 0 && this.showsSimulated(timeEngine.mode)) {
      const clockSec =
        timeEngine.mode === "live"
          ? nowMs / 1000
          : timeEngine.replayProgress * 6 * 3600;

      for (let i = 0; i < this.samples.length; i++) {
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
        // Separation guard: suppress a simulated aircraft that would overlap another one
        const tooClose = out.some(
          (other) =>
            Math.hypot(other.x - w.x, other.y - w.y) < 520 &&
            Math.abs(other.altitudeM - altM) < 150
        );
        if (tooClose) continue;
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
          // No invented ICAO24, callsign or airline for simulated aircraft.
          icao24: "",
          callsign: "",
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
          source: "simulated",
          simMode: seed.mode,
          runway: seed.runway,
          phase: this.classifyPhase(onGround, altM, vrate),
          airline: "",
        };
        out.push(item);
        this.byId.set(item.id, item);
      }
    }

    this.renderList = out;
    return out;
  }
}
