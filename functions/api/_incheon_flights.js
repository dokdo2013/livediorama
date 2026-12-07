/**
 * Official Incheon International Airport Corporation (IIAC) passenger flight board
 * via Korea Public Data Portal (data.go.kr, StatusOfPassengerFlightsOdp).
 *
 * Pure parsing/merging helpers (zero Workers globals) + edge-cached fetcher (600 s TTL).
 * Provides real operating flights across T1, Concourse, and T2 with actual gate numbers,
 * terminals, and live boarding/arrival remarks at $0 API cost (1,000 calls/day dev tier).
 */

const HOUR_MS = 3600 * 1000;
const KST_OFFSET_MS = 9 * HOUR_MS;
const ICN_FRESH_TTL_MS = 600 * 1000;
const ICN_FAIL_BACKOFF_MS = 60 * 1000;
const ICN_STORE_TTL_SEC = 3600;
const ICN_TIMEOUT_MS = 10000;
const ICN_BASE = "https://apis.data.go.kr/B551177/StatusOfPassengerFlightsOdp";

export const MAX_MERGED_GATEBOARD = 120;

/** Major carriers operating at Incheon (IATA 2-char -> ICAO 3-char) for livery & FA matching. */
const IATA_TO_ICAO = {
  KE: "KAL", OZ: "AAR", "7C": "JJA", LJ: "JNA", TW: "TWB", ZE: "ESR", BX: "ABL",
  RS: "ASV", YP: "APZ", RF: "EOK",
  AF: "AFR", KL: "KLM", LH: "DLH", BA: "BAW", AY: "FIN", LX: "SWR", OS: "AUA",
  LO: "LOT", AZ: "ITY", TK: "THY",
  DL: "DAL", UA: "UAL", AA: "AAL", AC: "ACA", HA: "HAL",
  SQ: "SIA", CX: "CPA", NH: "ANA", JL: "JAL", MM: "APJ", ZG: "TZP",
  CZ: "CSN", MU: "CES", CA: "CCA", FM: "CSH", MF: "CXA", ZH: "CSZ", SC: "CDG",
  HO: "DKH", "9C": "CQH", "3U": "CSC", NX: "AMU", HX: "CRK", UO: "HKE",
  BR: "EVA", CI: "CAL", JX: "SJX", IT: "TTW",
  VN: "HVN", VJ: "VJC", QH: "BAV", PR: "PAL", "5J": "CEB", Z2: "APG",
  TG: "THA", XJ: "TAX", FD: "AIQ", MH: "MAS", D7: "XAX", GA: "GIA", TR: "TGW",
  EK: "UAE", QR: "QTR", EY: "ETD", SV: "SVA", ET: "ETH", MS: "MSR",
  QF: "QFA", JQ: "JST", NZ: "ANZ",
  KC: "KZR", HY: "UZB", OM: "MGL", BI: "RBA", AI: "AIC", UL: "ALK",
};

/** Converts an IIAC flightId (e.g. "KE750", "7C1811", "VN433Y") into IATA/ICAO identifiers. */
export function iataToIcaoFlight(rawFlightId) {
  const clean = String(rawFlightId || "").replace(/\s+/g, "").toUpperCase();
  if (!clean) return null;
  const m = clean.match(/^([A-Z0-9]{2})(\d{1,4})([A-Z]?)$/);
  if (!m) return { iata: clean, ident: clean, operator: clean.slice(0, 2) };
  const [, iataPrefix, num, suffix] = m;
  const icaoPrefix = IATA_TO_ICAO[iataPrefix];
  const iata = `${iataPrefix}${num}`;
  const ident = icaoPrefix ? `${icaoPrefix}${num}${suffix}` : clean;
  return { iata, ident, operator: iataPrefix };
}

/** Maps IIAC terminalId ("P01"/"P02"/"P03") or gate number to a concise terminal label. */
export function incheonTerminalLabel(terminalId, gateNum) {
  const tid = String(terminalId || "").trim().toUpperCase();
  if (tid === "P01") return "1";
  if (tid === "P02") return "Concourse";
  if (tid === "P03") return "2";
  const g = parseInt(String(gateNum || "").replace(/[^0-9]/g, ""), 10);
  if (Number.isFinite(g)) {
    if (g >= 201 && g <= 299) return "2";
    if (g >= 101 && g <= 199) return "Concourse";
    if (g >= 1 && g <= 60) return "1";
  }
  return null;
}

/** Computes KST HHMM query window covering [now - 3h, now + 2h], clamped inside today's KST day. */
export function incheonTimeWindowKst(nowMs = Date.now()) {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const minsNow = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const fromMin = Math.max(0, minsNow - 180);
  const toMin = Math.min(23 * 60 + 59, minsNow + 120);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}`;
  return { fromTime: fmt(fromMin), toTime: fmt(toMin) };
}

/**
 * Parses IIAC KST schedule/estimated time ("HHMM" or "YYYYMMDDHHMM") into UTC epoch ms,
 * picking the calendar date (-1, 0, +1 day around nowMs) closest to nowMs so midnight wraps work.
 */
export function parseIncheonScheduleMs(rawTime, nowMs = Date.now()) {
  const digits = String(rawTime || "").replace(/[^0-9]/g, "");
  if (digits.length === 12) {
    const y = Number(digits.slice(0, 4));
    const mo = Number(digits.slice(4, 6)) - 1;
    const d = Number(digits.slice(6, 8));
    const h = Number(digits.slice(8, 10));
    const mi = Number(digits.slice(10, 12));
    return Date.UTC(y, mo, d, h, mi) - KST_OFFSET_MS;
  }
  if (digits.length === 4) {
    const h = Number(digits.slice(0, 2));
    const mi = Number(digits.slice(2, 4));
    if (h > 23 || mi > 59) return NaN;
    const kst = new Date(nowMs + KST_OFFSET_MS);
    const y = kst.getUTCFullYear();
    const mo = kst.getUTCMonth();
    const d = kst.getUTCDate();
    let best = NaN;
    let bestDiff = Infinity;
    for (const delta of [-1, 0, 1]) {
      const cand = Date.UTC(y, mo, d + delta, h, mi) - KST_OFFSET_MS;
      const diff = Math.abs(cand - nowMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = cand;
      }
    }
    return best;
  }
  return NaN;
}

const DEPARTED_REMARKS = new Set(["departure", "departed", "출발", "이륙", "cancelled", "결항"]);
const ACTIVE_DEP_REMARKS = new Set([
  "final call", "마감임박", "boarding", "탑승중", "탑승 중",
  "gate open", "탑승장입장", "checkin close", "수속마감",
  "check-in", "체크인", "delay", "delayed", "지연", "",
]);
const ARRIVED_REMARKS = new Set(["arrived", "도착"]);
const LANDING_REMARKS = new Set(["landing", "착륙", "착륙중"]);
const PUSHBACK_DEP_REMARKS = new Set(["departure", "departed", "출발"]);
const MIN_MS = 60 * 1000;

/**
 * Extracts real IIAC flights currently taxiing out (just marked Departure within 11 min of ETD)
 * or taxiing in (marked Landing within 10 min of ETA) with real gate numbers.
 */
export function parseIncheonTaxiing(depItems, arrItems, nowMs = Date.now(), limit = 30) {
  const out = [];
  for (const item of Array.isArray(depItems) ? depItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = String(item.gatenumber || "").trim();
    if (!gate || gate === "-") continue;
    const remarkKey = String(item.remark || "").trim().toLowerCase();
    if (!PUSHBACK_DEP_REMARKS.has(remarkKey)) continue;
    const outMs = parseIncheonScheduleMs(item.estimatedDateTime || item.scheduleDateTime, nowMs);
    if (!Number.isFinite(outMs)) continue;
    // Departed from gate within the last 11 minutes -> taxiing toward runway
    if (outMs > nowMs + 2 * MIN_MS || nowMs - outMs > 11 * MIN_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const dest = String(item.airportCode || item.airport || "").trim();
    out.push({
      ident: id.ident,
      iata: id.iata,
      operator: id.operator,
      registration: null,
      aircraftType: String(item.aircraftSubtype || "").trim() || null,
      terminal,
      gate,
      direction: "outbound",
      since: new Date(outMs).toISOString(),
      until: new Date(outMs + 11 * MIN_MS).toISOString(),
      status: dest ? `Taxiing Out → ${dest}` : "Taxiing Out",
      source: "incheon",
    });
  }

  for (const item of Array.isArray(arrItems) ? arrItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = String(item.gatenumber || "").trim();
    if (!gate || gate === "-") continue;
    const remarkKey = String(item.remark || "").trim().toLowerCase();
    if (!LANDING_REMARKS.has(remarkKey)) continue;
    const inMs = parseIncheonScheduleMs(item.estimatedDateTime || item.scheduleDateTime, nowMs);
    if (!Number.isFinite(inMs)) continue;
    if (nowMs - inMs > 10 * MIN_MS || inMs - nowMs > 6 * MIN_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const orig = String(item.airportCode || item.airport || "").trim();
    const startMs = Math.min(inMs, nowMs - 60 * 1000);
    out.push({
      ident: id.ident,
      iata: id.iata,
      operator: id.operator,
      registration: null,
      aircraftType: String(item.aircraftSubtype || "").trim() || null,
      terminal,
      gate,
      direction: "inbound",
      since: new Date(startMs).toISOString(),
      until: new Date(startMs + 9 * MIN_MS).toISOString(),
      status: orig ? `Taxiing In ← ${orig}` : "Taxiing In",
      source: "incheon",
    });
  }

  const seen = new Set();
  return out.filter((e) => {
    const fk = normalizeFlightKey(e);
    if (seen.has(fk)) return false;
    seen.add(fk);
    return true;
  }).slice(0, limit);
}

function normalizeGateKey(gate) {
  return String(gate || "").trim().toUpperCase().replace(/^0+(?=\d)/, "");
}

function normalizeFlightKey(entry) {
  const iata = String(entry?.iata || "").replace(/\s+/g, "").toUpperCase();
  if (iata) return iata;
  return String(entry?.ident || "").replace(/\s+/g, "").toUpperCase();
}

/**
 * Builds a Gateboard payload from raw IIAC departure & arrival JSON item arrays.
 * Strictly filters codeshare slaves, already-departed flights, and un-arrived arrivals.
 */
export function parseIncheonGateboard(depItems, arrItems, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];

  for (const item of Array.isArray(depItems) ? depItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = String(item.gatenumber || "").trim();
    if (!gate || gate === "-") continue;
    const remarkRaw = String(item.remark || "").trim();
    const remarkKey = remarkRaw.toLowerCase();
    if (DEPARTED_REMARKS.has(remarkKey)) continue;
    if (!ACTIVE_DEP_REMARKS.has(remarkKey)) continue;
    const outMs = parseIncheonScheduleMs(item.estimatedDateTime || item.scheduleDateTime, nowMs);
    if (!Number.isFinite(outMs)) continue;
    // Boarding / parked at gate: from 2 h before ETD up to 20 min past ETD if not yet marked departed
    if (outMs < nowMs - 20 * 60 * 1000 || outMs > nowMs + 2 * HOUR_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const dest = String(item.airportCode || item.airport || "").trim();
    const status = remarkRaw ? (dest ? `${remarkRaw} → ${dest}` : remarkRaw) : (dest ? `Gate Open → ${dest}` : "At Gate");
    candidates.push({
      priority: 2, // active departure beats older arrival at the same gate
      sortMs: outMs,
      entry: {
        ident: id.ident,
        iata: id.iata,
        operator: id.operator,
        registration: null,
        aircraftType: String(item.aircraftSubtype || "").trim() || null,
        terminal,
        gate,
        since: new Date(outMs - 2 * HOUR_MS).toISOString(),
        until: new Date(outMs).toISOString(),
        status,
        source: "incheon",
      },
    });
  }

  for (const item of Array.isArray(arrItems) ? arrItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = String(item.gatenumber || "").trim();
    if (!gate || gate === "-") continue;
    const remarkRaw = String(item.remark || "").trim();
    const remarkKey = remarkRaw.toLowerCase();
    if (!ARRIVED_REMARKS.has(remarkKey)) continue;
    const inMs = parseIncheonScheduleMs(item.estimatedDateTime || item.scheduleDateTime, nowMs);
    if (!Number.isFinite(inMs)) continue;
    // Arrived within last 3 hours (and not in the far future)
    if (inMs > nowMs + 10 * 60 * 1000 || nowMs - inMs > 3 * HOUR_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const orig = String(item.airportCode || item.airport || "").trim();
    const status = orig ? `Arrived ← ${orig}` : "Arrived";
    candidates.push({
      priority: 1,
      sortMs: inMs,
      entry: {
        ident: id.ident,
        iata: id.iata,
        operator: id.operator,
        registration: null,
        aircraftType: String(item.aircraftSubtype || "").trim() || null,
        terminal,
        gate,
        since: new Date(inMs).toISOString(),
        until: new Date(inMs + 3 * HOUR_MS).toISOString(),
        status,
        source: "incheon",
      },
    });
  }

  // Active departures first (closest ETD first), then newest arrivals first
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.priority === 2) return a.sortMs - b.sortMs || a.entry.ident.localeCompare(b.entry.ident);
    return b.sortMs - a.sortMs || a.entry.ident.localeCompare(b.entry.ident);
  });

  const usedGates = new Set();
  const usedFlights = new Set();
  const parked = [];
  for (const c of candidates) {
    const gk = normalizeGateKey(c.entry.gate);
    const fk = normalizeFlightKey(c.entry);
    if (usedGates.has(gk) || usedFlights.has(fk)) continue;
    usedGates.add(gk);
    usedFlights.add(fk);
    parked.push(c.entry);
    if (parked.length >= limit) break;
  }

  const taxiing = parseIncheonTaxiing(depItems, arrItems, nowMs);
  return {
    airport: "RKSI",
    source: parked.length > 0 || taxiing.length > 0 ? "incheon" : "none",
    parked,
    matches: parked.length,
    ...(taxiing.length > 0 ? { taxiing } : {}),
  };
}

/**
 * Merges a FlightAware gateboard with an official airport gateboard (e.g. IIAC Incheon)
 * without discarding any FlightAware airframe/registration metadata or any official gate.
 */
export function mergeGateboards(faBoard, officialBoard, limit = MAX_MERGED_GATEBOARD) {
  const faParked = Array.isArray(faBoard?.parked) ? faBoard.parked : [];
  const offParked = Array.isArray(officialBoard?.parked) ? officialBoard.parked : [];
  if (offParked.length === 0) return faBoard;
  if (faParked.length === 0) return officialBoard;

  // Index FlightAware entries by gate and by flight key so FA metadata enriches matching official gates
  const faByGate = new Map();
  const faByFlight = new Map();
  for (const f of faParked) {
    const gk = normalizeGateKey(f.gate);
    const fk = normalizeFlightKey(f);
    if (gk && !faByGate.has(gk)) faByGate.set(gk, f);
    if (fk && !faByFlight.has(fk)) faByFlight.set(fk, f);
  }

  const merged = [];
  const usedGates = new Set();
  const usedFlights = new Set();

  // 1. FlightAware-confirmed gates first (carrying registration + aircraftType), enriched with official terminal/status
  const offByGate = new Map();
  const offByFlight = new Map();
  for (const o of offParked) {
    const gk = normalizeGateKey(o.gate);
    const fk = normalizeFlightKey(o);
    if (gk && !offByGate.has(gk)) offByGate.set(gk, o);
    if (fk && !offByFlight.has(fk)) offByFlight.set(fk, o);
  }

  for (const f of faParked) {
    const gk = normalizeGateKey(f.gate);
    const fk = normalizeFlightKey(f);
    const off = offByFlight.get(fk) || offByGate.get(gk) || null;
    if (gk) usedGates.add(gk);
    if (fk) usedFlights.add(fk);
    merged.push({
      ...f,
      terminal: f.terminal || off?.terminal || null,
      status: f.status || off?.status || null,
      source: off ? "flightaware+incheon" : "flightaware",
    });
  }

  // 2. Remaining official gates (filling the rest of T1, Concourse, and T2)
  for (const o of offParked) {
    if (merged.length >= limit) break;
    const gk = normalizeGateKey(o.gate);
    const fk = normalizeFlightKey(o);
    if ((gk && usedGates.has(gk)) || (fk && usedFlights.has(fk))) continue;
    const faMatch = faByFlight.get(fk) || faByGate.get(gk) || null;
    if (gk) usedGates.add(gk);
    if (fk) usedFlights.add(fk);
    merged.push({
      ...o,
      ident: faMatch?.ident || o.ident,
      registration: faMatch?.registration || o.registration || null,
      aircraftType: faMatch?.aircraftType || o.aircraftType || null,
      source: faMatch ? "flightaware+incheon" : "incheon",
    });
  }

  // 3. Merge real taxiing flights from both boards (deduplicated per flight, FA enriches IIAC metadata)
  const faTaxi = Array.isArray(faBoard?.taxiing) ? faBoard.taxiing : [];
  const offTaxi = Array.isArray(officialBoard?.taxiing) ? officialBoard.taxiing : [];
  const mergedTaxi = [];
  const seenTaxi = new Set();
  for (const t of faTaxi) {
    const fk = normalizeFlightKey(t);
    if (fk) seenTaxi.add(fk);
    mergedTaxi.push(t);
  }
  for (const t of offTaxi) {
    const fk = normalizeFlightKey(t);
    if (fk && seenTaxi.has(fk)) continue;
    if (fk) seenTaxi.add(fk);
    mergedTaxi.push(t);
  }

  return {
    airport: faBoard?.airport || officialBoard?.airport || "RKSI",
    source: "flightaware+incheon",
    boardAgeSec: faBoard?.boardAgeSec ?? 0,
    parked: merged.slice(0, limit),
    matches: merged.length,
    ...(mergedTaxi.length > 0 ? { taxiing: mergedTaxi.slice(0, 30) } : {}),
  };
}

function extractItems(json) {
  const items = json?.response?.body?.items;
  if (Array.isArray(items)) return items;
  if (items && Array.isArray(items.item)) return items.item;
  return [];
}

/**
 * Fetches & edge-caches one IIAC feed (departures or arrivals) independently with
 * stale-while-error retention (1 h store, 10 min refresh, 60 s failure retry backoff)
 * so an intermittent data.go.kr timeout on one direction never wipes out the gateboard.
 */
async function fetchIncheonDirection(context, cache, kind, url, nowMs) {
  const cacheKey = new Request(`https://livediorama.internal/icn-official-${kind}-v2`, { method: "GET" });
  let prev = { items: [], fetchedAt: 0, failedAt: 0 };
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const parsed = await hit.json();
      if (parsed && Array.isArray(parsed.items)) prev = parsed;
    }
  } catch {
    // cache miss
  }

  const fresh = prev.fetchedAt > 0 && nowMs - prev.fetchedAt < ICN_FRESH_TTL_MS;
  const inBackoff = prev.failedAt > 0 && nowMs - prev.failedAt < ICN_FAIL_BACKOFF_MS;
  if (fresh || inBackoff) return prev.items;

  let next = prev;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
      signal: AbortSignal.timeout(ICN_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const items = extractItems(await res.json());
    next = { items, fetchedAt: nowMs, failedAt: 0 };
  } catch {
    next = { items: prev.items, fetchedAt: prev.fetchedAt, failedAt: nowMs };
  }

  const put = cache.put(
    cacheKey,
    new Response(JSON.stringify(next), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ICN_STORE_TTL_SEC}`,
      },
    })
  );
  if (context && typeof context.waitUntil === "function") context.waitUntil(put.catch(() => {}));
  return next.items;
}

/**
 * Fetches & edge-caches the official Incheon passenger gateboard (independent dep/arr caches).
 * Never throws; returns null only when both directions have zero retained items.
 */
export async function fetchIncheonOfficialGateboard(context, apiKey, nowMs = Date.now()) {
  if (!apiKey) return null;
  const cache = caches.default;
  const encodedKey = apiKey.includes("%") ? apiKey : encodeURIComponent(apiKey);
  const { fromTime, toTime } = incheonTimeWindowKst(nowMs);
  const depUrl = `${ICN_BASE}/getPassengerDeparturesOdp?serviceKey=${encodedKey}&type=json&lang=E&from_time=${fromTime}&to_time=${toTime}`;
  const arrUrl = `${ICN_BASE}/getPassengerArrivalsOdp?serviceKey=${encodedKey}&type=json&lang=E&from_time=${fromTime}&to_time=${toTime}`;

  try {
    const [depItems, arrItems] = await Promise.all([
      fetchIncheonDirection(context, cache, "dep", depUrl, nowMs),
      fetchIncheonDirection(context, cache, "arr", arrUrl, nowMs),
    ]);
    if (depItems.length === 0 && arrItems.length === 0) return null;
    return parseIncheonGateboard(depItems, arrItems, nowMs);
  } catch {
    return null;
  }
}
