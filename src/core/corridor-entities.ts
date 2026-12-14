import { LocalProjection, distanceMeters } from "./projection";
import type { TimeEngine } from "./time-engine";
import type { LiveRailRecord } from "../adapters/live-rail";
import type { LiveBusRecord } from "../adapters/live-buses";
import { anchoredProgress, busRecordsToSeeds } from "./bus-seeds";
import {
  compileSmoothPath,
  sampleSmoothPath,
  trapezoidalApproachProfile,
  trapezoidalDepartProfile,
  type SmoothPath,
} from "./path-kinematics";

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
  busClass?: "premium" | "honors" | "general" | "city" | "coach";
  bay?: string;
  bayKo?: string;
  destination?: string;
  destinationKo?: string;
  /** Reported position text from the official feed (TAGO curLocNm) */
  locationKo?: string;
  /**
   * Official-data buses: absolute epoch ms of the terminal event. When set (live mode), the vehicle is
   * placed deterministically from real time instead of looping (see anchoredProgress).
   */
  anchorMs?: number;
  anchorKind?: "arrival" | "departure";
  boardMs?: number;
  unloadMs?: number;
  // Motion fields
  speedMps: number;
  /** simulated | gtfs_rt (live feed) | rail_timetable (official timetable, no live position) */
  source: string;
  /** Publisher of a live or timetable record (entity card "Source" row). */
  provider?: string;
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
  /** The corridor's own simulated vehicle (no live identity). */
  base: CorridorVehicleSeed;
  /** What is drawn: `base`, or `base` overlaid with a live train while one is assigned. */
  seed: CorridorVehicleSeed;
  /** Wall-clock ms of the last live record assigned to this track (0 = none). */
  liveAt: number;
  smooth: SmoothPath;
  totalLenM: number;
  cycleSec: number;
}

/** A live train assignment expires when it stops appearing in polls (20s cadence). */
const LIVE_TRACK_TTL_MS = 90_000;

/**
 * Shared Corridor Movement Engine for Rail (trains) and Transit (express buses).
 * Animates vehicles smoothly along real OSM polylines with realistic station/bay dwell pauses
 * and multi-car track-following articulation.
 *
 * Provenance (docs/data-provenance.md): every corridor starts with a simulated vehicle. A line
 * the scene's live feed covers (`setLiveCoverage`) shows only live trains while the feed is
 * delivering; its simulated vehicles are hidden, never mixed in. Lines the feed does not cover,
 * and every line while the feed is down, keep their simulated vehicle, labelled as such.
 */
export class CorridorEntityStore {
  private projection: LocalProjection;
  private compiled: CompiledTrack[] = [];
  private busMaxFracById = new Map<string, number>();
  renderList: RenderedCorridorVehicle[] = [];
  liveCount = 0;
  liveProvider = "";
  /** True while the last live poll delivered at least one train. */
  liveFeedActive = false;
  private coverage: ReadonlySet<string> | "all" = new Set<string>();
  private byId = new Map<string, RenderedCorridorVehicle>();

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  resetForScene(projection: LocalProjection): void {
    this.projection = projection;
    this.compiled = [];
    this.busMaxFracById.clear();
    this.renderList = [];
    this.liveCount = 0;
    this.liveProvider = "";
    this.liveFeedActive = false;
    this.busFeedActive = false;
    this.coverage = new Set<string>();
    this.byId.clear();
  }

  /** Seed lineCodes the scene's live feed reports ("all" = every rail line). */
  setLiveCoverage(lineCodes: readonly string[] | "all"): void {
    this.coverage = lineCodes === "all" ? "all" : new Set(lineCodes.map((c) => c.toLowerCase()));
  }

  private isCovered(seed: CorridorVehicleSeed): boolean {
    if (seed.domain !== "rail") return false;
    if (this.coverage === "all") return true;
    return this.coverage.has((seed.lineCode ?? "").toLowerCase());
  }

  /** True while the scene shows official bus records (setLiveBuses) instead of the sample simulation. */
  busFeedActive = false;

  /** Number of simulated vehicles the current frame shows (for HUD provenance). */
  simulatedCount = 0;

  setSeeds(seeds: readonly CorridorVehicleSeed[]): void {
    this.compiled = [];
    this.liveCount = 0;
    this.liveProvider = "";
    this.liveFeedActive = false;
    this.busFeedActive = false;
    for (const seed of seeds) {
      if (!seed.track || seed.track.length < 2) continue;
      const worldPts: [number, number][] = seed.track.map(([lon, lat]) => {
        const w = this.projection.lonLatToWorld(lon, lat);
        return [w.x, w.y];
      });
      const cornerR = seed.domain === "rail" ? 36 : 16;
      const smooth = compileSmoothPath(worldPts, cornerR, 6);
      let rawLen = 0;
      for (let i = 0; i < seed.track.length - 1; i++) {
        rawLen += Math.max(
          0.5,
          distanceMeters(seed.track[i][0], seed.track[i][1], seed.track[i + 1][0], seed.track[i + 1][1])
        );
      }
      const totalLenM = smooth.totalLenM > 1 ? smooth.totalLenM : rawLen || 100;
      const effSpeed = Math.max(4, seed.speedMps);
      // Include a 22% dwell pause at the station/bay in the cycle duration
      const travelSec = totalLenM / effSpeed;
      const cycleSec = Math.max(45, travelSec * 1.32);
      // Official bus records keep their own provenance; everything else is a labelled simulation.
      const base: CorridorVehicleSeed = seed.anchorMs != null ? { ...seed } : { ...seed, source: "simulated" };
      this.compiled.push({ base, seed: base, liveAt: 0, smooth, totalLenM, cycleSec });
    }
  }

  /** The live feed failed or answered with no trains: covered lines fall back to simulation. */
  markLiveFeedDown(): void {
    this.liveFeedActive = false;
    for (const ct of this.compiled) {
      ct.seed = ct.base;
      ct.liveAt = 0;
    }
    this.liveCount = 0;
  }

  /**
   * Fuse real-time official rail feeds (SBB / TfL / MTA / Seoul / ODPT) onto the OSM corridor
   * of the same line. A live train only lands on a track of its own line (matched by lineCode,
   * covered lines only); trains with no matching corridor are not drawn rather than placed on
   * another line's track. Position along the track is estimated from the live ETA.
   */
  ingestLiveTrains(trains: readonly LiveRailRecord[], provider: string, stationNames: readonly string[] = []): number {
    if (this.compiled.length === 0) return 0;
    if (trains.length === 0) {
      // Keep the provider so the HUD can say why the feed is empty (e.g. "ODPT Tokyo (key pending)").
      this.liveProvider = provider;
      this.markLiveFeedDown();
      return 0;
    }
    const nowMs = Date.now();
    const nowSec = nowMs / 1000;
    this.liveFeedActive = true;
    // Case- and accent-insensitive compare, because the feed writes station names in their own
    // language ("서울" and "Seoul" both name this station).
    const norm = (v: string): string => v.trim().toLowerCase().replace(/\s+/g, " ");
    const stationKeys = stationNames.map(norm).filter(Boolean);
    const isTerminatingHere = (destination: string): boolean => {
      const d = norm(destination || "");
      if (!d) return false;
      return stationKeys.some((k) => d === k || d.includes(k) || k.includes(d));
    };
    // Which corridor is a surface one and which is below ground, from the bundled seeds: a live
    // Tube departure must not be put on a Eurostar approach, or it is drawn as a surface train.
    const levelByLine = new Map<string, number>();
    for (const ct of this.compiled) {
      const key = (ct.seed.lineCode || "").toLowerCase();
      if (key && !levelByLine.has(key)) levelByLine.set(key, ct.seed.level ?? 0);
    }
    const levelForLine = (lineCode: string): number | null => {
      const lc = (lineCode || "").toLowerCase();
      if (!lc) return null;
      if (levelByLine.has(lc)) return levelByLine.get(lc) ?? 0;
      for (const [key, level] of levelByLine) {
        if (key.includes(lc) || lc.includes(key)) return level;
      }
      return null;
    };
    const fitsLevel = (trackIdx: number, live: LiveRailRecord): boolean => {
      const seedLevel = this.compiled[trackIdx].seed.level ?? 0;
      const liveLevel = levelForLine(live.lineCode);
      // An unmapped operator is urban rail in every corridor scene, so it belongs below ground.
      const wantBelow = liveLevel == null ? true : liveLevel < 0;
      return wantBelow === seedLevel < 0;
    };
    const usedTracks = new Set<number>();
    const assignedTrains = new Set<number>();

    const applyLive = (trackIdx: number, live: LiveRailRecord, snapPhase: boolean): void => {
      const ct = this.compiled[trackIdx];
      let nextPhase = ct.seed.phaseOffset;
      if (snapPhase) {
        const stopR = Math.max(0.15, Math.min(0.85, ct.base.stopRatio || 0.45));
        const dwellFrac = 0.22;
        const stopStart = stopR * (1 - dwellFrac);
        const targetPhase =
          live.etaSec <= 45
            ? stopStart + dwellFrac * 0.35
            : Math.max(0.03, stopStart * (1 - Math.min(0.92, live.etaSec / 360)));
        nextPhase = (((targetPhase - nowSec / ct.cycleSec) % 1) + 1) % 1;
      }
      ct.seed = {
        ...ct.base,
        id: live.id,
        name: live.name,
        nameKo: live.name,
        trainNumber: undefined,
        platform: live.platform || ct.base.platform,
        nextStation: live.destination || ct.base.nextStation,
        nextStationKo: live.destination || ct.base.nextStationKo,
        source: live.source === "official_timetable" ? "rail_timetable" : "gtfs_rt",
        provider: live.provider || provider,
        phaseOffset: nextPhase,
        // Direction from the feed itself. A record whose `destination` is this station is arriving
        // here, so its map tag must not say "Boarding": an even-numbered KTX inbound to Seoul was
        // labelled "KTX 212 (via Daejeon -> Seoul) - Boarding" (2026-07 Seoul Station review). The
        // seeds carry no such field (sample-trains.json has none), so the live record supplies it.
        anchorKind: isTerminatingHere(live.destination) ? "arrival" : "departure",
      };
      ct.liveAt = nowMs;
      usedTracks.add(trackIdx);
    };

    // Pass 1: keep already-tracked live trains on their assigned tracks without phase jumps
    for (let ti = 0; ti < trains.length; ti++) {
      const live = trains[ti];
      const idx = this.compiled.findIndex(
        (ct, i) => !usedTracks.has(i) && ct.liveAt > 0 && ct.seed.id === live.id
      );
      if (idx >= 0) {
        applyLive(idx, live, false);
        assignedTrains.add(ti);
      }
    }

    // Pass 2: place new live trains on a free track of the same (covered) line
    for (let ti = 0; ti < trains.length; ti++) {
      if (assignedTrains.has(ti)) continue;
      const live = trains[ti];
      const lc = (live.lineCode || "").toLowerCase();
      if (!lc) continue;
      const idx = this.compiled.findIndex((ct, i) => {
        if (usedTracks.has(i) || !this.isCovered(ct.base)) return false;
        if (!fitsLevel(i, live)) return false;
        const seedLc = (ct.base.lineCode || "").toLowerCase();
        if (live.strictLine) return seedLc === lc;
        return seedLc === lc || seedLc.includes(lc) || lc.includes(seedLc);
      });
      if (idx >= 0) {
        applyLive(idx, live, true);
        assignedTrains.add(ti);
      }
    }

    // Pass 3: same operator family on another covered level (e.g. Metro-North "MNR Upper" feed
    // trains onto free "MNR Lower" tracks at Grand Central). Generic first words never match.
    // The level guard keeps a surface feed off underground tracks and vice versa.
    const family = (code: string): string => {
      const head = code.toLowerCase().split(/[\s-]+/)[0] ?? "";
      return head.length >= 3 && head !== "line" ? head : "";
    };
    for (let ti = 0; ti < trains.length; ti++) {
      if (assignedTrains.has(ti) || trains[ti].strictLine) continue;
      const fam = family(trains[ti].lineCode || "");
      if (!fam) continue;
      const idx = this.compiled.findIndex(
        (ct, i) =>
          !usedTracks.has(i) &&
          this.isCovered(ct.base) &&
          family(ct.base.lineCode || "") === fam &&
          fitsLevel(i, trains[ti])
      );
      if (idx >= 0) {
        applyLive(idx, trains[ti], true);
        assignedTrains.add(ti);
      }
    }

    // Pass 4: fill any remaining covered track so every visible corridor carries a real
    // departure, but never across the surface/underground boundary. This is what keeps Grand
    // Central (all tracks below ground) populated by an unmapped urban departure instead of
    // leaving the scene empty. An official timetable record stays on its own line only.
    for (let ti = 0; ti < trains.length; ti++) {
      if (assignedTrains.has(ti) || trains[ti].strictLine) continue;
      const idx = this.compiled.findIndex(
        (ct, i) => !usedTracks.has(i) && this.isCovered(ct.base) && fitsLevel(i, trains[ti])
      );
      if (idx < 0) break;
      applyLive(idx, trains[ti], true);
      assignedTrains.add(ti);
    }

    // Tracks whose live train left the board return to their own (hidden while covered) state.
    for (let i = 0; i < this.compiled.length; i++) {
      const ct = this.compiled[i];
      if (!usedTracks.has(i) && ct.liveAt > 0 && nowMs - ct.liveAt > LIVE_TRACK_TTL_MS) {
        ct.seed = ct.base;
        ct.liveAt = 0;
      }
    }

    this.liveCount = this.compiled.filter((ct) => ct.liveAt > 0).length;
    this.liveProvider = provider;
    return this.liveCount;
  }

  /**
   * Replace the scene's vehicles with official bus records (TAGO / ODPT / GTFS-JP).
   * templates are the scene's OSM bus corridors, reused as paths for records without geometry.
   * Returns the number of records that came from a realtime feed.
   */
  setLiveBuses(
    records: readonly LiveBusRecord[],
    templates: readonly CorridorVehicleSeed[],
    provider: string
  ): number {
    this.setSeeds(busRecordsToSeeds(records, templates));
    this.busFeedActive = true;
    this.liveCount = this.compiled.filter((ct) => ct.base.source === "bus_live").length;
    this.liveProvider = provider;
    return this.liveCount;
  }

  getById(id: string | null): RenderedCorridorVehicle | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  private sampleAtDistance(
    ct: CompiledTrack,
    distM: number
  ): { x: number; y: number; lon: number; lat: number; heading: number } {
    const span = ct.base.domain === "rail" ? 18 : 10;
    const s = sampleSmoothPath(ct.smooth, distM, span);
    const geo = this.projection.worldToLonLat(s.x, s.y);
    return { x: s.x, y: s.y, lon: geo.lon, lat: geo.lat, heading: s.headingDeg };
  }

  update(timeEngine: TimeEngine): RenderedCorridorVehicle[] {
    // Use real wall-clock epoch in live mode, or scaled replay timeline in 6h timelapse
    const clockSec =
      timeEngine.mode === "live"
        ? Date.now() / 1000
        : timeEngine.replayProgress * 6 * 3600;

    const out: RenderedCorridorVehicle[] = [];
    this.byId.clear();
    const liveMode = timeEngine.mode === "live";
    let simulated = 0;

    for (const ct of this.compiled) {
      if (liveMode && ct.base.anchorMs != null) {
        // Official bus record (TAGO / ODPT / GTFS-JP): placed from real time around its terminal event.
        const seed = ct.base;
        const prog = anchoredProgress({
          nowMs: Date.now(),
          atMs: seed.anchorMs ?? 0,
          kind: seed.anchorKind ?? "departure",
          stopRatio: seed.stopRatio,
          totalLenM: ct.totalLenM,
          speedMps: seed.speedMps,
          boardMs: seed.boardMs ?? 0,
          unloadMs: seed.unloadMs ?? 0,
        });
        if (!prog.visible) continue;
        // Never allow live ETA delay refreshes to make a visible bus reverse backwards down the corridor
        const prevBusFrac = this.busMaxFracById.get(seed.id) ?? 0;
        const monoFrac = Math.max(prevBusFrac, prog.frac);
        this.busMaxFracById.set(seed.id, monoFrac);
        const head = this.sampleAtDistance(ct, monoFrac * ct.totalLenM);
        const item: RenderedCorridorVehicle = {
          ...seed,
          x: head.x,
          y: head.y,
          lon: head.lon,
          lat: head.lat,
          heading: head.heading,
          speedKmh: Math.round(seed.speedMps * 3.6 * prog.speedFactor),
          status: prog.status,
          carSegments: [{ x: head.x, y: head.y, headingDeg: head.heading }],
        };
        out.push(item);
        this.byId.set(item.id, item);
        continue;
      }
      const showLive = liveMode && ct.liveAt > 0;
      // A covered line with a working feed shows live trains only: never pad it with simulation.
      if (liveMode && !showLive && this.liveFeedActive && this.isCovered(ct.base)) continue;
      const seed = showLive ? ct.seed : ct.base;
      if (!showLive) simulated++;
      const { totalLenM, cycleSec } = ct;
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
        // True C1-continuous smooth braking into station/bay (zero speed jump at braking onset)
        const prof = trapezoidalApproachProfile(u, 0.30);
        trackFrac = prof.pos * stopR;
        speedFactor = prof.speedFactor;
        status = u > 0.65 ? "approaching" : "running";
      } else if (rawPhase <= stopEnd) {
        trackFrac = stopR;
        speedFactor = 0;
        status = "boarding";
      } else {
        const u = (rawPhase - stopEnd) / Math.max(0.01, 1 - stopEnd);
        // True C1-continuous smooth acceleration departing station/bay
        const prof = trapezoidalDepartProfile(u, 0.30);
        trackFrac = stopR + prof.pos * (1 - stopR);
        speedFactor = prof.speedFactor;
        status = "running";
      }

      const headDist = trackFrac * totalLenM;
      const head = this.sampleAtDistance(ct, headDist);

      const carSegments: ArticulatedSegment[] = [];
      if (seed.domain === "rail") {
        // Render 4..8 visual cars articulated cleanly along the track curve
        const visualCars = Math.max(4, Math.min(8, Math.round((seed.cars ?? 8) * 0.45)));
        // Car pitch must clear the car body, not undercut it. The baked models are 23.0 m (EMU),
        // 25.0 m (Shinkansen), 23.5 m (coach) and 18.7 m (KTX trailer) long, but this was a flat 20 m,
        // so each car's rear 3-5 m sat inside the car behind it and the consist drew as one continuous
        // bar - "adjacent cars are not separate shapes... anything train-like is one continuous bar,
        // with no gaps, couplings or breaks between cars" (Zurich review). 24.5 m plus a one-metre
        // coupling gap clears every family; visualCars is trimmed so the train does not grow longer
        // than its own cars allow.
        const carPitchM = 24.5;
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

    this.simulatedCount = simulated;
    this.renderList = out;
    return out;
  }
}
