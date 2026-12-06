import { bearingDegrees, distanceMeters, lerpAngleDeg } from "./projection.js";

const KNOT_TO_MPS = 0.514444;

/**
 * Interpolate a polyline track at normalized progress t in [0, 1].
 * Returns { lon, lat, heading, sog }.
 */
export function sampleTrackAt(track, t) {
  if (!Array.isArray(track) || track.length === 0) return null;
  if (track.length === 1) {
    return { lon: track[0][0], lat: track[0][1], heading: 0, sog: 0 };
  }

  // Compute cumulative arc length in meters so vessel speed feels natural along the track
  const cum = [0];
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
  const hdg = bearingDegrees(a[0], a[1], b[0], b[1]);

  // Estimate speed over the 6-hour track window (clamped to realistic maritime knots)
  const avgMps = total / (6 * 3600);
  const estKnots = Math.min(22, Math.max(0.8, avgMps / KNOT_TO_MPS * 2.4));

  return {
    lon,
    lat,
    heading: hdg ?? 0,
    sog: total > 120 ? Math.round(estKnots * 10) / 10 : 0,
  };
}

/**
 * Manages active vessels, smooth live dead-reckoning, replay track sampling,
 * wake trail buffers, and spotted vessel collection.
 */
export class VesselStore {
  constructor(projection) {
    this.projection = projection;
    this.liveVessels = new Map();
    this.replayVessels = [];
    this.spotted = new Map();
    this.renderList = [];
    this.onEvents = null;
  }

  setReplayDataset(vessels) {
    this.replayVessels = vessels.map((v, index) => {
      const hasTrack = Array.isArray(v.track) && v.track.length >= 2;
      // Compute total track distance to distinguish genuinely moving vessels
      let trackMeters = 0;
      if (hasTrack) {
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
        hasRealTrack: hasTrack && trackMeters > 100,
        trackMeters,
        phaseOffset: (index * 0.137) % 1,
        wake: [],
      };
    });
    for (const v of this.replayVessels) {
      this.recordSpotted(v);
    }
  }

  ingestLiveSnapshot(vessels) {
    const now = Date.now();
    const seenIds = new Set();

    for (const v of vessels) {
      seenIds.add(v.id);
      const existing = this.liveVessels.get(v.id);
      const pos = this.projection.lonLatToWorld(v.lon, v.lat);
      const heading = v.heading ?? v.cog ?? existing?.heading ?? 0;

      if (existing) {
        existing.prevX = existing.x;
        existing.prevY = existing.y;
        existing.lon = v.lon;
        existing.lat = v.lat;
        existing.targetX = pos.x;
        existing.targetY = pos.y;
        existing.targetHeading = heading;
        existing.sog = v.sog ?? 0;
        existing.cog = v.cog ?? existing.cog;
        existing.destination = v.destination || existing.destination;
        existing.name = v.name || existing.name;
        existing.length = v.length || existing.length;
        existing.beam = v.beam || existing.beam;
        existing.shipType = v.shipType || existing.shipType;
        existing.navStatus = v.navStatus ?? existing.navStatus;
        existing.seen = v.seen || existing.seen;
        existing.updatedAt = now;
        if (v.track && v.track.length >= 2) {
          existing.track = v.track;
        }
      } else {
        this.liveVessels.set(v.id, {
          ...v,
          x: pos.x,
          y: pos.y,
          targetX: pos.x,
          targetY: pos.y,
          heading,
          targetHeading: heading,
          updatedAt: now,
          wake: [[pos.x, pos.y]],
        });
      }
      this.recordSpotted(v);
    }

    // Remove stale vessels no longer in bounding box after 15 minutes
    for (const [id, v] of this.liveVessels.entries()) {
      if (!seenIds.has(id) && now - v.updatedAt > 15 * 60 * 1000) {
        this.liveVessels.delete(id);
      }
    }
  }

  attachTrack(id, trackCoords) {
    const v = this.liveVessels.get(id);
    if (v && Array.isArray(trackCoords) && trackCoords.length >= 2) {
      v.track = trackCoords;
    }
  }

  recordSpotted(v) {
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
      firstSeen: prev?.firstSeen || Date.now(),
      maxSog: Math.max(prev?.maxSog || 0, v.sog || 0),
    });
  }

  update(dtSec, timeEngine) {
    const out = [];

    if (timeEngine.mode === "live") {
      const now = Date.now();
      const ease = 1 - Math.exp(-Math.min(dtSec, 0.1) * 3.0);
      for (const [id, v] of this.liveVessels.entries()) {
        const ageMs = now - (v.updatedAt || now);
        if (ageMs > 15 * 60 * 1000) {
          this.liveVessels.delete(id);
          continue;
        }
        // Bounded dead-reckoning (max 90s since last AIS fix)
        if (v.sog > 0.5 && ageMs < 90 * 1000) {
          const rad = ((v.cog ?? v.heading ?? 0) * Math.PI) / 180;
          const stepMeters = v.sog * KNOT_TO_MPS * dtSec;
          v.targetX += Math.sin(rad) * stepMeters;
          v.targetY -= Math.cos(rad) * stepMeters;
        }
        v.x += (v.targetX - v.x) * ease;
        v.y += (v.targetY - v.y) * ease;
        v.heading = lerpAngleDeg(v.heading, v.targetHeading, ease);
        const geo = this.projection.worldToLonLat(v.x, v.y);
        v.lon = geo.lon;
        v.lat = geo.lat;

        const last = v.wake[v.wake.length - 1];
        if (!last || Math.hypot(v.x - last[0], v.y - last[1]) > 14) {
          v.wake.push([v.x, v.y]);
          if (v.wake.length > 26) v.wake.shift();
        }
        out.push(v);
      }
    } else {
      const progress = timeEngine.replayProgress;
      for (const v of this.replayVessels) {
        let lon = v.lon;
        let lat = v.lat;
        let heading = v.heading ?? v.cog ?? 0;
        let sog = v.sog ?? 0;

        if (v.hasRealTrack) {
          // Sample real recorded 6h track smoothly across progress
          const sampled = sampleTrackAt(v.track, progress);
          if (sampled) {
            lon = sampled.lon;
            lat = sampled.lat;
            heading = sampled.heading;
            sog = sampled.sog;
          }
        } else {
          // Stationary / moored vessel: subtle gentle harbor bobbing
          const sway = Math.sin(progress * Math.PI * 24 + v.phaseOffset * 10) * 1.4;
          heading = (heading + sway + 360) % 360;
          sog = 0;
        }

        const pos = this.projection.lonLatToWorld(lon, lat);
        // Build wake tail directly from past portion of real track
        const wake = [];
        if (v.hasRealTrack) {
          for (let k = 14; k >= 0; k--) {
            const tp = Math.max(0, progress - k * 0.008);
            const sp = sampleTrackAt(v.track, tp);
            if (sp) {
              const wp = this.projection.lonLatToWorld(sp.lon, sp.lat);
              wake.push([wp.x, wp.y]);
            }
          }
        }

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

    this.renderList = out;
    return out;
  }

  getById(id) {
    return this.renderList.find((v) => v.id === id) || null;
  }
}
