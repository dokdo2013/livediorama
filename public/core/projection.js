/**
 * Local tangent-plane meter projection.
 * 1 world unit = 1 meter from scene origin (centerLon, centerLat).
 * Allows exact 1:1 scaling of real ship dimensions (length & beam in meters).
 */
const EARTH_R = 6378137;
const DEG2RAD = Math.PI / 180;

export class LocalProjection {
  constructor({ minLat, minLon, maxLat, maxLon }) {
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
      minY: ne.y, // screen Y grows downward (north is negative Y)
      maxY: sw.y,
      width: ne.x - sw.x,
      height: sw.y - ne.y,
    };
  }

  lonLatToWorld(lon, lat) {
    return {
      x: (lon - this.originLon) * this.metersPerDegLon,
      y: -(lat - this.originLat) * this.metersPerDegLat,
    };
  }

  worldToLonLat(x, y) {
    return {
      lon: this.originLon + x / this.metersPerDegLon,
      lat: this.originLat - y / this.metersPerDegLat,
    };
  }
}

export function distanceMeters(lon1, lat1, lon2, lat2) {
  const meanLat = ((lat1 + lat2) / 2) * DEG2RAD;
  const dx = (lon2 - lon1) * EARTH_R * DEG2RAD * Math.cos(meanLat);
  const dy = (lat2 - lat1) * EARTH_R * DEG2RAD;
  return Math.hypot(dx, dy);
}

export function bearingDegrees(lon1, lat1, lon2, lat2) {
  const meanLat = ((lat1 + lat2) / 2) * DEG2RAD;
  const dx = (lon2 - lon1) * Math.cos(meanLat);
  const dy = lat2 - lat1;
  if (Math.abs(dx) < 1e-10 && Math.abs(dy) < 1e-10) return null;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

export function lerpAngleDeg(a, b, t) {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}
