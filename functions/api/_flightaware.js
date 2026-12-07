/**
 * FlightAware AeroAPI (v4) hybrid enrichment for live ADS-B aircraft.
 *
 * Positions stay on the free 15 s ADS-B chain (relay → adsb.fi → adsb.lol → airplanes.live). AeroAPI
 * only adds schedule/route context (origin, destination, gates, terminals, times, registration, type):
 *   1. Airport board  GET /airports/{ICAO}/flights?max_pages=1   (one result set: up to 15 each of
 *      arrivals, departures, scheduled arrivals and scheduled departures)
 *   2. Per-callsign   GET /flights/{ident}?max_pages=1           (≤ LOOKUPS_PER_REQUEST per poll,
 *      positive cache LOOKUP_TTL_SEC, negative cache NEGATIVE_TTL_SEC, paced daily cap)
 *
 * Route database first (2026-12-07): origin/destination for most aircraft now come from the free
 * VRS standing-data route table (_routes.js, $0). AeroAPI stays the source of gates, terminals,
 * times and status; individual lookups go to callsigns the route table could not resolve first
 * (lookupCandidates). Nothing here spends more: the caps below alone fix the worst case.
 *
 * Board freshness (2026-12-07): one board only lists the ~15 most recent / next movements per
 * direction, so at a hub like KSFO a board fetched 2 h ago matches almost none of the aircraft in the
 * air now (measured: fresh board 15 of 33 airline callsigns, the 2 h old cached one 3). A board is
 * therefore refreshed when it is BOARD_TTL_SEC old, or earlier (but not before BOARD_MIN_REFRESH_SEC)
 * when it matches fewer than LOW_COVERAGE_RATIO of the airline callsigns in view. Both paths draw on
 * one per-airport daily board cap that is released gradually over the UTC day (pacedAllowance), so
 * the monthly worst case is fixed by the caps alone and early refreshes cannot drain a day's budget
 * in the morning. Individual lookups are paced the same way (before, 3 lookups × every 15 s poll ×
 * every scene used up the 190/day cap within minutes after 00:00 UTC, leaving 0 matches all day).
 *
 * ---------------------------------------------------------------------------------------------
 * Budget (AeroAPI Standard tier: $100/month minimum, per-query fees counted against it).
 * Official per-query fees (https://www.flightaware.com/commercial/aeroapi/, checked 2026-12-07;
 * one result set = up to 15 records, max_pages=1 bills exactly one set):
 *   GET /airports/{id}/flights  $0.020 / result set
 *   GET /flights/{ident}        $0.005 / result set
 * Worst case: every FlightAware airport scene open 24 h/day for a 31-day month. The lookup cap is
 * fixed; the per-airport board cap is derived from the number of `faAirport` scenes in the allowlist
 * so that adding an airport lowers it instead of breaking the budget (boardDailyCapFor):
 *   Lookups:  180/day cap × 31 days               = 5,580 sets × $0.005 = $27.90
 *   Boards:   10 airports × 10/day cap × 31 days  = 3,100 sets × $0.020 = $62.00
 *   Total worst case (10 airports, 2026-12-07)                          = $89.90  (≤ $90 target)
 *   (11 airports → 9 boards/day each → $89.28)
 * Caveat: caches.default is per Cloudflare data centre. The arithmetic above holds per colo; a
 * strictly global ceiling needs a shared store (KV / Durable Object), which this project does not
 * bind yet. The per-colo daily caps below still prevent runaway spend in any single colo.
 * ---------------------------------------------------------------------------------------------
 */

import { SCENE_ALLOWLIST } from "./_guard.js";

export const AEROAPI_BASE = "https://aeroapi.flightaware.com/aeroapi";
export const MONTHLY_BUDGET_USD = 90;
export const FA_AIRPORTS = Object.values(SCENE_ALLOWLIST).filter((c) => c && c.faAirport).length;
export const BOARD_TTL_SEC = 7200;
export const BOARD_MIN_REFRESH_SEC = 1800;
export const BOARD_BURST = 2;
export const BOARD_FAIL_BACKOFF_SEC = 900;
export const BOARD_STORE_SEC = 6 * 3600;
export const LOW_COVERAGE_RATIO = 0.4;
export const LOW_COVERAGE_MIN_AIRLINE = 4;
export const LOOKUP_TTL_SEC = 7200;
export const NEGATIVE_TTL_SEC = 1800;
export const LOOKUPS_PER_REQUEST = 3;
export const DAILY_LOOKUP_CAP = 180;
export const LOOKUP_BURST = 12;
export const FA_TIMEOUT_MS = 4000;
// Airport boards are ~105 KB and take ~5 s (KJFK/KSFO measured 2026-12-07); 4 s timed out at JFK.
export const FA_BOARD_TIMEOUT_MS = 10000;

export const FA_PRICE_BOARD_USD = 0.02;
export const FA_PRICE_LOOKUP_USD = 0.005;

/** Largest per-airport daily board cap that keeps the 31-day worst case within the budget. */
export function boardDailyCapFor(airports, dailyLookupCap = DAILY_LOOKUP_CAP, budgetUsd = MONTHLY_BUDGET_USD) {
  const left = budgetUsd - dailyLookupCap * 31 * FA_PRICE_LOOKUP_USD;
  if (airports <= 0) return 0;
  return Math.max(0, Math.floor(left / (airports * 31 * FA_PRICE_BOARD_USD) + 1e-9));
}

export const BOARD_DAILY_CAP = boardDailyCapFor(FA_AIRPORTS);

/**
 * Airports already backed by free official AODB / FIDS live gateboards ($0).
 * They only need a low FlightAware board cadence for supplemental OOOI/route context,
 * freeing daily board quota for the remaining FlightAware-primary airports at $0 extra spend.
 */
export const OFFICIAL_BOARD_ICAOS = new Set(["RKSI", "RJTT", "EGLL", "EDDF", "OMDB"]);
export const OFFICIAL_BOARD_DAILY_CAP = 3;
export const OFFICIAL_BOARD_TTL_SEC = 6 * 3600;
export const FA_PRIMARY_BOARD_TTL_SEC = 5400;
export const FA_PRIMARY_BOARD_MIN_REFRESH_SEC = 1200;

/**
 * Per-airport daily board cap reallocating the fixed monthly-budget board pool
 * (FA_AIRPORTS * BOARD_DAILY_CAP) from official-AODB hubs to FlightAware-primary hubs
 * without ever increasing total worst-case monthly spend.
 */
export function boardDailyCapForAirport(icao) {
  const code = String(icao || "").trim().toUpperCase();
  const faIcaos = Object.values(SCENE_ALLOWLIST)
    .map((c) => (c && c.faAirport ? String(c.faAirport).toUpperCase() : ""))
    .filter(Boolean);
  const officialCount = faIcaos.filter((id) => OFFICIAL_BOARD_ICAOS.has(id)).length;
  const primaryCount = Math.max(0, faIcaos.length - officialCount);
  if (officialCount === 0 || primaryCount === 0) return BOARD_DAILY_CAP;
  const offCap = Math.min(BOARD_DAILY_CAP, OFFICIAL_BOARD_DAILY_CAP);
  if (OFFICIAL_BOARD_ICAOS.has(code)) return offCap;
  const pool = faIcaos.length * BOARD_DAILY_CAP;
  return Math.max(BOARD_DAILY_CAP, Math.floor((pool - officialCount * offCap) / primaryCount));
}

/** Worst-case monthly spend under per-airport budget reallocation (strictly <= $90 target). */
export function worstCaseReallocatedMonthlyUsd(days = 31) {
  const faIcaos = Object.values(SCENE_ALLOWLIST)
    .map((c) => (c && c.faAirport ? String(c.faAirport).toUpperCase() : ""))
    .filter(Boolean);
  const dailyBoards = faIcaos.reduce((sum, id) => sum + boardDailyCapForAirport(id), 0);
  return Number((dailyBoards * days * FA_PRICE_BOARD_USD + DAILY_LOOKUP_CAP * days * FA_PRICE_LOOKUP_USD).toFixed(2));
}

/** Worst-case monthly spend for the constants above (kept here so tests pin the budget). */
export function worstCaseMonthlyUsd(
  airports = FA_AIRPORTS,
  boardDailyCap = BOARD_DAILY_CAP,
  dailyLookupCap = DAILY_LOOKUP_CAP,
  days = 31
) {
  const boards = airports * boardDailyCap * days;
  return Number((boards * FA_PRICE_BOARD_USD + dailyLookupCap * days * FA_PRICE_LOOKUP_USD).toFixed(2));
}

/**
 * How much of a daily cap may be used by `nowMs`: the cap is released linearly over the UTC day plus
 * a small burst, never more than the cap itself.
 */
export function pacedAllowance(cap, nowMs, burst) {
  const dayFrac = (((nowMs % 86400000) + 86400000) % 86400000) / 86400000;
  return Math.min(cap, Math.floor(cap * dayFrac) + burst);
}

/** Airline callsigns in view and how many of them the board index matches. */
export function boardCoverage(aircraft, index, nowMs = Date.now()) {
  let airline = 0;
  let matched = 0;
  for (const a of aircraft || []) {
    if (!isAirlineCallsign(a?.callsign)) continue;
    airline++;
    const cs = normalizeIdent(a.callsign);
    if (index && index.byIdent.has(cs) && pickBestLeg(index.byIdent.get(cs), nowMs)) matched++;
  }
  return { airline, matched };
}

/**
 * Why the airport board should be refetched now ("missing" | "stale" | "low_coverage"), or "" to
 * keep the cached one. state: { fetchedAt, failedAt } in ms (0 = never).
 * When `icao` is supplied, official-AODB hubs use a lean 6 h cadence (no early low_coverage
 * churn) while FlightAware-primary hubs refresh faster (90 min stale / 20 min low_coverage).
 */
export function boardRefreshReason(state, coverage, nowMs = Date.now(), icao = "") {
  const failedAt = Number(state?.failedAt) || 0;
  if (failedAt && nowMs - failedAt < BOARD_FAIL_BACKOFF_SEC * 1000) return "";
  const fetchedAt = Number(state?.fetchedAt) || 0;
  if (!fetchedAt) return "missing";
  const ageSec = (nowMs - fetchedAt) / 1000;
  const code = String(icao || "").trim().toUpperCase();
  const isOfficial = Boolean(code && OFFICIAL_BOARD_ICAOS.has(code));
  const ttlSec = code ? (isOfficial ? OFFICIAL_BOARD_TTL_SEC : FA_PRIMARY_BOARD_TTL_SEC) : BOARD_TTL_SEC;
  const minRefreshSec = code && !isOfficial ? FA_PRIMARY_BOARD_MIN_REFRESH_SEC : BOARD_MIN_REFRESH_SEC;
  if (ageSec >= ttlSec) return "stale";
  if (
    !isOfficial &&
    ageSec >= minRefreshSec &&
    coverage &&
    coverage.airline >= LOW_COVERAGE_MIN_AIRLINE &&
    coverage.matched < coverage.airline * LOW_COVERAGE_RATIO
  ) {
    return "low_coverage";
  }
  return "";
}

/** Short, key-free description of a failed AeroAPI call (http_429, TimeoutError, ...). */
export function faErrorTag(res, err) {
  if (res) return `http_${res.status}`;
  return String((err && err.name) || "error").slice(0, 40);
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
export const MAX_ROLLING_BOARD_LEGS = 240;
const ROLLING_PAST_MS = 6 * 3600 * 1000;
const ROLLING_FUTURE_MS = 12 * 3600 * 1000;

function legAnchorMs(r) {
  const vals = [r?.actualIn, r?.actualOut, r?._actualOn, r?._actualOff, r?.estimatedIn, r?.estimatedOut, r?.scheduledIn, r?.scheduledOut]
    .map(ms)
    .filter((t) => Number.isFinite(t));
  return vals.length > 0 ? vals[0] : NaN;
}

function boardLegKey(r) {
  const dir = r?._boardDirection || "";
  const ident = r?._ident || "";
  const sched = r?.scheduledOut || r?.scheduledIn || r?.actualOut || r?.actualIn || "";
  const dayHour = sched ? String(sched).slice(0, 13) : "";
  return `${dir}|${ident}|${dayHour}`;
}

function mergeSingleLeg(older, newer) {
  const out = { ...older };
  for (const [k, v] of Object.entries(newer)) {
    if (v !== null && v !== undefined && v !== "") out[k] = v;
  }
  return out;
}

/**
 * Merges newly fetched legs into previously cached board legs so every paid AeroAPI
 * board ($0.020) and per-callsign lookup ($0.005) accumulates across the rolling window
 * instead of discarding still-parked aircraft from earlier fetches ($0 extra API calls).
 */
export function mergeBoardLegs(prevLegs, freshLegs, nowMs = Date.now(), maxLegs = MAX_ROLLING_BOARD_LEGS) {
  const byKey = new Map();
  const ingest = (list, isFresh) => {
    for (const leg of list || []) {
      if (!leg || typeof leg !== "object" || !leg._ident) continue;
      const anchor = legAnchorMs(leg);
      if (Number.isFinite(anchor)) {
        if (nowMs - anchor > ROLLING_PAST_MS) continue;
        if (anchor - nowMs > ROLLING_FUTURE_MS) continue;
      }
      const key = boardLegKey(leg);
      const prev = byKey.get(key);
      byKey.set(key, prev ? (isFresh ? mergeSingleLeg(prev, leg) : mergeSingleLeg(leg, prev)) : leg);
    }
  };
  ingest(prevLegs, false);
  ingest(freshLegs, true);
  const merged = [...byKey.values()];
  merged.sort((a, b) => legScore(a, nowMs) - legScore(b, nowMs));
  return merged.slice(0, maxLegs);
}

/**
 * Extracts legs from paid /flights/{ident} lookups that arrive at or depart from `icao`,
 * tagging `_boardDirection` so they also enrich the airport's rolling board & gateboard ($0 extra).
 */
export function legsForAirportFromLookup(legs, icao) {
  if (!icao || !Array.isArray(legs)) return [];
  const target = String(icao).trim().toUpperCase();
  const out = [];
  for (const leg of legs) {
    if (!leg || typeof leg !== "object") continue;
    if (leg.destination?.icao === target) out.push({ ...leg, _boardDirection: "arrival" });
    if (leg.origin?.icao === target) out.push({ ...leg, _boardDirection: "departure" });
  }
  return out;
}

/** Flattens an /airports/{id}/flights response into normalized legs. */
export function normalizeAirportBoard(payload) {
  const legs = [];
  for (const key of BOARD_KEYS) {
    const list = Array.isArray(payload?.[key]) ? payload[key] : [];
    for (const f of list) {
      const r = normalizeFaFlight(f);
      if (r) legs.push({ ...r, _boardDirection: key.includes("arrivals") ? "arrival" : "departure" });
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
 * Callsigns worth an individual lookup: airline-style, not matched by the board, nearest the field
 * first (on ground / lowest altitude). Callsigns whose origin/destination the free route database
 * already gave (`routeKnown`, a Set of callsigns) go after every unknown one: a lookup then only
 * adds gates, times and status for them. The paced caps are unchanged, so this only reorders spend.
 */
export function lookupCandidates(aircraft, index, nowMs = Date.now(), routeKnown = null) {
  const seen = new Set();
  const list = [];
  for (const a of aircraft) {
    const cs = normalizeIdent(a.callsign);
    if (!isAirlineCallsign(cs) || seen.has(cs)) continue;
    if (matchAircraft(a, index, nowMs)) continue;
    seen.add(cs);
    const known = routeKnown && routeKnown.has(cs) ? 1 : 0;
    list.push({ ident: cs, known, rank: a.onGround ? -1 : Number(a.altitudeM) || 0 });
  }
  list.sort((x, y) => x.known - y.known || x.rank - y.rank);
  return list.map((x) => x.ident);
}

/* ------------------------- Workers-side fetch + cache ------------------------- */

const isolateCounters = new Map(); // budget key -> count (per isolate, survives cache misses)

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

async function aeroGet(path, apiKey, timeoutMs = FA_TIMEOUT_MS) {
  const res = await fetch(`${AEROAPI_BASE}${path}`, {
    headers: { "x-apikey": apiKey, Accept: "application/json; charset=UTF-8" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  return res;
}

/**
 * Reserves up to `want` units of a paced daily cap (per colo cache + per isolate counter).
 * Returns { grant, used, allowance }.
 */
async function reserveBudget(context, name, cap, burst, want, nowMs = Date.now()) {
  const day = utcDay(nowMs);
  const key = `https://livediorama.internal/fa-budget-v2/${name}/${day}`;
  const allowance = pacedAllowance(cap, nowMs, burst);
  if (want <= 0) return { grant: 0, used: 0, allowance };
  const cache = caches.default;
  const stored = await cacheGetJson(cache, key);
  const used = Math.max(Number(stored?.count) || 0, isolateCounters.get(key) || 0);
  const grant = Math.max(0, Math.min(want, allowance - used));
  if (grant > 0) {
    if (isolateCounters.size > 64) isolateCounters.clear();
    isolateCounters.set(key, used + grant);
    cachePutJson(context, cache, key, { count: used + grant }, 90000);
  }
  return { grant, used: used + grant, allowance };
}

function boardKey(icao) {
  return `https://livediorama.internal/fa-board-v2/${encodeURIComponent(icao)}`;
}

/** Cached board state { legs, fetchedAt, failedAt, status } (no AeroAPI call). Never throws. */
export async function readBoardState(icao) {
  try {
    const cached = await cacheGetJson(caches.default, boardKey(icao));
    if (cached && Array.isArray(cached.legs)) return cached;
  } catch {
    /* fall through */
  }
  return { legs: [], fetchedAt: 0, failedAt: 0, status: "empty" };
}

/** Fetches a fresh board; on failure keeps the previous legs and records the failure. */
async function refreshBoard(context, icao, apiKey, prev, nowMs) {
  let next;
  try {
    const res = await aeroGet(
      `/airports/${encodeURIComponent(icao)}/flights?max_pages=1`,
      apiKey,
      FA_BOARD_TIMEOUT_MS
    );
    if (!res.ok) {
      next = { legs: prev.legs || [], fetchedAt: prev.fetchedAt || 0, failedAt: nowMs, status: faErrorTag(res) };
    } else {
      const freshLegs = normalizeAirportBoard(await res.json());
      const mergedLegs = mergeBoardLegs(prev?.legs || [], freshLegs, nowMs);
      next = { legs: mergedLegs, fetchedAt: nowMs, failedAt: 0, status: "ok" };
    }
  } catch (err) {
    next = { legs: prev.legs || [], fetchedAt: prev.fetchedAt || 0, failedAt: nowMs, status: faErrorTag(null, err) };
  }
  cachePutJson(context, caches.default, boardKey(icao), next, BOARD_STORE_SEC);
  return next;
}

/**
 * Resolves legs for unmatched callsigns: cached results first (free), then at most
 * LOOKUPS_PER_REQUEST live /flights/{ident} calls within the paced daily cap.
 * Returns { legs: Map<ident, leg|null>, stats }.
 */
export async function lookupIdents(context, idents, apiKey, nowMs = Date.now()) {
  const cache = caches.default;
  const out = new Map();
  const allLegs = [];
  const misses = [];
  const stats = { cached: 0, live: 0, failed: 0, deferred: 0, errors: {} };
  for (const ident of idents.slice(0, 40)) {
    const key = `https://livediorama.internal/fa-ident-v1/${encodeURIComponent(ident)}`;
    const cached = await cacheGetJson(cache, key);
    if (cached === undefined) misses.push(ident);
    else {
      stats.cached++;
      out.set(ident, cached?.leg ?? null);
      if (Array.isArray(cached?.legs)) allLegs.push(...cached.legs);
      else if (cached?.leg) allLegs.push(cached.leg);
    }
  }
  const budget = await reserveBudget(
    context,
    "lookups",
    DAILY_LOOKUP_CAP,
    LOOKUP_BURST,
    Math.min(LOOKUPS_PER_REQUEST, misses.length),
    nowMs
  );
  const todo = misses.slice(0, budget.grant);
  stats.deferred = misses.length - todo.length;
  stats.usedToday = budget.used;
  stats.allowance = budget.allowance;
  await Promise.all(
    todo.map(async (ident) => {
      const key = `https://livediorama.internal/fa-ident-v1/${encodeURIComponent(ident)}`;
      let res = null;
      try {
        res = await aeroGet(
          `/flights/${encodeURIComponent(ident)}?ident_type=designator&max_pages=1`,
          apiKey
        );
        if (!res.ok) throw new Error("fa_ident");
        const data = await res.json();
        const legs = (Array.isArray(data?.flights) ? data.flights : [])
          .map(normalizeFaFlight)
          .filter(Boolean);
        const leg = pickBestLeg(legs, nowMs);
        stats.live++;
        out.set(ident, leg);
        allLegs.push(...legs);
        cachePutJson(context, cache, key, { leg, legs }, leg ? LOOKUP_TTL_SEC : NEGATIVE_TTL_SEC);
      } catch (err) {
        stats.failed++;
        const tag = faErrorTag(res && !res.ok ? res : null, err);
        stats.errors[tag] = (stats.errors[tag] || 0) + 1;
        out.set(ident, null);
        // transient failures (429 / 5xx / timeouts) are retried sooner than "no such flight"
        cachePutJson(context, cache, key, { leg: null, legs: [] }, res && res.status === 404 ? NEGATIVE_TTL_SEC : 300);
      }
    })
  );
  return { legs: out, allLegs, stats };
}

/**
 * Enriches aircraft in place. Never throws; returns the `enrichment` summary with key-free
 * diagnostics (board size/age/status, lookup counters, first error).
 * boardStatePromise: readBoardState(icao) started in parallel with the ADS-B fetch.
 * routeKnown: callsigns the free route database already resolved (looked up last, see lookupCandidates).
 */
export async function enrichWithFlightAware(context, aircraft, icao, apiKey, boardStatePromise, routeKnown = null, onBoardState = null) {
  const total = aircraft.length;
  const summary = { provider: "FlightAware AeroAPI", matched: 0, total };
  try {
    const nowMs = Date.now();
    let state = await (boardStatePromise ?? readBoardState(icao));
    let index = indexLegs(state.legs);
    const coverage = boardCoverage(aircraft, index, nowMs);
    const reason = boardRefreshReason(state, coverage, nowMs, icao);
    let boardRefresh = null;
    if (reason) {
      const cap = boardDailyCapForAirport(icao);
      const budget = await reserveBudget(context, `board-${icao}`, cap, BOARD_BURST, 1, nowMs);
      if (budget.grant > 0) {
        state = await refreshBoard(context, icao, apiKey, state, nowMs);
        index = indexLegs(state.legs);
        boardRefresh = reason;
      } else {
        boardRefresh = `${reason}:paced`;
      }
    }
    const candidates = lookupCandidates(aircraft, index, nowMs, routeKnown);
    const lookup =
      candidates.length > 0
        ? await lookupIdents(context, candidates, apiKey, nowMs)
        : { legs: new Map(), allLegs: [], stats: null };
    // Recycle paid /flights/{ident} lookup legs touching this airport into the rolling board ($0 extra).
    const extraBoardLegs = legsForAirportFromLookup(lookup.allLegs, icao);
    if (extraBoardLegs.length > 0) {
      const prevLen = state.legs.length;
      const mergedLegs = mergeBoardLegs(state.legs, extraBoardLegs, nowMs);
      state = {
        ...state,
        legs: mergedLegs,
        fetchedAt: state.fetchedAt || nowMs,
        status: state.status === "empty" ? "ok" : state.status,
      };
      index = indexLegs(state.legs);
      if (mergedLegs.length > prevLen || (lookup.stats && lookup.stats.live > 0)) {
        cachePutJson(context, caches.default, boardKey(icao), state, BOARD_STORE_SEC);
      }
    }
    // Share the complete rolling board (board refresh + recycled paid lookups) with gate occupancy.
    if (onBoardState) onBoardState(state, nowMs);
    summary.matched = attachRoutes(aircraft, index, lookup.legs, nowMs);
    summary.airline = coverage.airline;
    summary.boardSize = state.legs.length;
    summary.boardAgeSec = state.fetchedAt ? Math.round((nowMs - state.fetchedAt) / 1000) : null;
    summary.boardStatus = state.status || "ok";
    summary.boardRefresh = boardRefresh;
    summary.lookups = lookup.stats;
    if (state.status && state.status !== "ok") summary.error = `board_${state.status}`;
    else if (lookup.stats && lookup.stats.failed > 0) summary.error = `lookup_${Object.keys(lookup.stats.errors)[0]}`;
    return summary;
  } catch (err) {
    for (const a of aircraft) if (a.route === undefined) a.route = null;
    summary.error = `enrichment_unavailable:${faErrorTag(null, err)}`;
    return summary;
  }
}
