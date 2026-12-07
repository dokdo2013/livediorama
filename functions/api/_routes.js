/**
 * Free callsign → route lookup for live ADS-B aircraft (origin / destination airports only).
 *
 * Source: VRS standing data (https://github.com/vradarserver/standing-data, CC0-1.0), a
 * community-maintained callsign → airports table submitted by Virtual Radar Server users. adsb.lol
 * republishes it one route per file at https://vrs-standing-data.adsb.lol/routes/{AB}/{CALLSIGN}.json
 * (GitHub Pages, repo adsblol/vrs-standing-data, CC0-1.0, rebuilt hourly). Measured from the home
 * host 2026-12-07 10:5x KST, 24 nm around each airport: JFK 82 of 89 airline callsigns found (75
 * plausible), ICN 20/21 (20), HND 26/26 (26), DXB 9/9 (8), SFO 28/38 (19).
 *
 * Candidates rejected on 2026-12-07:
 *   - adsb.lol POST /api/0/routeset (the API wrapper of the same table with a `plausible` flag):
 *     answers HTTP 201 with an empty body for every input, valid or not, so it cannot be used now.
 *   - adsbdb.com /v0/callsign: its route data "may not be copied, published, or incorporated into
 *     other databases without the explicit permission of David J Taylor" (adsbdb README).
 *   - hexdb.io /api/v1/route/icao: most hits are years old (updatetime 2018-2019) and it returns 403
 *     without a User-Agent.
 *
 * Because the table is community data that is not tied to today's schedule (airlines reuse flight
 * numbers, multi-leg rows), every route is checked against the aircraft's live position before it
 * is shown (pickPlausibleLeg). The card labels the source as a community route database.
 *
 * Cost: $0. Load: one cached GET per new callsign, at most ROUTE_FETCHES_PER_REQUEST per poll,
 * positive results kept ROUTE_TTL_SEC, "unknown callsign" ROUTE_NEGATIVE_TTL_SEC.
 */

export const ROUTE_DB_BASE = "https://vrs-standing-data.adsb.lol/routes";
export const ROUTE_DB_SOURCE = "vrs-standing-data";
export const ROUTE_TTL_SEC = 12 * 3600;
export const ROUTE_NEGATIVE_TTL_SEC = 6 * 3600;
export const ROUTE_ERROR_TTL_SEC = 600;
export const ROUTE_FETCHES_PER_REQUEST = 24;
export const ROUTE_TIMEOUT_MS = 3500;
export const ROUTE_MAX_ENTRIES = 600;
/** A leg is plausible when the aircraft is within max(this, PLAUSIBLE_LEG_FRACTION × leg length). */
export const PLAUSIBLE_MIN_KM = 80;
export const PLAUSIBLE_LEG_FRACTION = 0.1;
/** Climb / descent rate (fpm) that tells departure from arrival near an airport. */
export const DIRECTION_VRATE_FPM = 700;
export const NEAR_AIRPORT_KM = 60;

const EARTH_KM = 6371.0088;
const AIRLINE_RE = /^[A-Z]{3}[0-9]{1,4}[A-Z]{0,2}$/;
const ICAO_RE = /^[A-Z0-9]{4}$/;

/* ------------------------------- pure helpers ------------------------------- */

export function routeDbUrl(callsign) {
  const cs = String(callsign || "").toUpperCase();
  return `${ROUTE_DB_BASE}/${encodeURIComponent(cs.slice(0, 2))}/${encodeURIComponent(cs)}.json`;
}

export function isRouteDbCallsign(callsign) {
  return AIRLINE_RE.test(String(callsign || "").toUpperCase());
}

function str(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

/**
 * Parses one route file into { airports: [{ icao, iata, city, name, lat, lon }] } (2+ airports in
 * flight order), or null when it is unusable.
 */
export function parseRouteDb(json) {
  if (!json || typeof json !== "object") return null;
  const list = Array.isArray(json._airports) ? json._airports : [];
  const airports = [];
  for (const a of list) {
    if (!a || typeof a !== "object") return null;
    const icao = str(a.icao);
    const lat = Number(a.lat);
    const lon = Number(a.lon);
    if (!icao || !ICAO_RE.test(icao) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    airports.push({ icao, iata: str(a.iata), city: str(a.location), name: str(a.name), lat, lon });
  }
  const codes = String(json.airport_codes || "").split("-").filter(Boolean);
  if (airports.length < 2) return null;
  // _airports must be the expanded airport_codes in order (an unknown code would shift the legs)
  if (codes.length !== airports.length || codes.some((c, i) => c !== airports[i].icao)) return null;
  return { airports };
}

const rad = (d) => (d * Math.PI) / 180;

export function haversineKm(lat1, lon1, lat2, lon2) {
  const dp = rad(lat2 - lat1);
  const dl = rad(lon2 - lon1);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Distance (km) from a point to the great-circle segment A→B (endpoint distance past either end). */
export function segmentDistanceKm(lat, lon, a, b) {
  const d13 = haversineKm(a.lat, a.lon, lat, lon) / EARTH_KM;
  const d12 = haversineKm(a.lat, a.lon, b.lat, b.lon) / EARTH_KM;
  const toB = haversineKm(b.lat, b.lon, lat, lon);
  if (d12 < 1e-9) return d13 * EARTH_KM;
  const t13 = rad(bearingDeg(a.lat, a.lon, lat, lon));
  const t12 = rad(bearingDeg(a.lat, a.lon, b.lat, b.lon));
  const xt = Math.asin(Math.max(-1, Math.min(1, Math.sin(d13) * Math.sin(t13 - t12))));
  const at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.max(1e-12, Math.cos(xt)))));
  if (Math.cos(t13 - t12) < 0 || at > d12) return Math.min(d13 * EARTH_KM, toB);
  return Math.abs(xt) * EARTH_KM;
}

function angleDiff(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/**
 * Whether the aircraft's motion fits flying origin → destination:
 *   - airborne and climbing / descending near one end: climbing must be near the origin and
 *     descending near the destination;
 *   - airborne away from both ends: the track must point roughly at the destination.
 * Aircraft on the ground or level near an airport give no direction (true).
 */
export function directionFits(ac, origin, destination) {
  if (!ac || ac.onGround) return true;
  const lat = Number(ac.lat);
  const lon = Number(ac.lon);
  const dOrigin = haversineKm(lat, lon, origin.lat, origin.lon);
  const dDest = haversineKm(lat, lon, destination.lat, destination.lon);
  const vr = Number(ac.verticalRateFpm) || 0;
  if (dOrigin <= NEAR_AIRPORT_KM || dDest <= NEAR_AIRPORT_KM) {
    const nearOrigin = dOrigin <= dDest;
    if (vr >= DIRECTION_VRATE_FPM && !nearOrigin) return false;
    if (vr <= -DIRECTION_VRATE_FPM && nearOrigin) return false;
    return true;
  }
  const track = Number(ac.heading);
  if (!Number.isFinite(track) || !(Number(ac.speedKt) > 50)) return true;
  return angleDiff(track, bearingDeg(lat, lon, destination.lat, destination.lon)) < 100;
}

/**
 * Picks the one leg of a route entry that fits the live aircraft, or explains why none does.
 * Returns { leg: { origin, destination } | null, reason: "ok" | "far" | "direction" | "ambiguous" }.
 */
export function pickPlausibleLeg(entry, ac) {
  const aps = entry && Array.isArray(entry.airports) ? entry.airports : [];
  const lat = Number(ac?.lat);
  const lon = Number(ac?.lon);
  if (aps.length < 2 || !Number.isFinite(lat) || !Number.isFinite(lon)) return { leg: null, reason: "far" };
  const near = [];
  for (let i = 0; i + 1 < aps.length; i++) {
    const origin = aps[i];
    const destination = aps[i + 1];
    if (origin.icao === destination.icao) continue;
    const len = haversineKm(origin.lat, origin.lon, destination.lat, destination.lon);
    const dist = segmentDistanceKm(lat, lon, origin, destination);
    if (dist <= Math.max(PLAUSIBLE_MIN_KM, PLAUSIBLE_LEG_FRACTION * len)) near.push({ origin, destination, dist });
  }
  if (near.length === 0) return { leg: null, reason: "far" };
  const fit = near.filter((l) => directionFits(ac, l.origin, l.destination));
  if (fit.length === 0) return { leg: null, reason: "direction" };
  fit.sort((x, y) => x.dist - y.dist);
  if (fit.length > 1) {
    const [a, b] = fit;
    const sameLeg = a.origin.icao === b.origin.icao && a.destination.icao === b.destination.icao;
    if (!sameLeg && !(b.dist >= 2 * a.dist && b.dist - a.dist >= 30)) return { leg: null, reason: "ambiguous" };
  }
  return { leg: { origin: fit[0].origin, destination: fit[0].destination }, reason: "ok" };
}

function publicAirport(a) {
  if (!a) return null;
  return { icao: a.icao, iata: a.iata ?? null, city: a.city ?? null, name: a.name ?? null, timezone: null };
}

/** Public `route` object (same schema as the FlightAware one) for a route-database leg. */
export function routeFromDbLeg(leg) {
  return {
    origin: publicAirport(leg.origin),
    destination: publicAirport(leg.destination),
    terminalOrigin: null,
    gateOrigin: null,
    terminalDestination: null,
    gateDestination: null,
    status: null,
    registration: null,
    aircraftType: null,
    scheduledOut: null,
    estimatedOut: null,
    actualOut: null,
    scheduledIn: null,
    estimatedIn: null,
    actualIn: null,
    flightNumber: null,
    operator: null,
    cancelled: false,
    diverted: false,
    routeSource: ROUTE_DB_SOURCE,
  };
}

/**
 * Merges the route-database legs with the FlightAware routes already on `aircraft[i].route`.
 * FlightAware wins (gates, times, status) and is tagged routeSource "flightaware"; a FlightAware
 * route without airports borrows them from the database leg. Returns the counters.
 */
export function mergeRoutes(aircraft, dbLegs) {
  const counts = { routeMatched: 0, faMatched: 0, dbMatched: 0 };
  for (const a of aircraft || []) {
    const leg = dbLegs ? dbLegs.get(a.icao24 || a.id || a.callsign) : null;
    if (a.route) {
      counts.faMatched++;
      a.route.routeSource = "flightaware";
      if (leg && !a.route.origin && !a.route.destination) {
        a.route.origin = publicAirport(leg.origin);
        a.route.destination = publicAirport(leg.destination);
        a.route.routeSource = `flightaware+${ROUTE_DB_SOURCE}`;
      }
    } else if (leg) {
      a.route = routeFromDbLeg(leg);
      counts.dbMatched++;
    } else {
      a.route = null;
    }
    if (a.route && (a.route.origin || a.route.destination)) counts.routeMatched++;
  }
  return counts;
}

/** Drops expired entries and keeps the newest ROUTE_MAX_ENTRIES. entries: { CS: { e, x } } */
export function pruneEntries(entries, nowMs) {
  const live = Object.entries(entries || {}).filter(([, v]) => v && Number(v.x) > nowMs);
  live.sort((p, q) => q[1].x - p[1].x);
  return Object.fromEntries(live.slice(0, ROUTE_MAX_ENTRIES));
}

/* ------------------------- Workers-side fetch + cache ------------------------- */

const isolateEntries = new Map(); // callsign -> { e: entry|null, x: expiresAtMs }

function sceneKey(sceneId) {
  return `https://livediorama.internal/route-db-v1/${encodeURIComponent(sceneId)}`;
}

async function readSceneEntries(sceneId) {
  try {
    const hit = await caches.default.match(new Request(sceneKey(sceneId), { method: "GET" }));
    if (!hit) return {};
    const body = await hit.json();
    return body && typeof body.entries === "object" && body.entries ? body.entries : {};
  } catch {
    return {};
  }
}

function writeSceneEntries(context, sceneId, entries) {
  try {
    const res = new Response(JSON.stringify({ entries }), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${ROUTE_TTL_SEC}` },
    });
    const p = caches.default.put(new Request(sceneKey(sceneId), { method: "GET" }), res).catch(() => {});
    if (context && typeof context.waitUntil === "function") context.waitUntil(p);
  } catch {
    /* cache is best effort */
  }
}

async function fetchRouteEntry(callsign) {
  try {
    const res = await fetch(routeDbUrl(callsign), {
      headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
      signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS),
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (res.status === 404) return { status: "missing", entry: null };
    if (!res.ok) return { status: `http_${res.status}`, entry: null };
    const entry = parseRouteDb(await res.json());
    return entry ? { status: "found", entry } : { status: "unusable", entry: null };
  } catch (err) {
    return { status: String((err && err.name) || "error").slice(0, 40), entry: null };
  }
}

/**
 * Plausible database legs for the aircraft in view. Never throws.
 * Returns { legs: Map<aircraftId, { origin, destination }>, stats }.
 */
export async function resolveRouteDb(context, sceneId, aircraft, nowMs = Date.now()) {
  const legs = new Map();
  const stats = { source: ROUTE_DB_SOURCE, airline: 0, cached: 0, fetched: 0, unknown: 0, failed: 0, deferred: 0, plausible: 0, rejected: {} };
  try {
    const entries = pruneEntries(await readSceneEntries(sceneId), nowMs);
    let changed = false;
    const callsigns = [];
    const seen = new Set();
    for (const a of aircraft || []) {
      const cs = String(a.callsign || "").toUpperCase();
      if (!isRouteDbCallsign(cs) || seen.has(cs)) continue;
      seen.add(cs);
      callsigns.push(cs);
    }
    stats.airline = callsigns.length;
    const misses = [];
    for (const cs of callsigns) {
      const mem = isolateEntries.get(cs);
      if (mem && mem.x > nowMs) {
        if (!entries[cs]) {
          entries[cs] = mem;
          changed = true;
        }
        stats.cached++;
      } else if (entries[cs]) {
        isolateEntries.set(cs, entries[cs]);
        stats.cached++;
      } else misses.push(cs);
    }
    const todo = misses.slice(0, ROUTE_FETCHES_PER_REQUEST);
    stats.deferred = misses.length - todo.length;
    const results = await Promise.all(todo.map((cs) => fetchRouteEntry(cs)));
    todo.forEach((cs, i) => {
      const r = results[i];
      let ttl = ROUTE_ERROR_TTL_SEC;
      if (r.status === "found") {
        stats.fetched++;
        ttl = ROUTE_TTL_SEC;
      } else if (r.status === "missing" || r.status === "unusable") {
        stats.unknown++;
        ttl = ROUTE_NEGATIVE_TTL_SEC;
      } else {
        stats.failed++;
        stats.rejected[`fetch_${r.status}`] = (stats.rejected[`fetch_${r.status}`] || 0) + 1;
      }
      const v = { e: r.entry, x: nowMs + ttl * 1000 };
      entries[cs] = v;
      if (isolateEntries.size > 4000) isolateEntries.clear();
      isolateEntries.set(cs, v);
      changed = true;
    });
    if (changed) writeSceneEntries(context, sceneId, pruneEntries(entries, nowMs));

    for (const a of aircraft || []) {
      const cs = String(a.callsign || "").toUpperCase();
      const v = entries[cs] || isolateEntries.get(cs);
      if (!v || !v.e) continue;
      const pick = pickPlausibleLeg(v.e, a);
      if (pick.leg) {
        legs.set(a.icao24 || a.id || a.callsign, pick.leg);
        stats.plausible++;
      } else {
        stats.rejected[pick.reason] = (stats.rejected[pick.reason] || 0) + 1;
      }
    }
  } catch (err) {
    stats.error = String((err && err.name) || "error").slice(0, 40);
  }
  return { legs, stats };
}
