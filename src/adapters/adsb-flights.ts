import { viewportApiFetch } from "./api-client";

/** Airport reference from FlightAware AeroAPI or the route database (missing values are null). */
export interface FlightAirportInfo {
  icao: string | null;
  iata: string | null;
  city: string | null;
  name: string | null;
  /** IANA time zone (e.g. "Asia/Seoul") used to show local gate times */
  timezone?: string | null;
}

/**
 * Route context attached by /api/flights: origin/destination from FlightAware AeroAPI or, failing
 * that, the community VRS standing-data route table (then every gate/time/status field is null).
 */
export interface FlightRouteInfo {
  origin: FlightAirportInfo | null;
  destination: FlightAirportInfo | null;
  terminalOrigin: string | null;
  gateOrigin: string | null;
  terminalDestination: string | null;
  gateDestination: string | null;
  status: string | null;
  registration: string | null;
  aircraftType: string | null;
  scheduledOut: string | null;
  estimatedOut: string | null;
  actualOut: string | null;
  scheduledIn: string | null;
  estimatedIn: string | null;
  actualIn: string | null;
  /** IATA flight number (ident_iata), e.g. "KE81" */
  flightNumber: string | null;
  operator: string | null;
  cancelled?: boolean;
  diverted?: boolean;
  /**
   * Where the route came from: "flightaware", "flightaware+vrs-standing-data" (FlightAware times,
   * airports from the route table) or "vrs-standing-data" (community route table, airports only).
   */
  routeSource?: string | null;
}

export interface FlightEnrichmentSummary {
  provider: string;
  /** FlightAware matches (kept for older clients; same as faMatched) */
  matched: number;
  total: number;
  /** Aircraft with an origin or destination from any source */
  routeMatched?: number;
  /** Aircraft with FlightAware gates/times/status */
  faMatched?: number;
  routeSources?: Record<string, number>;
  routeDb?: {
    source: string;
    airline: number;
    cached: number;
    fetched: number;
    unknown: number;
    failed: number;
    deferred: number;
    plausible: number;
    rejected: Record<string, number>;
    error?: string;
  } | null;
  /** Key-free diagnostics (server side, 2026-12-07) */
  error?: string;
  airline?: number;
  boardSize?: number;
  boardAgeSec?: number | null;
  boardStatus?: string;
  boardRefresh?: string | null;
  lookups?: {
    cached: number;
    live: number;
    failed: number;
    deferred: number;
    usedToday?: number;
    allowance?: number;
    errors: Record<string, number>;
  } | null;
}

export interface AircraftRecord {
  id: string;
  icao24: string;
  callsign: string;
  aircraftType: string;
  registration?: string | null;
  lon: number;
  lat: number;
  altitudeM: number;
  speedKt: number;
  speedMps: number;
  heading: number;
  verticalRateFpm: number;
  onGround: boolean;
  /** "adsb" = live position; "schedule_taxi" = OSM taxiway path from real out/on times; "simulated" = fallback/replay. */
  source: "adsb" | "schedule_taxi" | "simulated";
  /** Route context for live aircraft (null when unmatched); see FlightRouteInfo.routeSource */
  route?: FlightRouteInfo | null;
  /** Simulated movement kind (runway pattern fallback only) */
  simMode?: "arrival" | "departure" | "taxi";
  runway?: string;
}

/**
 * One airframe the cached FlightAware board shows parked at a gate. Mirrors the
 * server schema in functions/api/_gateboard.js exactly: every leg field is
 * nullable because the board's route table does not always carry it.
 */
export interface GateboardAircraft {
  ident: string;
  iata: string | null;
  operator: string | null;
  registration: string | null;
  aircraftType: string | null;
  terminal: string | null;
  gate: string;
  since: string;
  until: string;
  status: string | null;
  source?: string | null;
}

export interface GateboardTaxiFlight {
  ident: string;
  iata: string | null;
  operator: string | null;
  registration: string | null;
  aircraftType: string | null;
  terminal: string | null;
  gate: string;
  direction: "outbound" | "inbound";
  since: string;
  until: string;
  status: string | null;
  source?: string | null;
}

/** `gateboard` on /api/flights: cached board occupancy & active taxiing legs, never an extra API request. */
export interface Gateboard {
  airport: string;
  /** "flightaware" | "incheon" | "flightaware+incheon" | "none" */
  source: string;
  boardAgeSec?: number;
  parked: GateboardAircraft[];
  /** Flights actively taxiing between gate and runway (derived from real out/on times). */
  taxiing?: GateboardTaxiFlight[];
  /** Parked legs before the per-airframe and per-gate dedupe. */
  matches?: number;
}

export interface LiveFlightsPayload {
  gateboard?: Gateboard | null;
  recordedAt: string;
  sourcesOk?: string[];
  sourcesErr?: Record<string, string>;
  relayAgeSec?: number | null;
  attribution: string;
  enrichment?: FlightEnrichmentSummary | null;
  aircraft: AircraftRecord[];
}

/**
 * A simulated runway-pattern movement. It carries no callsign, airline, route or ICAO24 on
 * purpose: those would be invented identifiers (docs/data-provenance.md).
 */
export interface SampleFlightSeed {
  id: string;
  /** Typical airframe for this runway pattern, used only to pick the 3D model. */
  aircraftType: string;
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

/**
 * Label-safe ADS-B callsign. The six-bit identification alphabet decodes 0 as
 * "@", so an unset flight ID arrives as "@@@@@@@@" (drawn as a row of circled
 * glyphs at Incheon). Feeds are cleaned server-side too; edge-cached or relayed
 * payloads pass through here. Falls back to the registration, then the hex.
 */
export function cleanCallsign(callsign: string | null | undefined, registration?: string | null, icao24?: string): string {
  const cs = String(callsign ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cs) return cs;
  const reg = String(registration ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/^-+|-+$/g, "");
  return reg || String(icao24 ?? "").toUpperCase();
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
