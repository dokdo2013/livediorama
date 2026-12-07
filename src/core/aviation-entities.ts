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
  shortestAngleDeltaDeg,
  stepHeadingTowards,
  trapezoidalStopToStopProfile,
  worldHeadingDeg,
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
  lastFreshFixMs: number;
  lastRawLon: number;
  lastRawLat: number;
  renderX: number;
  renderY: number;
  renderHeading: number;
  renderSpeedMps: number;
  renderAltM: number;
  targetX: number;
  targetY: number;
  targetHeading: number;
  targetSpeedMps: number;
  targetAltM: number;
  /** Positive = target ahead of rendered nose; negative = rendered nose slightly ahead of fix. */
  alongErrorM: number;
  lastStepMs: number;
}

interface CompiledScheduleTaxi {
  id: string;
  entry: GateboardTaxiFlight;
  path: SmoothPath;
  sinceMs: number;
  untilMs: number;
  lastU: number;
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
  private scheduleTaxiLock = new Map<string, { sinceMs: number; untilMs: number; lastU: number }>();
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
    this.scheduleTaxiLock.clear();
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

    const prevLocks = this.scheduleTaxiLock;
    const nextLocks = new Map<string, { sinceMs: number; untilMs: number; lastU: number }>();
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
      const rawSinceMs = Date.parse(entry.since);
      const rawUntilMs = Date.parse(entry.until);
      if (!Number.isFinite(rawSinceMs) || !Number.isFinite(rawUntilMs) || rawUntilMs <= rawSinceMs) continue;
      const callsign = entry.ident || entry.iata || "";
      const id = `taxi:${callsign}:${key}:${entry.direction}`;
      // Preserve initial timing window & monotonic progress so poll refreshes never jump a taxiing plane backwards
      const locked = prevLocks.get(id);
      const sinceMs = locked ? locked.sinceMs : rawSinceMs;
      const untilMs = locked ? locked.untilMs : rawUntilMs;
      const lastU = locked ? locked.lastU : 0;
      nextLocks.set(id, { sinceMs, untilMs, lastU });
      this.scheduleTaxis.push({
        id,
        entry,
        path,
        sinceMs,
        untilMs,
        lastU,
        airline: this.inferAirline(callsign),
      });
    }
    this.scheduleTaxiLock = nextLocks;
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

      const distFromRender = prev ? Math.hypot(pos.x - prev.renderX, pos.y - prev.renderY) : Infinity;
      if (prev && distFromRender < 4500) {
        const rawMovedM = distanceMeters(prev.lastRawLon, prev.lastRawLat, rec.lon, rec.lat);
        const isStaleFix = rawMovedM < 3.0;
        prev.record = rec;
        prev.receivedAtMs = now;
        prev.targetSpeedMps = Math.max(0, rec.speedMps);
        // Never pop altitude upwards during final approach / landing rollout
        const rawAlt = rec.onGround ? 0 : Math.max(0, rec.altitudeM);
        prev.targetAltM =
          prev.renderAltM < 140 && rec.verticalRateFpm < -150
            ? Math.min(prev.targetAltM, rawAlt)
            : rawAlt;

        if (!isStaleFix) {
          prev.lastFreshFixMs = now;
          prev.lastRawLon = rec.lon;
          prev.lastRawLat = rec.lat;
          // Project new fix onto current nose axis: never pull target behind the aircraft!
          const hRad = (prev.renderHeading * Math.PI) / 180;
          const fx = Math.sin(hRad);
          const fy = -Math.cos(hRad);
          const dx = pos.x - prev.renderX;
          const dy = pos.y - prev.renderY;
          const along = dx * fx + dy * fy;
          const cross = dx * (-fy) + dy * fx;
          prev.alongErrorM = along;

          if (along >= 0) {
            prev.targetX = pos.x;
            prev.targetY = pos.y;
          } else {
            // Fix is behind rendered nose (e.g., landing braking or delayed feed):
            // keep target ahead of nose (absorbs gentle lateral offset only) and slow smoothly forward.
            const clampedCross = Math.max(-45, Math.min(45, cross));
            prev.targetX = prev.renderX + (-fy) * clampedCross;
            prev.targetY = prev.renderY + fx * clampedCross;
          }

          // Ignore erratic low-speed heading flips on ground or single-packet approach glitches
          const speedMoving = rec.speedMps >= 2.5 || !rec.onGround;
          if (speedMoving) {
            const delta = Math.abs(shortestAngleDeltaDeg(prev.renderHeading, rec.heading));
            const onFinal = !rec.onGround && prev.renderAltM < 450 && rec.verticalRateFpm < -150;
            if (!onFinal || delta < 55) {
              prev.targetHeading = rec.heading;
            }
          }
        }
      } else {
        const initAlt = rec.onGround ? 0 : Math.max(0, rec.altitudeM);
        this.liveMap.set(a.id, {
          record: rec,
          receivedAtMs: now,
          lastFreshFixMs: now,
          lastRawLon: rec.lon,
          lastRawLat: rec.lat,
          renderX: pos.x,
          renderY: pos.y,
          renderHeading: rec.heading,
          renderSpeedMps: Math.max(0, rec.speedMps),
          renderAltM: initAlt,
          targetX: pos.x,
          targetY: pos.y,
          targetHeading: rec.heading,
          targetSpeedMps: Math.max(0, rec.speedMps),
          targetAltM: initAlt,
          alongErrorM: 0,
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

    // 1. Live ADS-B aircraft in live mode (strictly forward-only velocity kinematics: NEVER reverses)
    if (timeEngine.mode === "live" && this.liveMap.size > 0) {
      for (const st of this.liveMap.values()) {
        const a = st.record;
        const frameDt = Math.min(0.25, Math.max(0.001, (nowMs - st.lastStepMs) / 1000));
        st.lastStepMs = nowMs;
        const staleSec = Math.max(0, (nowMs - st.lastFreshFixMs) / 1000);

        // Gently decay coasting speed if no fresh fix has arrived for > 15 s (prevents runaway overshoot)
        const coastDecay = staleSec <= 15 ? 1 : Math.exp(-(staleSec - 15) / 12);
        // Realistic landing rollout deceleration when descending below 120 m
        const landingTaper =
          !a.onGround && st.renderAltM < 120 && a.verticalRateFpm < -200
            ? Math.max(0.55, st.renderAltM / 120)
            : 1;
        const nominalSpeed = Math.max(0, st.targetSpeedMps * coastDecay * landingTaper);

        // Advance the virtual target forward along taxiways (ground) or heading (airborne)
        if (a.onGround && nominalSpeed >= 1.5 && nominalSpeed < 24 && this.taxiwayNetwork && staleSec < 22) {
          const snapped = this.taxiwayNetwork.snapGroundMotion(
            st.targetX,
            st.targetY,
            st.targetHeading,
            nominalSpeed,
            frameDt
          );
          st.targetX = snapped.x;
          st.targetY = snapped.y;
          st.targetHeading = snapped.headingDeg;
        } else if (staleSec < 28 && nominalSpeed > 0.3) {
          const tRad = (st.targetHeading * Math.PI) / 180;
          st.targetX += Math.sin(tRad) * nominalSpeed * frameDt;
          st.targetY -= Math.cos(tRad) * nominalSpeed * frameDt;
        }

        // Project target relative to current rendered nose
        const rRad = (st.renderHeading * Math.PI) / 180;
        const rFx = Math.sin(rRad);
        const rFy = -Math.cos(rRad);
        const dx = st.targetX - st.renderX;
        const dy = st.targetY - st.renderY;
        const along = dx * rFx + dy * rFy;
        const distToTarget = Math.hypot(dx, dy);

        // Modulate forward speed smoothly: slow down gently if slightly ahead of fix, gently catch up if behind.
        // Speed is ALWAYS >= 0 so an aircraft can NEVER reverse or oscillate backwards.
        let speedScale = 1.0;
        if (st.alongErrorM < -20) {
          // Rendered nose is slightly ahead of latest fix -> smooth braking forward
          speedScale = Math.max(0.22, Math.min(1.0, 1 + st.alongErrorM / 420));
          st.alongErrorM = Math.min(0, st.alongErrorM + nominalSpeed * (1 - speedScale) * frameDt);
        } else if (along > 35) {
          speedScale = Math.min(1.32, 1 + (along - 35) / 650);
        } else if (along < -10) {
          speedScale = Math.max(0.25, 1 + along / 300);
        }

        const desiredSpeed = nominalSpeed < 0.8 ? 0 : nominalSpeed * speedScale;
        const speedEase = 1 - Math.exp(-frameDt * 2.4);
        st.renderSpeedMps = Math.max(0, st.renderSpeedMps + (desiredSpeed - st.renderSpeedMps) * speedEase);

        // Smooth forward steering toward a lead point ahead of target (never U-turning back!)
        let desiredHeading = st.targetHeading;
        if (st.renderSpeedMps >= 1.5 && along > 25 && distToTarget < 1800) {
          const lookaheadM = a.onGround ? 65 : 220;
          const tRad = (st.targetHeading * Math.PI) / 180;
          const aimX = st.targetX + Math.sin(tRad) * lookaheadM;
          const aimY = st.targetY - Math.cos(tRad) * lookaheadM;
          const aimBearing = worldHeadingDeg(aimX - st.renderX, aimY - st.renderY);
          // Only steer toward aimBearing if it stays within +-45 deg of targetHeading (no looping!)
          if (Math.abs(shortestAngleDeltaDeg(st.targetHeading, aimBearing)) <= 45) {
            desiredHeading = aimBearing;
          }
        }
        const onFinal = !a.onGround && st.renderAltM < 450 && a.verticalRateFpm < -150;
        const maxTurnDegPerSec = a.onGround ? 24 : onFinal ? 10 : 15;
        if (st.renderSpeedMps >= 1.2 || !a.onGround) {
          st.renderHeading = stepHeadingTowards(st.renderHeading, desiredHeading, maxTurnDegPerSec * frameDt);
        }

        // Strict forward-only integration along renderHeading (mathematically guarantees 0 backwards movement!)
        const finalRad = (st.renderHeading * Math.PI) / 180;
        st.renderX += Math.sin(finalRad) * st.renderSpeedMps * frameDt;
        st.renderY -= Math.cos(finalRad) * st.renderSpeedMps * frameDt;

        // Smooth altitude convergence (prevents vertical pops & landing bounce)
        const desiredAltM = a.onGround
          ? 0
          : Math.max(0, st.targetAltM + (a.verticalRateFpm / 196.85) * Math.min(20, staleSec) * 0.65);
        const altEase = 1 - Math.exp(-frameDt * 2.2);
        const nextAlt = st.renderAltM + (desiredAltM - st.renderAltM) * altEase;
        st.renderAltM =
          a.onGround || (st.renderAltM < 120 && a.verticalRateFpm < -150)
            ? Math.max(0, Math.min(st.renderAltM, nextAlt))
            : Math.max(0, nextAlt);

        const geo = this.projection.worldToLonLat(st.renderX, st.renderY);
        const altM = Math.round(st.renderAltM);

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
          phase: this.classifyPhase(a.onGround || altM < 8, altM, a.verticalRateFpm),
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
        const rawU = Math.min(1, Math.max(0, (nowMs - tx.sinceMs) / Math.max(1000, tx.untilMs - tx.sinceMs)));
        const monoU = Math.max(tx.lastU, rawU);
        tx.lastU = monoU;
        const lockEntry = this.scheduleTaxiLock.get(tx.id);
        if (lockEntry) lockEntry.lastU = monoU;
        const prof = trapezoidalStopToStopProfile(monoU, 0.14);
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
