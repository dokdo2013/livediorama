import { bearingDegrees, distanceMeters, type LocalProjection } from "./projection";
import { berthCallToVessel, normalizeVesselName } from "../adapters/berth-schedule";
import {
  compileSmoothPath,
  sampleSmoothPath,
  shortestAngleDeltaDeg,
  stepHeadingTowards,
  worldHeadingDeg,
} from "./path-kinematics";
import type { TimeEngine } from "./time-engine";
import type {
  BerthCallRecord,
  RenderedVessel,
  SpottedVessel,
  VesselRecord,
} from "../types/diorama";

/** Highest AIS speed (knots) accepted inside a port scene; above this the previous value is kept. */
const AIS_SOG_CAP_KT = 30;

const KNOT_TO_MPS = 0.514444;

export interface SampledTrackPoint {
  lon: number;
  lat: number;
  heading: number;
  sog: number;
}

export function sampleTrackAt(
  track: readonly [number, number][] | undefined,
  t: number
): SampledTrackPoint | null {
  if (!Array.isArray(track) || track.length === 0) return null;
  if (track.length === 1) {
    return { lon: track[0][0], lat: track[0][1], heading: 0, sog: 0 };
  }

  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < track.length; i++) {
    const seg = distanceMeters(track[i - 1][0], track[i - 1][1], track[i][0], track[i][1]);
    total += Math.max(seg, 0.5);
    cum.push(total);
  }

  const clampedT = Math.max(0, Math.min(1, t));
  const targetD = clampedT * total;

  let idx = 0;
  while (idx < cum.length - 2 && cum[idx + 1] < targetD) {
    idx++;
  }
  const segLen = Math.max(0.0001, cum[idx + 1] - cum[idx]);
  const localT = Math.max(0, Math.min(1, (targetD - cum[idx]) / segLen));

  const a = track[idx];
  const b = track[idx + 1];
  const lon = a[0] + (b[0] - a[0]) * localT;
  const lat = a[1] + (b[1] - a[1]) * localT;
  // Compute C1-smooth local channel tangent in tangent-plane meters to prevent bow snaps at track vertices
  const refLat = lat;
  const cosLat = Math.max(0.15, Math.cos((refLat * Math.PI) / 180));
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;
  const worldTrack: [number, number][] = track.map(([lo, la]) => [
    (lo - track[0][0]) * mPerDegLon,
    -(la - track[0][1]) * mPerDegLat,
  ]);
  const smooth = compileSmoothPath(worldTrack, 42, 5);
  const sampled = sampleSmoothPath(smooth, clampedT * smooth.totalLenM, 36);
  const smoothLon = track[0][0] + sampled.x / mPerDegLon;
  const smoothLat = track[0][1] - sampled.y / mPerDegLat;
  const hdg = smooth.totalLenM > 5 ? sampled.headingDeg : (bearingDegrees(a[0], a[1], b[0], b[1]) ?? 0);

  const avgMps = total / (6 * 3600);
  const estKnots = Math.min(22, Math.max(0.8, (avgMps / KNOT_TO_MPS) * 2.4));

  return {
    lon: smooth.totalLenM > 5 ? smoothLon : lon,
    lat: smooth.totalLenM > 5 ? smoothLat : lat,
    heading: hdg,
    sog: total > 120 ? Math.round(estKnots * 10) / 10 : 0,
  };
}

interface LiveVesselState extends RenderedVessel {
  prevX?: number;
  prevY?: number;
  targetX: number;
  targetY: number;
  targetHeading: number;
  lastRawLon: number;
  lastRawLat: number;
  renderSpeedMps: number;
  alongErrorM: number;
  lastFreshMs: number;
  updatedAt: number;
}

interface ReplayVesselState extends VesselRecord {
  hasRealTrack: boolean;
  trackMeters: number;
  phaseOffset: number;
}

export class VesselStore {
  projection: LocalProjection;
  readonly liveVessels = new Map<string, LiveVesselState>();
  replayVessels: ReplayVesselState[] = [];
  berthVessels: VesselRecord[] = [];
  /**
   * Live mode only: when the live AIS feed is empty or failing, show the bundled recorded
   * snapshot (real AIS observations, labelled "recorded") instead of an empty harbour.
   * Never mixed with live vessels: it is ignored as soon as one live vessel is tracked.
   */
  recordedFallback = false;
  readonly spotted = new Map<string, SpottedVessel>();
  renderList: RenderedVessel[] = [];

  constructor(projection: LocalProjection) {
    this.projection = projection;
  }

  resetForScene(projection: LocalProjection): void {
    this.projection = projection;
    this.liveVessels.clear();
    this.replayVessels = [];
    this.berthVessels = [];
    this.recordedFallback = false;
    this.spotted.clear();
    this.renderList = [];
  }

  setBerthSchedule(calls: readonly BerthCallRecord[]): void {
    this.berthVessels = calls.map(berthCallToVessel);
    for (const v of this.berthVessels) {
      this.recordSpotted(v);
    }
  }

  setReplayDataset(vessels: readonly VesselRecord[]): void {
    this.replayVessels = vessels.map((v, index) => {
      const hasTrack = Array.isArray(v.track) && v.track.length >= 2;
      let trackMeters = 0;
      if (hasTrack && v.track) {
        for (let i = 1; i < v.track.length; i++) {
          trackMeters += distanceMeters(
            v.track[i - 1][0],
            v.track[i - 1][1],
            v.track[i][0],
            v.track[i][1]
          );
        }
      }
      return {
        ...v,
        // A bundled snapshot is a recording even when it was captured from a live feed.
        source: "replay" as const,
        hasRealTrack: hasTrack && trackMeters > 100,
        trackMeters,
        phaseOffset: (index * 0.137) % 1,
      };
    });
    // Recorded vessels join the collection only once they are actually shown (Timelapse or the
    // recorded fallback), so a live session never lists ships nobody observed live.
  }

  /** True when live mode should draw the recorded snapshot (no live vessel tracked). */
  showsRecordedFallback(): boolean {
    return this.recordedFallback && this.liveVessels.size === 0 && this.replayVessels.length > 0;
  }

  ingestLiveSnapshot(vessels: readonly VesselRecord[]): void {
    const now = Date.now();
    const seenIds = new Set<string>();

    for (const v of vessels) {
      seenIds.add(v.id);
      const existing = this.liveVessels.get(v.id);
      const pos = this.projection.lonLatToWorld(v.lon, v.lat);
      const heading = v.heading ?? v.cog ?? existing?.heading ?? 0;

      if (existing) {
        const rawMovedM = distanceMeters(existing.lastRawLon, existing.lastRawLat, v.lon, v.lat);
        const isStale = rawMovedM < 2.0;
        const distFromRender = Math.hypot(pos.x - existing.x, pos.y - existing.y);
        existing.prevX = existing.x;
        existing.prevY = existing.y;
        // AIS reports speeds that are physically impossible for a moored or harbour vessel: the
        // Rotterdam review caught "MSTX 7 - 26.7 kt" inside the inner port, three to five times what
        // the ships beside it showed. A decoded AIS speed can also spike from a bad position fix, so
        // the reported value is bounded before it reaches the label and the motion solver. 30 kt is
        // above every harbour craft that appears in these scenes and below open-water vessels, which
        // are not what these port scenes draw.
        const rawSog = v.sog ?? 0;
        existing.sog = rawSog > AIS_SOG_CAP_KT ? existing.sog : rawSog;
        existing.cog = v.cog ?? existing.cog;
        existing.destination = v.destination || existing.destination;
        existing.name = v.name || existing.name;
        existing.length = v.length || existing.length;
        existing.beam = v.beam || existing.beam;
        existing.shipType = v.shipType || existing.shipType;
        existing.navStatus = v.navStatus ?? existing.navStatus;
        existing.seen = v.seen || existing.seen;
        existing.source = v.source ?? "ais";
        existing.updatedAt = now;
        if (!isStale && distFromRender < 2500) {
          existing.lastFreshMs = now;
          existing.lastRawLon = v.lon;
          existing.lastRawLat = v.lat;
          const hRad = (existing.heading * Math.PI) / 180;
          const fx = Math.sin(hRad);
          const fy = -Math.cos(hRad);
          const along = (pos.x - existing.x) * fx + (pos.y - existing.y) * fy;
          existing.alongErrorM = along;
          if (along >= 0 || existing.sog < 0.8) {
            existing.targetX = pos.x;
            existing.targetY = pos.y;
          } else {
            // Delayed/decelerating AIS fix behind bow: never pull ship backwards; slow gently forward
            existing.targetX = existing.x;
            existing.targetY = existing.y;
          }
          if (existing.sog >= 0.8) {
            existing.targetHeading = heading;
          }
        } else if (distFromRender >= 2500) {
          existing.x = pos.x;
          existing.y = pos.y;
          existing.targetX = pos.x;
          existing.targetY = pos.y;
          existing.heading = heading;
          existing.targetHeading = heading;
          existing.lastRawLon = v.lon;
          existing.lastRawLat = v.lat;
          existing.lastFreshMs = now;
          existing.alongErrorM = 0;
        }
        if (v.track && v.track.length >= 2) {
          existing.track = v.track;
        }
      } else {
        this.liveVessels.set(v.id, {
          ...v,
          source: v.source ?? "ais",
          x: pos.x,
          y: pos.y,
          prevX: pos.x,
          prevY: pos.y,
          targetX: pos.x,
          targetY: pos.y,
          lastRawLon: v.lon,
          lastRawLat: v.lat,
          renderSpeedMps: Math.max(0, (v.sog ?? 0) * KNOT_TO_MPS),
          alongErrorM: 0,
          lastFreshMs: now,
          heading,
          targetHeading: heading,
          updatedAt: now,
          wake: [[pos.x, pos.y]],
        });
      }
      this.recordSpotted({ ...v, source: v.source ?? "ais" });
    }

    for (const [id, v] of this.liveVessels.entries()) {
      if (!seenIds.has(id) && now - v.updatedAt > 15 * 60 * 1000) {
        this.liveVessels.delete(id);
      }
    }
  }

  attachTrack(id: string, trackCoords: [number, number][]): void {
    const v = this.liveVessels.get(id);
    if (v && Array.isArray(trackCoords) && trackCoords.length >= 2) {
      v.track = trackCoords;
    }
  }

  recordSpotted(v: VesselRecord): void {
    const prev = this.spotted.get(v.id);
    this.spotted.set(v.id, {
      id: v.id,
      mmsi: v.mmsi,
      name: v.name || prev?.name || `VESSEL ${v.id}`,
      flag: v.flag || prev?.flag || "",
      shipType: v.shipType || prev?.shipType || 0,
      length: v.length || prev?.length || 0,
      beam: v.beam || prev?.beam || 0,
      destination: v.destination || prev?.destination || "",
      firstSeen: prev?.firstSeen ?? Date.now(),
      maxSog: Math.max(prev?.maxSog ?? 0, v.sog ?? 0),
      source: v.source ?? prev?.source,
      terminal: v.terminal ?? prev?.terminal,
      berth: v.berth ?? prev?.berth,
    });
  }

  update(dtSec: number, timeEngine: TimeEngine): RenderedVessel[] {
    const out: RenderedVessel[] = [];
    const aisNames = new Set<string>();

    if (timeEngine.mode === "live" && this.showsRecordedFallback()) {
      // Recorded snapshot, frozen where it was observed: no dead reckoning, no invented motion.
      for (const v of this.replayVessels) {
        if (!this.spotted.has(v.id)) this.recordSpotted(v);
        const pos = this.projection.lonLatToWorld(v.lon, v.lat);
        aisNames.add(normalizeVesselName(v.name));
        out.push({ ...v, x: pos.x, y: pos.y, heading: v.heading ?? v.cog ?? 0, sog: v.sog ?? 0, wake: [] });
      }
    } else if (timeEngine.mode === "live") {
      const now = Date.now();
      const clampedDt = Math.min(dtSec, 0.15);
      for (const [id, v] of this.liveVessels.entries()) {
        const ageMs = now - v.updatedAt;
        if (ageMs > 15 * 60 * 1000) {
          this.liveVessels.delete(id);
          continue;
        }
        const staleSec = Math.max(0, (now - v.lastFreshMs) / 1000);
        const coastDecay = staleSec <= 30 ? 1 : Math.exp(-(staleSec - 30) / 35);
        const nominalSpeed = v.sog > 0.5 && ageMs < 90 * 1000 ? v.sog * KNOT_TO_MPS * coastDecay : 0;

        if (nominalSpeed > 0.1) {
          const rad = ((v.cog ?? v.targetHeading ?? 0) * Math.PI) / 180;
          v.targetX += Math.sin(rad) * nominalSpeed * clampedDt;
          v.targetY -= Math.cos(rad) * nominalSpeed * clampedDt;
        }

        const rRad = (v.heading * Math.PI) / 180;
        const rFx = Math.sin(rRad);
        const rFy = -Math.cos(rRad);
        const dx = v.targetX - v.x;
        const dy = v.targetY - v.y;
        const along = dx * rFx + dy * rFy;

        let speedScale = 1.0;
        if (v.alongErrorM < -5) {
          speedScale = Math.max(0.2, Math.min(1.0, 1 + v.alongErrorM / 140));
          v.alongErrorM = Math.min(0, v.alongErrorM + nominalSpeed * (1 - speedScale) * clampedDt);
        } else if (along > 15) {
          speedScale = Math.min(1.3, 1 + (along - 15) / 220);
        } else if (along < -5) {
          speedScale = Math.max(0.2, 1 + along / 100);
        }

        const desiredSpeed = nominalSpeed < 0.25 ? 0 : nominalSpeed * speedScale;
        const speedEase = 1 - Math.exp(-clampedDt * 1.8);
        v.renderSpeedMps = Math.max(0, v.renderSpeedMps + (desiredSpeed - v.renderSpeedMps) * speedEase);

        let desiredHeading = v.targetHeading;
        if (v.renderSpeedMps >= 0.4 && along > 12 && Math.hypot(dx, dy) < 800) {
          const tRad = (v.targetHeading * Math.PI) / 180;
          const aimBearing = worldHeadingDeg(
            v.targetX + Math.sin(tRad) * 80 - v.x,
            v.targetY - Math.cos(tRad) * 80 - v.y
          );
          if (Math.abs(shortestAngleDeltaDeg(v.targetHeading, aimBearing)) <= 40) {
            desiredHeading = aimBearing;
          }
        }
        // Length-scaled bounded angular turn rate; hold moored/anchored vessels steady
        if (v.renderSpeedMps >= 0.35) {
          const maxTurnDegPerSec = Math.max(6, Math.min(24, 2200 / Math.max(30, v.length || 90)));
          v.heading = stepHeadingTowards(v.heading, desiredHeading, maxTurnDegPerSec * clampedDt);
        }

        // Strictly forward-only integration (ships NEVER reverse on delayed AIS fixes)
        const finalRad = (v.heading * Math.PI) / 180;
        v.x += Math.sin(finalRad) * v.renderSpeedMps * clampedDt;
        v.y -= Math.cos(finalRad) * v.renderSpeedMps * clampedDt;

        const geo = this.projection.worldToLonLat(v.x, v.y);
        v.lon = geo.lon;
        v.lat = geo.lat;

        const last = v.wake[v.wake.length - 1];
        if (!last || Math.hypot(v.x - last[0], v.y - last[1]) > 14) {
          v.wake.push([v.x, v.y]);
          if (v.wake.length > 26) v.wake.shift();
        }
        aisNames.add(normalizeVesselName(v.name));
        out.push(v);
      }
    } else {
      const progress = timeEngine.replayProgress;
      for (const v of this.replayVessels) {
        if (!this.spotted.has(v.id)) this.recordSpotted(v);
        let lon = v.lon;
        let lat = v.lat;
        let heading = v.heading ?? v.cog ?? 0;
        let sog = v.sog ?? 0;

        if (v.hasRealTrack && v.track) {
          const sampled = sampleTrackAt(v.track, progress);
          if (sampled) {
            lon = sampled.lon;
            lat = sampled.lat;
            heading = sampled.heading;
            sog = sampled.sog;
          }
        } else {
          const sway = Math.sin(progress * Math.PI * 24 + v.phaseOffset * 10) * 1.4;
          heading = (heading + sway + 360) % 360;
          sog = 0;
        }

        const pos = this.projection.lonLatToWorld(lon, lat);
        const wake: [number, number][] = [];
        if (v.hasRealTrack && v.track) {
          for (let k = 14; k >= 0; k--) {
            const tp = Math.max(0, progress - k * 0.008);
            const sp = sampleTrackAt(v.track, tp);
            if (sp) {
              const wp = this.projection.lonLatToWorld(sp.lon, sp.lat);
              wake.push([wp.x, wp.y]);
            }
          }
        }

        aisNames.add(normalizeVesselName(v.name));
        out.push({
          ...v,
          lon,
          lat,
          x: pos.x,
          y: pos.y,
          heading,
          sog,
          wake,
        });
      }
    }

    // Merge official terminal berth schedule vessels without duplicating AIS-tracked ships
    const nowPhase = Date.now() / 1000;
    for (let i = 0; i < this.berthVessels.length; i++) {
      const bv = this.berthVessels[i];
      if (aisNames.has(normalizeVesselName(bv.name))) {
        continue;
      }
      const pos = this.projection.lonLatToWorld(bv.lon, bv.lat);
      const gentleRoll = Math.sin(nowPhase * 0.6 + i * 1.1) * 0.4;
      out.push({
        ...bv,
        x: pos.x,
        y: pos.y,
        heading: ((bv.heading ?? 90) + gentleRoll + 360) % 360,
        sog: 0,
        wake: [],
      });
    }

    this.renderList = out;
    return out;
  }

  getById(id: string | null): RenderedVessel | null {
    if (!id) return null;
    return this.renderList.find((v) => v.id === id) ?? null;
  }
}
