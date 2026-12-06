/**
 * Time-of-day traffic demand. Road traffic in the diorama is simulated, so its
 * volume follows a typical daily curve for the scene's local time instead of
 * staying constant: two weekday peaks, a quiet small-hours trough, a single
 * broad weekend hump. Freight follows a flatter curve (ports work at night),
 * and scheduled buses stop outside service hours.
 *
 * The curves are a stylised typical shape, not measurements. `live` lets a
 * future real-time feed scale the result without changing callers.
 */

export interface DemandProfile {
  /** Share of peak volume for each local hour, 0..23. */
  weekday: readonly number[];
  weekend: readonly number[];
  /** Freight (trucks, tankers) share of its own peak for each hour. */
  freight: readonly number[];
  /** Local hours when regular buses run [start, end); end may pass midnight (e.g. 24.5). */
  busHours: readonly [number, number];
  /** Share of buses that still run outside service hours (night buses). */
  nightBusShare: number;
}

export const URBAN_DEMAND: DemandProfile = {
  weekday: [0.16, 0.1, 0.07, 0.06, 0.08, 0.18, 0.45, 0.85, 1.0, 0.86, 0.74, 0.74, 0.76, 0.76, 0.78, 0.82, 0.9, 0.98, 1.0, 0.86, 0.68, 0.56, 0.42, 0.26],
  weekend: [0.22, 0.15, 0.1, 0.07, 0.07, 0.1, 0.18, 0.3, 0.45, 0.6, 0.72, 0.8, 0.84, 0.86, 0.86, 0.86, 0.84, 0.82, 0.76, 0.66, 0.56, 0.48, 0.4, 0.3],
  freight: [0.35, 0.3, 0.28, 0.3, 0.38, 0.52, 0.7, 0.85, 0.95, 1.0, 1.0, 0.98, 0.92, 0.98, 1.0, 0.98, 0.92, 0.82, 0.7, 0.6, 0.52, 0.46, 0.42, 0.38],
  busHours: [4.5, 24.5],
  nightBusShare: 0,
};

export interface TrafficDemand {
  /** Local solar hour (fractional) and whether it is a weekend day. */
  hour: number;
  weekend: boolean;
  /** 0..1 share of peak for private vehicles, freight, and buses in service. */
  cars: number;
  freight: number;
  buses: number;
}

/** Local time from longitude (solar time): close enough to the clock for a daily curve, and needs no timezone table. */
export function localSolarTime(epochMs: number, lonDeg: number): { hour: number; weekend: boolean } {
  const local = new Date(epochMs + (lonDeg / 15) * 3600_000);
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60 + local.getUTCSeconds() / 3600;
  const day = local.getUTCDay();
  return { hour, weekend: day === 0 || day === 6 };
}

function sample(curve: readonly number[], hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h);
  const a = curve[i % 24] ?? 0.5;
  const b = curve[(i + 1) % 24] ?? a;
  return a + (b - a) * (h - i);
}

export function trafficDemand(epochMs: number, lonDeg: number, profile: DemandProfile = URBAN_DEMAND, live = 1): TrafficDemand {
  const { hour, weekend } = localSolarTime(epochMs, lonDeg);
  const cars = sample(weekend ? profile.weekend : profile.weekday, hour);
  const freight = sample(profile.freight, hour) * (weekend ? 0.6 : 1);
  const [start, end] = profile.busHours;
  const inService = (hour >= start && hour < end) || hour + 24 < end;
  // Fade service in and out over half an hour rather than switching.
  const edge = Math.min(Math.abs(hour - start), Math.abs(((hour + 24 - end) % 24)), Math.abs(hour - (end % 24)));
  const fade = Math.min(1, edge / 0.5);
  const service = inService ? profile.nightBusShare + (1 - profile.nightBusShare) * fade : profile.nightBusShare;
  const clamp = (v: number): number => Math.max(0, Math.min(1, v * live));
  return { hour, weekend, cars: clamp(cars), freight: clamp(freight), buses: clamp(cars * 0.4 + 0.6) * service };
}
