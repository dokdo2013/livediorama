import type { GeoBBox, WorldBounds } from "../types/diorama";

/**
 * Local tangent-plane meter projection.
 * 1 world unit = 1 meter from scene origin (centerLon, centerLat).
 */
const EARTH_R = 6378137;
const DEG2RAD = Math.PI / 180;

export interface WorldPoint {
  x: number;
  y: number;
}

export interface LonLatPoint {
  lon: number;
  lat: number;
}

export class LocalProjection {
  readonly bbox: GeoBBox;
  readonly originLat: number;
  readonly originLon: number;
  readonly cosLat: number;
  readonly metersPerDegLat: number;
  readonly metersPerDegLon: number;
  readonly worldBounds: WorldBounds;

  constructor({ minLat, minLon, maxLat, maxLon }: GeoBBox) {
    this.bbox = { minLat, minLon, maxLat, maxLon };
    this.originLat = (minLat + maxLat) / 2;
    this.originLon = (minLon + maxLon) / 2;
    this.cosLat = Math.cos(this.originLat * DEG2RAD);
    this.metersPerDegLat = EARTH_R * DEG2RAD;
    this.metersPerDegLon = EARTH_R * DEG2RAD * this.cosLat;

    const sw = this.lonLatToWorld(minLon, minLat);
    const ne = this.lonLatToWorld(maxLon, maxLat);
    this.worldBounds = {
      minX: sw.x,
      maxX: ne.x,
      minY: ne.y,
      maxY: sw.y,
      width: ne.x - sw.x,
      height: sw.y - ne.y,
    };
  }

  lonLatToWorld(lon: number, lat: number): WorldPoint {
    return {
      x: (lon - this.originLon) * this.metersPerDegLon,
      y: -(lat - this.originLat) * this.metersPerDegLat,
    };
  }

  worldToLonLat(x: number, y: number): LonLatPoint {
    return {
      lon: this.originLon + x / this.metersPerDegLon,
      lat: this.originLat - y / this.metersPerDegLat,
    };
  }
}

export function distanceMeters(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const meanLat = ((lat1 + lat2) / 2) * DEG2RAD;
  const dx = (lon2 - lon1) * EARTH_R * DEG2RAD * Math.cos(meanLat);
  const dy = (lat2 - lat1) * EARTH_R * DEG2RAD;
  return Math.hypot(dx, dy);
}

export function bearingDegrees(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number | null {
  const meanLat = ((lat1 + lat2) / 2) * DEG2RAD;
  const dx = (lon2 - lon1) * Math.cos(meanLat);
  const dy = lat2 - lat1;
  if (Math.abs(dx) < 1e-10 && Math.abs(dy) < 1e-10) return null;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}
