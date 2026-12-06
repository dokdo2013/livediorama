import { viewportApiFetch } from "./api-client";

export interface AircraftRecord {
  id: string;
  icao24: string;
  callsign: string;
  aircraftType: string;
  registration?: string;
  lon: number;
  lat: number;
  altitudeM: number;
  speedKt: number;
  speedMps: number;
  heading: number;
  verticalRateFpm: number;
  onGround: boolean;
  source: "adsb" | "schedule";
  route?: string;
  runway?: string;
}

export interface LiveFlightsPayload {
  recordedAt: string;
  sourcesOk?: string[];
  attribution: string;
  aircraft: AircraftRecord[];
}

export interface SampleFlightSeed {
  id: string;
  callsign: string;
  aircraftType: string;
  airline: string;
  route: string;
  runway: string;
  mode: "arrival" | "departure" | "taxi";
  phaseOffset: number;
  speedKt: number;
  /** [lon, lat, altitudeM] waypoints along real ICN runway/approach/taxiway */
  waypoints: [number, number, number][];
}

export interface SampleFlightsPayload {
  scene: string;
  domain: "aviation";
  recordedAt: string;
  attribution: string;
  flights: SampleFlightSeed[];
}

export async function fetchLiveFlights(sceneId: string): Promise<LiveFlightsPayload | null> {
  try {
    const res = await viewportApiFetch(`/api/flights?scene=${encodeURIComponent(sceneId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveFlightsPayload;
    if (!Array.isArray(data.aircraft)) return null;
    return data;
  } catch {
    return null;
  }
}
