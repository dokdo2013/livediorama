/**
 * FlightAware AeroAPI (v4) hybrid enrichment for live ADS-B aircraft.
 *
 * Positions stay on the free 15 s ADS-B chain (adsb.fi → adsb.lol → OpenSky). AeroAPI only adds
 * schedule/route context (origin, destination, gates, terminals, times, registration, type):
 *   1. Airport board  GET /airports/{ICAO}/flights?max_pages=1   (one result set, cached BOARD_TTL_SEC)
 *   2. Per-callsign   GET /flights/{ident}?max_pages=1           (≤ LOOKUPS_PER_REQUEST per poll,
 *      positive cache LOOKUP_TTL_SEC, negative cache NEGATIVE_TTL_SEC, global daily cap)
 *
 * ---------------------------------------------------------------------------------------------
 * Budget (AeroAPI Standard tier: $100/month minimum, per-query fees counted against it).
 * Official per-query fees (https://www.flightaware.com/commercial/aeroapi/, checked 2026-12-07;
 * one result set = up to 15 records, max_pages=1 bills exactly one set):
 *   GET /airports/{id}/flights  $0.020 / result set
 *   GET /flights/{ident}        $0.005 / result set
 * Worst case: all 8 airport scenes open 24 h/day for a 31-day month (2,678,400 s).
 *   Boards:   8 airports × ceil(2,678,400 / 7,200 s) = 8 × 372 = 2,976 sets × $0.020 = $59.52
 *   Lookups:  190/day cap × 31 days                 = 5,890 sets × $0.005 = $29.45
 *   Total worst case                                                       = $88.97  (≤ $90 target)
 * Caveat: caches.default is per Cloudflare data centre. The arithmetic above holds per colo; a
 * strictly global ceiling needs a shared store (KV / Durable Object), which this project does not
 * bind yet. The per-colo daily cap below still prevents runaway spend in any single colo.
 * ---------------------------------------------------------------------------------------------
 */

export const AEROAPI_BASE = "https://aeroapi.flightaware.com/aeroapi";
export const BOARD_TTL_SEC = 7200;
export const BOARD_FAIL_TTL_SEC = 900;
export const LOOKUP_TTL_SEC = 7200;
export const NEGATIVE_TTL_SEC = 1800;
export const LOOKUPS_PER_REQUEST = 3;
export const DAILY_LOOKUP_CAP = 190;
export const FA_TIMEOUT_MS = 4000;

export const FA_PRICE_BOARD_USD = 0.02;
export const FA_PRICE_LOOKUP_USD = 0.005;

/** Worst-case monthly spend for the constants above (kept here so tests pin the budget). */
export function worstCaseMonthlyUsd(
  airports = 8,
  boardTtlSec = BOARD_TTL_SEC,
  dailyLookupCap = DAILY_LOOKUP_CAP,
  days = 31
) {
  const boards = airports * Math.ceil((days * 86400) / boardTtlSec);
  return Number((boards * FA_PRICE_BOARD_USD + dailyLookupCap * days * FA_PRICE_LOOKUP_USD).toFixed(2));
}

/* ------------------------------- pure helpers ------------------------------- */

export function normalizeIdent(value) {
  return String(value || "").replace(/\s+/g, "").toUpperCase();
}

export function normalizeRegistration(value) {
  return String(value || "").replace(/[\s-]+/g, "").toUpperCase();
}

/** Airline-style ICAO callsign (KAL081, BAW12A). GA registrations / hex placeholders are skipped. */
export function isAirlineCallsign(callsign) {
  return /^[A-Z]{3}[0-9]{1,4}[A-Z]{0,2}$/.test(normalizeIdent(callsign));
}

function str(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function airportRef(a) {
  if (!a || typeof a !== "object") return null;
  const icao = str(a.code_icao) ?? (str(a.code) && /^[A-Z]{4}$/.test(String(a.code)) ? str(a.code) : null);
  const iata = str(a.code_iata);
  const ref = {
    icao,
    iata,
    city: str(a.city),
    name: str(a.name),
    timezone: str(a.timezone),
  };
  if (!ref.icao && !ref.iata && !ref.name && !ref.city) return null;
  return ref;
}

/** Maps one AeroAPI BaseFlight object to the public `route` schema (missing values → null). */
export function normalizeFaFlight(f) {
  if (!f || typeof f !== "object") return null;
  return {
    origin: airportRef(f.origin),
    destination: airportRef(f.destination),
    terminalOrigin: str(f.terminal_origin),
    gateOrigin: str(f.gate_origin),
    terminalDestination: str(f.terminal_destination),
    gateDestination: str(f.gate_destination),
    status: str(f.status),
    registration: str(f.registration),
    aircraftType: str(f.aircraft_type),
    scheduledOut: str(f.scheduled_out),
    estimatedOut: str(f.estimated_out),
    actualOut: str(f.actual_out),
    scheduledIn: str(f.scheduled_in),
    estimatedIn: str(f.estimated_in),
    actualIn: str(f.actual_in),
    flightNumber: str(f.ident_iata),
    operator: str(f.operator_iata) ?? str(f.operator_icao) ?? str(f.operator),
    cancelled: Boolean(f.cancelled),
    diverted: Boolean(f.diverted),
    // matching keys (stripped from the public payload by publicRoute)
    _ident: normalizeIdent(f.ident_icao || f.ident || f.atc_ident),
    _atc: normalizeIdent(f.atc_ident),
    _reg: normalizeRegistration(f.registration),
    _actualOff: str(f.actual_off),
    _actualOn: str(f.actual_on),
    _estimatedOn: str(f.estimated_on),
    _scheduledOff: str(f.scheduled_off),
  };
}

export function publicRoute(r) {
  if (!r) return null;
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    if (!k.startsWith("_")) out[k] = v;
  }
  return out;
}

function ms(iso) {
  if (!iso) return NaN;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : NaN;
}

/**
 * Relevance of a flight leg to an aircraft seen right now (lower = better).
 * Airborne legs (off but not on) win, then legs whose gate/runway times are closest to now.
 */
export function legScore(r, nowMs) {
  if (!r) return Infinity;
  if (r.cancelled) return 1e15;
  const off = ms(r._actualOff) || ms(r.actualOut);
  const on = ms(r._actualOn) || ms(r.actualIn);
  if (Number.isFinite(off) && !Number.isFinite(on)) return 0; // en route
  const candidates = [
    r.actualIn, r.estimatedIn, r.scheduledIn, r._estimatedOn,
    r.actualOut, r.estimatedOut, r.scheduledOut, r._scheduledOff,
  ]
    .map(ms)
    .filter((t) => Number.isFinite(t));
  if (candidates.length === 0) return 1e14;
  let best = Infinity;
  for (const t of candidates) best = Math.min(best, Math.abs(t - nowMs));
  return 1 + best;
}

export function pickBestLeg(legs, nowMs = Date.now()) {
  let best = null;
  let bestScore = Infinity;
  for (const leg of legs || []) {
    const s = legScore(leg, nowMs);
    if (s < bestScore) {
      best = leg;
      bestScore = s;
    }
  }
  // Ignore legs more than 12 h away from now (stale or next-day schedules)
  if (best && bestScore > 12 * 3600 * 1000) return null;
  return best;
}

const BOARD_KEYS = ["arrivals", "departures", "scheduled_arrivals", "scheduled_departures"];

/** Flattens an /airports/{id}/flights response into normalized legs. */
export function normalizeAirportBoard(payload) {
  const legs = [];
  for (const key of BOARD_KEYS) {
    const list = Array.isArray(payload?.[key]) ? payload[key] : [];
    for (const f of list) {
      const r = normalizeFaFlight(f);
      if (r) legs.push(r);
    }
  }
  return legs;
}

/** Index legs by ICAO ident/ATC callsign and by registration. */
export function indexLegs(legs) {
  const byIdent = new Map();
  const byReg = new Map();
  const push = (map, k, v) => {
    if (!k) return;
    const list = map.get(k);
    if (list) list.push(v);
    else map.set(k, [v]);
  };
  for (const r of legs || []) {
    push(byIdent, r._ident, r);
    if (r._atc && r._atc !== r._ident) push(byIdent, r._atc, r);
    push(byReg, r._reg, r);
  }
  return { byIdent, byReg };
}

/** Finds the leg for one ADS-B aircraft: callsign first, then registration. */
export function matchAircraft(aircraft, index, nowMs = Date.now()) {
  if (!index) return null;
  const cs = normalizeIdent(aircraft?.callsign);
  if (cs && index.byIdent.has(cs)) {
    const leg = pickBestLeg(index.byIdent.get(cs), nowMs);
    if (leg) return leg;
  }
  const reg = normalizeRegistration(aircraft?.registration);
  if (reg && index.byReg.has(reg)) {
    return pickBestLeg(index.byReg.get(reg), nowMs);
  }
  return null;
}

/**
 * Attaches `route` to every aircraft (null when unmatched) and returns the matched count.
 * extraLegsByIdent: Map<ident, leg|null> from individual /flights/{ident} lookups.
 */
export function attachRoutes(aircraft, index, extraLegsByIdent, nowMs = Date.now()) {
  let matched = 0;
  for (const a of aircraft) {
    let leg = matchAircraft(a, index, nowMs);
    if (!leg && extraLegsByIdent) {
      const extra = extraLegsByIdent.get(normalizeIdent(a.callsign));
      if (extra) leg = extra;
    }
    a.route = leg ? publicRoute(leg) : null;
    if (leg) {
      matched++;
      if (!a.registration && leg.registration) a.registration = leg.registration;
    }
  }
  return matched;
}

/**
 * Callsigns worth an individual lookup: airline-style, not matched by the board,
 * nearest the field first (on ground / lowest altitude).
 */
export function lookupCandidates(aircraft, index, nowMs = Date.now()) {
  const seen = new Set();
  const list = [];
  for (const a of aircraft) {
    const cs = normalizeIdent(a.callsign);
    if (!isAirlineCallsign(cs) || seen.has(cs)) continue;
    if (matchAircraft(a, index, nowMs)) continue;
    seen.add(cs);
    list.push({ ident: cs, rank: a.onGround ? -1 : Number(a.altitudeM) || 0 });
  }
  list.sort((x, y) => x.rank - y.rank);
  return list.map((x) => x.ident);
}

/* ------------------------- Workers-side fetch + cache ------------------------- */

const isolateDaily = { day: "", count: 0 };

function utcDay(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

async function cacheGetJson(cache, url) {
  const hit = await cache.match(new Request(url, { method: "GET" }));
  if (!hit) return undefined;
  try {
    return await hit.json();
  } catch {
    return undefined;
  }
}

function cachePutJson(context, cache, url, value, ttlSec) {
  const res = new Response(JSON.stringify(value), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${ttlSec}`,
    },
  });
  const p = cache.put(new Request(url, { method: "GET" }), res);
  if (context && typeof context.waitUntil === "function") context.waitUntil(p);
  return p;
}

async function aeroGet(path, apiKey) {
  const res = await fetch(`${AEROAPI_BASE}${path}`, {
    headers: { "x-apikey": apiKey, Accept: "application/json; charset=UTF-8" },
    signal: AbortSignal.timeout(FA_TIMEOUT_MS),
  });
  return res;
}

export async function loadAirportBoard(context, icao, apiKey) {
  const cache = caches.default;
  const key = `https://livediorama.internal/fa-board-v1/${encodeURIComponent(icao)}`;
  const cached = await cacheGetJson(cache, key);
  if (cached !== undefined) return Array.isArray(cached?.legs) ? cached.legs : [];
  try {
    const res = await aeroGet(`/airports/${encodeURIComponent(icao)}/flights?max_pages=1`, apiKey);
    if (!res.ok) throw new Error(`fa_board_${res.status}`);
    const legs = normalizeAirportBoard(await res.json());
    cachePutJson(context, cache, key, { legs }, BOARD_TTL_SEC);
    return legs;
  } catch {
    cachePutJson(context, cache, key, { legs: [] }, BOARD_FAIL_TTL_SEC);
    return [];
  }
}

async function reserveLookups(context, want) {
  if (want <= 0) return 0;
  const cache = caches.default;
  const day = utcDay();
  const key = `https://livediorama.internal/fa-budget-v1/${day}`;
  const stored = await cacheGetJson(cache, key);
  const storedCount = Number(stored?.count) || 0;
  if (isolateDaily.day !== day) {
    isolateDaily.day = day;
    isolateDaily.count = 0;
  }
  const used = Math.max(storedCount, isolateDaily.count);
  const grant = Math.max(0, Math.min(want, DAILY_LOOKUP_CAP - used));
  if (grant > 0) {
    isolateDaily.count = used + grant;
    cachePutJson(context, cache, key, { count: used + grant }, 90000);
  }
  return grant;
}

/**
 * Resolves legs for unmatched callsigns: cached results first (free), then at most
 * LOOKUPS_PER_REQUEST live /flights/{ident} calls within the daily cap.
 */
export async function lookupIdents(context, idents, apiKey, nowMs = Date.now()) {
  const cache = caches.default;
  const out = new Map();
  const misses = [];
  for (const ident of idents.slice(0, 40)) {
    const key = `https://livediorama.internal/fa-ident-v1/${encodeURIComponent(ident)}`;
    const cached = await cacheGetJson(cache, key);
    if (cached === undefined) misses.push(ident);
    else out.set(ident, cached?.leg ?? null);
  }
  const grant = await reserveLookups(context, Math.min(LOOKUPS_PER_REQUEST, misses.length));
  const todo = misses.slice(0, grant);
  await Promise.all(
    todo.map(async (ident) => {
      const key = `https://livediorama.internal/fa-ident-v1/${encodeURIComponent(ident)}`;
      try {
        const res = await aeroGet(
          `/flights/${encodeURIComponent(ident)}?ident_type=designator&max_pages=1`,
          apiKey
        );
        if (!res.ok) throw new Error(`fa_ident_${res.status}`);
        const data = await res.json();
        const legs = (Array.isArray(data?.flights) ? data.flights : [])
          .map(normalizeFaFlight)
          .filter(Boolean);
        const leg = pickBestLeg(legs, nowMs);
        out.set(ident, leg);
        cachePutJson(context, cache, key, { leg }, leg ? LOOKUP_TTL_SEC : NEGATIVE_TTL_SEC);
      } catch {
        out.set(ident, null);
        cachePutJson(context, cache, key, { leg: null }, NEGATIVE_TTL_SEC);
      }
    })
  );
  return out;
}

/**
 * Enriches aircraft in place. Never throws; returns the `enrichment` summary.
 */
export async function enrichWithFlightAware(context, aircraft, icao, apiKey, boardPromise) {
  const total = aircraft.length;
  try {
    const legs = await (boardPromise ?? loadAirportBoard(context, icao, apiKey));
    const nowMs = Date.now();
    const index = indexLegs(legs);
    const candidates = lookupCandidates(aircraft, index, nowMs);
    const extra = candidates.length > 0 ? await lookupIdents(context, candidates, apiKey, nowMs) : new Map();
    const matched = attachRoutes(aircraft, index, extra, nowMs);
    return { provider: "FlightAware AeroAPI", matched, total };
  } catch {
    for (const a of aircraft) if (a.route === undefined) a.route = null;
    return { provider: "FlightAware AeroAPI", matched: 0, total, error: "enrichment_unavailable" };
  }
}
