/**
 * Low-precision solar position (good to about a degree), enough to point
 * model shadows the way real ones fall at the scene's place and time.
 */

const RAD = Math.PI / 180;

export interface SunPosition {
  /** Degrees above the horizon (negative at night). */
  elevationDeg: number;
  /** Compass bearing of the sun, degrees clockwise from north. */
  azimuthDeg: number;
}

export function sunPosition(epochMs: number, latDeg: number, lonDeg: number): SunPosition {
  const n = epochMs / 86400000 - 10957.5;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const lambda = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmstHours = 18.697374558 + 24.06570982441908 * n;
  const h = (gmstHours * 15 + lonDeg) * RAD - ra;
  const lat = latDeg * RAD;
  const elevation = Math.asin(
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h)
  );
  const azimuth = Math.atan2(
    -Math.sin(h) * Math.cos(dec),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(h)
  );
  return { elevationDeg: elevation / RAD, azimuthDeg: ((azimuth / RAD) % 360 + 360) % 360 };
}

export interface ShadowCast {
  /** World offset (x east, y south) of a shadow per meter of object height. */
  dx: number;
  dy: number;
  /** 0..1 strength: full in daylight, faint at night. */
  strength: number;
}

/** Ground shadow direction and length for a sun position, quantized so bakes can be reused. */
export function shadowCast(sun: SunPosition): ShadowCast {
  const az = Math.round(sun.azimuthDeg / 4) * 4 * RAD;
  const day = sun.elevationDeg > 3;
  const elev = Math.max(day ? 14 : 40, Math.min(75, sun.elevationDeg));
  const len = Math.round((1 / Math.tan(elev * RAD)) * 8) / 8;
  // The sun below the horizon casts no ground shadow: keep the direction stable for the static
  // cache key, but draw nothing. Before this the faint night value (0.35) still left long sun
  // shadows under towers and buildings after dark.
  const lit = sun.elevationDeg > 0;
  // Toward the sun on the ground is (sin az, -cos az); the shadow falls the other way.
  return {
    dx: -Math.sin(az) * len,
    dy: Math.cos(az) * len,
    strength: lit ? Math.min(1, 0.45 + sun.elevationDeg / 40) : 0,
  };
}

/** A manually selected maritime night has no directional sunlight, even at local noon. */
export function maritimeSolarCast(cast: ShadowCast, manualNight: boolean): ShadowCast {
  return manualNight ? { dx: 0, dy: 0, strength: 0 } : cast;
}
