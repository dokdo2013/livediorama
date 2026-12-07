import { LocalProjection, distanceMeters } from "./projection";
import type { TimeEngine } from "./time-engine";
import {
  cleanCallsign,
  type AircraftRecord,
  type GateboardTaxiFlight,
  type SampleFlightSeed,
} from "../adapters/adsb-flights";
import {
  compileSmoothPath,
  sampleSmoothPath,
  stepHeadingTowards,
  trapezoidalStopToStopProfile,
  type SmoothPath,
} from "./path-kinematics";
import type { TaxiwayNetwork } from "./taxiway-router";
import { normalizeGateRef } from "../renderer/diorama/gateboard";

export type FlightPhase = "ground" | "approach" | "climb" | "cruise";

export interface RenderedAircraft extends AircraftRecord {
  x: number;
  y: number;
  phase: FlightPhase;
  airline: string;
}

export interface StandAnchor {
  x: number;
  y: number;
  headingRad: number;
}

interface LiveTrackState {
  record: AircraftRecord;
  receivedAtMs: number;
  renderX: number;
  renderY: number;
  renderHeading: number;
  targetX: number;
  targetY: number;
  targetHeading: number;
  lastStepMs: number;
}

interface CompiledScheduleTaxi {
  id: string;
  entry: GateboardTaxiFlight;
  path: SmoothPath;
  sinceMs: number;
  untilMs: number;
  airline: string;
}

interface CompiledSampleFlight {
  seed: SampleFlightSeed;
  smooth: SmoothPath;
  altPoints: number[];
  rawCumDist: number[];
  totalLenM: number;
  cycleSec: number;
}

function normId(v: string | null | undefined): string {
  return String(v ?? "").replace(/[\s-]+/g, "").toUpperCase();
}

/**
 * Aviation entity engine.
 * - Live ADS-B aircraft glide smoothly between 15 s polls (no instant teleports) with bounded
 *   turn rates; moving ground ADS-B aircraft snap smoothly along OSM taxiway centerlines.
 * - Real schedule/event-driven taxiing aircraft (`source: "schedule_taxi"`) derived from real
 *   FlightAware / IIAC departure & arrival times follow A* shortest paths on the airport's OSM
 *   taxiway graph between their real gate stand and runway junction (deduplicated against ADS-B).
 * - Simulated runway-pattern aircraft are drawn only in Timelapse or when live feeds are down.
 */
export class AviationEntityStore {
  private projection: LocalProjection;
  private liveMap = new Map<string, LiveTrackState>();
  private taxiwayNetwork: TaxiwayNetwork | null = null;
  private scheduleTaxis: CompiledScheduleTaxi[] = [];
  private samples: CompiledSampleFlight[] = [];
  renderList: RenderedAircraft[] = [];
  private byId = new Map<string, RenderedAircraft>();
  liveCount = 0;
  scheduleTaxiCount = 0;
  /** Set by the app when the live ADS-B feed returned nothing or failed. */
  simulatedFallback = false;

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  resetForScene(projection: LocalProjection): void {
    this.projection = projection;
    this.liveMap.clear();
    this.taxiwayNetwork = null;
    this.scheduleTaxis = [];
    this.samples = [];
    this.renderList = [];
    this.byId.clear();
    this.liveCount = 0;
    this.scheduleTaxiCount = 0;
    this.simulatedFallback = false;
  }

  setTaxiwayNetwork(network: TaxiwayNetwork | null): void {
    this.taxiwayNetwork = network;
  }

  /**
   * Compiles real schedule/event-driven taxiing flights onto smooth A* OSM taxiway paths
   * between their real gate stand and the nearest runway entry/exit junction.
   */
  setScheduleTaxiing(
    entries: readonly GateboardTaxiFlight[] | undefined,
    standByGate: ReadonlyMap<string, StandAnchor>
  ): void {
    this.scheduleTaxis = [];
    if (!this.taxiwayNetwork || !Array.isArray(entries) || entries.length === 0) return;

    for (const entry of entries) {
      const key = normalizeGateRef(entry.gate);
      const stand = key ? standByGate.get(key) : undefined;
      if (!stand) continue;
      const path = this.taxiwayNetwork.routeGateToRunway(
        key,
        stand.x,
        stand.y,
        stand.headingRad,
        entry.direction
      );
      if (!path || path.totalLenM < 120) continue;
      const sinceMs = Date.parse(entry.since);
      const untilMs = Date.parse(entry.until);
      if (!Number.isFinite(sinceMs) || !Number.isFinite(untilMs) || untilMs <= sinceMs) continue;
      const callsign = entry.ident || entry.iata || "";
      this.scheduleTaxis.push({
        id: `taxi:${callsign}:${key}:${entry.direction}`,
        entry,
        path,
        sinceMs,
        untilMs,
        airline: this.inferAirline(callsign),
      });
    }
  }

  /** True when the current frame shows simulated aircraft instead of live ones. */
  showsSimulated(mode: TimeEngine["mode"]): boolean {
    if (this.samples.length === 0) return false;
    return mode === "replay" || (this.liveMap.size === 0 && this.scheduleTaxis.length === 0 && this.simulatedFallback);
  }

  setSampleFlights(seeds: readonly SampleFlightSeed[]): void {
    this.samples = [];
    const prepared: Array<{
      seed: SampleFlightSeed;
      smooth: SmoothPath;
      altPoints: number[];
      rawCumDist: number[];
      totalLenM: number;
      rawCycleSec: number;
    }> = [];

    for (const seed of seeds) {
      if (!seed.waypoints || seed.waypoints.length < 2) continue;
      const worldPts: [number, number][] = seed.waypoints.map(([lon, lat]) => {
        const w = this.projection.lonLatToWorld(lon, lat);
        return [w.x, w.y];
      });
      const smooth = compileSmoothPath(worldPts, seed.mode === "taxi" ? 24 : 90, 6);
      const rawCumDist: number[] = [0];
      const altPoints: number[] = [seed.waypoints[0][2]];
      for (let i = 0; i < seed.waypoints.length - 1; i++) {
        const a = seed.waypoints[i];
        const b = seed.waypoints[i + 1];
        rawCumDist.push(rawCumDist[i] + Math.max(1, distanceMeters(a[0], a[1], b[0], b[1])));
        altPoints.push(b[2]);
      }
      const totalLenM = smooth.totalLenM || rawCumDist[rawCumDist.length - 1] || 1000;
      const effMps = Math.max(8, seed.speedKt * 0.514444 * (seed.mode === "taxi" ? 0.65 : 0.45));
      const rawCycleSec = Math.max(60, totalLenM / effMps);
      prepared.push({ seed, smooth, altPoints, rawCumDist, totalLenM, rawCycleSec });
    }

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
          smooth: it.smooth,
          altPoints: it.altPoints,
          rawCumDist: it.rawCumDist,
          totalLenM: it.totalLenM,
          cycleSec: sharedCycleSec,
        });
      }
    }
  }

  ingestLiveAircraft(list: readonly AircraftRecord[]): void {
    const now = Date.now();
    const b = this.projection.bbox;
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
      const rec = callsign === a.callsign ? a : { ...a, callsign };
      const pos = this.projection.lonLatToWorld(rec.lon, rec.lat);
      const prev = this.liveMap.get(a.id);

      if (prev && Math.hypot(pos.x - prev.renderX, pos.y - prev.renderY) < 2600) {
        // Smoothly glide from current rendered position to the new ADS-B fix (no instant jump)
        prev.record = rec;
        prev.receivedAtMs = now;
        prev.targetX = pos.x;
        prev.targetY = pos.y;
        prev.targetHeading = rec.heading;
      } else {
        this.liveMap.set(a.id, {
          record: rec,
          receivedAtMs: now,
          renderX: pos.x,
          renderY: pos.y,
          renderHeading: rec.heading,
          targetX: pos.x,
          targetY: pos.y,
          targetHeading: rec.heading,
          lastStepMs: now,
        });
      }
    }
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
    if (cs.startsWith("ESR")) return "Eastar Jet";
    if (cs.startsWith("ABL")) return "Air Busan";
    if (cs.startsWith("ASV")) return "Air Seoul";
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
    if (cs.startsWith("CSN")) return "China Southern";
    if (cs.startsWith("CES")) return "China Eastern";
    if (cs.startsWith("CCA")) return "Air China";
    if (cs.startsWith("HVN")) return "Vietnam Airlines";
    if (cs.startsWith("VJC")) return "VietJet Air";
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
    const adsbKeys = new Set<string>();
    this.scheduleTaxiCount = 0;

    // 1. Live ADS-B aircraft in live mode (smooth convergence + ground taxiway snapping)
    if (timeEngine.mode === "live" && this.liveMap.size > 0) {
      for (const st of this.liveMap.values()) {
        const a = st.record;
        const frameDt = Math.min(0.25, Math.max(0.001, (nowMs - st.lastStepMs) / 1000));
        st.lastStepMs = nowMs;
        const ageSec = Math.min(30, Math.max(0, (nowMs - st.receivedAtMs) / 1000));

        if (a.onGround && a.speedMps >= 1.0 && a.speedMps < 26 && this.taxiwayNetwork && ageSec < 25) {
          // Advance target smoothly along connected OSM taxiway centerlines around bends
          const snapped = this.taxiwayNetwork.snapGroundMotion(
            st.targetX,
            st.targetY,
            st.targetHeading,
            a.speedMps,
            frameDt
          );
          st.targetX = snapped.x;
          st.targetY = snapped.y;
          st.targetHeading = snapped.headingDeg;
        } else if (ageSec < 30 && a.speedMps > 0.3) {
          const rad = (st.targetHeading * Math.PI) / 180;
          st.targetX += Math.sin(rad) * a.speedMps * frameDt;
          st.targetY -= Math.cos(rad) * a.speedMps * frameDt;
        }

        const posEase = 1 - Math.exp(-frameDt * (a.onGround ? 3.2 : 2.6));
        st.renderX += (st.targetX - st.renderX) * posEase;
        st.renderY += (st.targetY - st.renderY) * posEase;
        const maxTurn = (a.onGround ? 32 : 18) * frameDt;
        st.renderHeading = stepHeadingTowards(st.renderHeading, st.targetHeading, Math.max(0.8, maxTurn));

        const geo = this.projection.worldToLonLat(st.renderX, st.renderY);
        const altM = a.onGround
          ? 0
          : Math.max(0, Math.round(a.altitudeM + (a.verticalRateFpm / 196.85) * ageSec));

        const csKey = normId(a.callsign);
        const regKey = normId(a.registration);
        if (csKey) adsbKeys.add(csKey);
        if (regKey) adsbKeys.add(regKey);

        const item: RenderedAircraft = {
          ...a,
          x: st.renderX,
          y: st.renderY,
          lon: geo.lon,
          lat: geo.lat,
          heading: st.renderHeading,
          altitudeM: altM,
          phase: this.classifyPhase(a.onGround, altM, a.verticalRateFpm),
          airline: this.inferAirline(a.callsign),
        };
        out.push(item);
        this.byId.set(item.id, item);
      }
    }

    // 2. Real schedule/event-driven taxiing aircraft along curved OSM taxiway A* routes
    if (timeEngine.mode === "live" && this.scheduleTaxis.length > 0) {
      for (const tx of this.scheduleTaxis) {
        if (nowMs < tx.sinceMs || nowMs > tx.untilMs) continue;
        const idKey = normId(tx.entry.ident);
        const iataKey = normId(tx.entry.iata);
        const regKey = normId(tx.entry.registration);
        // Never duplicate an aircraft already tracked live on ADS-B
        if ((idKey && adsbKeys.has(idKey)) || (iataKey && adsbKeys.has(iataKey)) || (regKey && adsbKeys.has(regKey))) {
          continue;
        }
        const rawU = (nowMs - tx.sinceMs) / Math.max(1000, tx.untilMs - tx.sinceMs);
        const prof = trapezoidalStopToStopProfile(rawU, 0.14);
        const sample = sampleSmoothPath(tx.path, prof.pos * tx.path.totalLenM, 18);
        // Keep separation from other ground aircraft so two taxiing planes never overlap
        const tooClose = out.some(
          (other) => other.onGround && Math.hypot(other.x - sample.x, other.y - sample.y) < 72
        );
        if (tooClose) continue;

        const geo = this.projection.worldToLonLat(sample.x, sample.y);
        const cruiseKt = 14;
        const speedKt = Math.max(2, Math.round(cruiseKt * prof.speedFactor));
        const item: RenderedAircraft = {
          id: tx.id,
          icao24: "",
          callsign: tx.entry.ident || tx.entry.iata || "",
          aircraftType: tx.entry.aircraftType || "A321",
          registration: tx.entry.registration,
          lon: geo.lon,
          lat: geo.lat,
          x: sample.x,
          y: sample.y,
          altitudeM: 0,
          speedKt,
          speedMps: Number((speedKt * 0.514444).toFixed(1)),
          heading: sample.headingDeg,
          verticalRateFpm: 0,
          onGround: true,
          source: "schedule_taxi",
          phase: "ground",
          airline: tx.airline,
          route: {
            origin: null,
            destination: null,
            terminalOrigin: tx.entry.direction === "outbound" ? tx.entry.terminal : null,
            gateOrigin: tx.entry.direction === "outbound" ? tx.entry.gate : null,
            terminalDestination: tx.entry.direction === "inbound" ? tx.entry.terminal : null,
            gateDestination: tx.entry.direction === "inbound" ? tx.entry.gate : null,
            status: tx.entry.status,
            registration: tx.entry.registration,
            aircraftType: tx.entry.aircraftType,
            scheduledOut: null,
            estimatedOut: null,
            actualOut: tx.entry.direction === "outbound" ? tx.entry.since : null,
            scheduledIn: null,
            estimatedIn: null,
            actualIn: null,
            flightNumber: tx.entry.iata,
            operator: tx.entry.operator,
            cancelled: false,
            diverted: false,
            routeSource: tx.entry.source === "incheon" ? "incheon" : "flightaware",
          },
        };
        out.push(item);
        this.byId.set(item.id, item);
        this.scheduleTaxiCount++;
      }
    }

    // 3. Simulated runway pattern: Timelapse, or live mode with no live aircraft
    if (out.length === 0 && this.showsSimulated(timeEngine.mode)) {
      const clockSec =
        timeEngine.mode === "live"
          ? nowMs / 1000
          : timeEngine.replayProgress * 6 * 3600;

      for (let i = 0; i < this.samples.length; i++) {
        const cs = this.samples[i];
        const { seed, smooth, altPoints, rawCumDist, totalLenM, cycleSec } = cs;
        const frac = ((clockSec / cycleSec) + seed.phaseOffset) % 1;
        const sample = sampleSmoothPath(smooth, frac * totalLenM, seed.mode === "taxi" ? 16 : 45);
        const geo = this.projection.worldToLonLat(sample.x, sample.y);

        // Interpolate altitude along original waypoint distances
        const rawTotal = rawCumDist[rawCumDist.length - 1] || 1;
        const altTarget = frac * rawTotal;
        let seg = 0;
        for (let k = 0; k < rawCumDist.length - 1; k++) {
          if (altTarget <= rawCumDist[k + 1]) {
            seg = k;
            break;
          }
          seg = k;
        }
        const d0 = rawCumDist[seg];
        const d1 = rawCumDist[seg + 1] ?? d0 + 1;
        const f = d1 > d0 ? (altTarget - d0) / (d1 - d0) : 0;
        const altM = Math.max(0, Math.round(altPoints[seg] + ((altPoints[seg + 1] ?? altPoints[seg]) - altPoints[seg]) * f));

        const tooClose = out.some(
          (other) =>
            Math.hypot(other.x - sample.x, other.y - sample.y) < 520 &&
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
          icao24: "",
          callsign: "",
          aircraftType: seed.aircraftType,
          lon: geo.lon,
          lat: geo.lat,
          x: sample.x,
          y: sample.y,
          altitudeM: altM,
          speedKt: spdKt,
          speedMps: Number((spdKt * 0.514444).toFixed(1)),
          heading: sample.headingDeg,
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
