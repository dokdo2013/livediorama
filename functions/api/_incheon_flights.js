/**
 * Official Incheon International Airport Corporation (IIAC) unified flight board
 * via Korea Public Data Portal (data.go.kr):
 *   - Primary:  statusOfAllFltDeOdp (15140153, Passenger + Cargo, real aircraftSubtype,
 *               aircraftRegNo, fstandPosition/gateNumber, terminalId P01-P03/C01-C02; 500/day dev tier).
 *   - Fallback: StatusOfPassengerFlightsOdp (15095093, Passenger only; separate 1,000/day quota)
 *               if both passenger directions of statusOfAllFltDeOdp fail.
 *
 * Pure parsing/merging helpers (zero Workers globals) + independent edge-cached fetchers.
 * Quota-safe cadence: Passenger dep/arr 12 min (240/day) + Cargo dep/arr 20 min (144/day)
 * = 384 calls/day (< 500/day dev limit) with 1 h stale-while-error retention at $0 API cost.
 */

const HOUR_MS = 3600 * 1000;
const MIN_MS = 60 * 1000;
const KST_OFFSET_MS = 9 * HOUR_MS;
const ICN_PASSENGER_FRESH_TTL_MS = 12 * MIN_MS;
const ICN_CARGO_FRESH_TTL_MS = 20 * MIN_MS;
const ICN_LEGACY_FRESH_TTL_MS = 10 * MIN_MS;
const ICN_FAIL_BACKOFF_MS = 60 * 1000;
const ICN_STORE_TTL_SEC = 3600;
const ICN_TIMEOUT_MS = 4500;

const ICN_ALL_BASE = "https://apis.data.go.kr/B551177/statusOfAllFltDeOdp";
const ICN_LEGACY_BASE = "https://apis.data.go.kr/B551177/StatusOfPassengerFlightsOdp";

export const MAX_MERGED_GATEBOARD = 160;

/** Major passenger & cargo carriers operating at Incheon (IATA 2-char -> ICAO 3-char) for livery & FA matching. */
const IATA_TO_ICAO = {
  // Korean carriers
  KE: "KAL", OZ: "AAR", "7C": "JJA", LJ: "JNA", TW: "TWB", ZE: "ESR", BX: "ABL",
  RS: "ASV", YP: "APZ", RF: "EOK", KJ: "AIH",
  // Europe
  AF: "AFR", KL: "KLM", LH: "DLH", BA: "BAW", AY: "FIN", LX: "SWR", OS: "AUA",
  LO: "LOT", AZ: "ITY", TK: "THY",
  // Americas
  DL: "DAL", UA: "UAL", AA: "AAL", AC: "ACA", HA: "HAL",
  // Asia-Pacific passenger
  SQ: "SIA", CX: "CPA", NH: "ANA", JL: "JAL", MM: "APJ", ZG: "TZP",
  CZ: "CSN", MU: "CES", CA: "CCA", FM: "CSH", MF: "CXA", ZH: "CSZ", SC: "CDG",
  HO: "DKH", "9C": "CQH", "3U": "CSC", NX: "AMU", HX: "CRK", UO: "HKE",
  BR: "EVA", CI: "CAL", JX: "SJX", IT: "TTW",
  VN: "HVN", VJ: "VJC", QH: "BAV", PR: "PAL", "5J": "CEB", Z2: "APG",
  TG: "THA", XJ: "TAX", FD: "AIQ", MH: "MAS", D7: "XAX", GA: "GIA", TR: "TGW",
  EK: "UAE", QR: "QTR", EY: "ETD", SV: "SVA", ET: "ETH", MS: "MSR",
  QF: "QFA", JQ: "JST", NZ: "ANZ",
  KC: "KZR", HY: "UZB", OM: "MGL", BI: "RBA", AI: "AIC", UL: "ALK",
  // Dedicated international cargo carriers at ICN (C01 / C02)
  FX: "FDX", "5X": "UPS", CV: "CLX", C8: "ICV", "5Y": "GTI", PO: "PAC",
  YG: "HYT", CK: "CKK", CF: "CYZ", O3: "CSS", KZ: "NCA", D0: "DHK",
  QY: "BCS", "3S": "BOX", RU: "ABW", "7L": "AZG", K4: "CKS", LD: "AHK", MB: "MNB",
};

/** IATA 3-character aircraftSubtype (IIAC statusOfAllFltDeOdp) -> ICAO 4-character designator for 3D models. */
const IATA_SUBTYPE_TO_ICAO = {
  // Airbus widebody
  "388": "A388", "380": "A388",
  "359": "A359", "351": "A35K", "35K": "A35K",
  "339": "A339", "338": "A338", "333": "A333", "332": "A332", "33F": "A332", "33X": "A332", "33Y": "A333",
  "343": "A343", "346": "A346", "345": "A345",
  AB6: "A306", ABY: "A306", "306": "A306",
  // Boeing widebody & freighters
  "748": "B748", "74N": "B748", "74H": "B748",
  "744": "B744", "74F": "B744", "74Y": "B744", "74X": "B744", "74E": "B744",
  "77W": "B77W", "773": "B773", "772": "B772", "77E": "B772",
  "77F": "B77L", "77X": "B77L", "77L": "B77L",
  "781": "B78X", "78J": "B78X", "789": "B789", "788": "B788",
  "763": "B763", "76F": "B763", "76W": "B763", "76Y": "B763", "764": "B764", "762": "B762",
  M1F: "MD11", M11: "MD11",
  // Airbus narrowbody
  "32Q": "A21N", "21N": "A21N", "32N": "A20N", "20N": "A20N",
  "321": "A321", "32S": "A321", "32B": "A321", "320": "A320", "32A": "A320", "319": "A319",
  "223": "BCS3", CS3: "BCS3", "221": "BCS1", CS1: "BCS1",
  // Boeing narrowbody & freighters
  "7M8": "B38M", "7M9": "B39M", "7M7": "B37M",
  "738": "B738", "73H": "B738", "73W": "B738", "73C": "B738", "73F": "B738",
  "739": "B739", "73J": "B739", "737": "B737", "73G": "B737",
  "752": "B752", "75F": "B752", "75W": "B752", "753": "B753",
  // Regional
  E90: "E190", E95: "E195", E75: "E175", CR9: "CRJ9",
};

/** Converts an IIAC IATA 3-char aircraftSubtype (e.g. "74N", "77F", "32Q") or ICAO code to a 4-char ICAO type. */
export function iataSubtypeToIcao(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s || s === "-") return null;
  if (IATA_SUBTYPE_TO_ICAO[s]) return IATA_SUBTYPE_TO_ICAO[s];
  // Already an ICAO 4-char type (e.g. B77W, A359, A21N, B748)
  if (/^[ABCEGM][A-Z0-9]{3}$/.test(s)) return s;
  return s;
}

/** Converts an IIAC flightId (e.g. "KE750", "7C1811", "FX029", "C84096") into IATA/ICAO identifiers. */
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

/** Maps IIAC terminalId ("P01"/"P02"/"P03"/"C01"/"C02") or gate/stand number to a concise terminal label. */
export function incheonTerminalLabel(terminalId, gateNum) {
  const tid = String(terminalId || "").trim().toUpperCase();
  if (tid === "P01") return "1";
  if (tid === "P02") return "Concourse";
  if (tid === "P03") return "2";
  if (tid === "C01") return "Cargo 1";
  if (tid === "C02") return "Cargo 2";
  const g = parseInt(String(gateNum || "").replace(/[^0-9]/g, ""), 10);
  if (Number.isFinite(g)) {
    if (g >= 600 && g <= 999) return "Cargo";
    if (g >= 300 && g <= 599) return "Remote";
    if (g >= 201 && g <= 299) return "2";
    if (g >= 101 && g <= 199) return "Concourse";
    if (g >= 1 && g <= 60) return "1";
  }
  return null;
}

/** Computes KST YYYYMMDD + HHMM query window covering [now - 3h, now + 2h], clamped inside today's KST day. */
export function incheonTimeWindowKst(nowMs = Date.now()) {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const mo = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  const searchDate = `${y}${mo}${d}`;
  const minsNow = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const fromMin = Math.max(0, minsNow - 180);
  const toMin = Math.min(23 * 60 + 59, minsNow + 120);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}`;
  return { searchDate, fromTime: fmt(fromMin), toTime: fmt(toMin) };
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

const DEPARTED_REMARKS = new Set(["departure", "departed", "출발", "이륙", "cancelled", "결항", "회항"]);
const ACTIVE_DEP_REMARKS = new Set([
  "final call", "마감임박", "마감예정", "boarding", "탑승중", "탑승 중",
  "탑승준비", "탑승마감", "gate open", "게이트오픈", "탑승장입장",
  "checkin close", "수속마감", "check-in", "체크인", "수속중",
  "delay", "delayed", "지연", "",
]);
const ARRIVED_REMARKS = new Set(["arrived", "도착"]);
const LANDING_REMARKS = new Set(["landing", "착륙", "착륙중"]);
const PUSHBACK_DEP_REMARKS = new Set(["departure", "departed", "출발"]);

function isCargoItem(item) {
  const poc = String(item?.passengerOrCargo || "").trim().toLowerCase();
  if (poc === "c" || poc === "cargo") return true;
  const tid = String(item?.terminalId ?? item?.terminalid ?? "").trim().toUpperCase();
  return tid.startsWith("C");
}

function resolveStandOrGate(item) {
  const stand = String(item?.fstandPosition || "").trim();
  if (stand && stand !== "-") return stand;
  const gate = String(item?.gateNumber ?? item?.gatenumber ?? "").trim();
  if (gate && gate !== "-") return gate;
  return "";
}

function resolveEstimatedRaw(item) {
  return item?.estimatedDatetime || item?.estimatedDateTime || item?.scheduleDatetime || item?.scheduleDateTime || "";
}

function resolveRegistration(item) {
  const reg = String(item?.aircraftRegNo ?? item?.acRegNo ?? "").trim().toUpperCase();
  return reg && reg !== "-" ? reg : null;
}

/**
 * Extracts real IIAC flights (passenger + cargo) currently taxiing out (marked Departure within 11 min of ETD)
 * or taxiing in (marked Landing within 10 min of ETA) with real stand/gate, aircraftType, and registration.
 */
export function parseIncheonTaxiing(depItems, arrItems, nowMs = Date.now(), limit = 30) {
  const out = [];
  for (const item of Array.isArray(depItems) ? depItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = resolveStandOrGate(item);
    if (!gate) continue;
    const remarkKey = String(item.remark || "").trim().toLowerCase();
    if (!PUSHBACK_DEP_REMARKS.has(remarkKey)) continue;
    const outMs = parseIncheonScheduleMs(resolveEstimatedRaw(item), nowMs);
    if (!Number.isFinite(outMs)) continue;
    if (outMs > nowMs + 2 * MIN_MS || nowMs - outMs > 11 * MIN_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const dest = String(item.airportCode || item.airport || "").trim();
    const cargoTag = isCargoItem(item) ? "Cargo " : "";
    out.push({
      ident: id.ident,
      iata: id.iata,
      operator: id.operator,
      registration: resolveRegistration(item),
      aircraftType: iataSubtypeToIcao(item.aircraftSubtype),
      terminal,
      gate,
      direction: "outbound",
      since: new Date(outMs).toISOString(),
      until: new Date(outMs + 11 * MIN_MS).toISOString(),
      status: dest ? `${cargoTag}Taxiing Out → ${dest}` : `${cargoTag}Taxiing Out`,
      source: "incheon",
    });
  }

  for (const item of Array.isArray(arrItems) ? arrItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = resolveStandOrGate(item);
    if (!gate) continue;
    const remarkKey = String(item.remark || "").trim().toLowerCase();
    if (!LANDING_REMARKS.has(remarkKey)) continue;
    const inMs = parseIncheonScheduleMs(resolveEstimatedRaw(item), nowMs);
    if (!Number.isFinite(inMs)) continue;
    if (nowMs - inMs > 10 * MIN_MS || inMs - nowMs > 6 * MIN_MS) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const orig = String(item.airportCode || item.airport || "").trim();
    const cargoTag = isCargoItem(item) ? "Cargo " : "";
    const startMs = Math.min(inMs, nowMs - 60 * 1000);
    out.push({
      ident: id.ident,
      iata: id.iata,
      operator: id.operator,
      registration: resolveRegistration(item),
      aircraftType: iataSubtypeToIcao(item.aircraftSubtype),
      terminal,
      gate,
      direction: "inbound",
      since: new Date(startMs).toISOString(),
      until: new Date(startMs + 9 * MIN_MS).toISOString(),
      status: orig ? `${cargoTag}Taxiing In ← ${orig}` : `${cargoTag}Taxiing In`,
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
 * Builds a Gateboard payload from raw IIAC departure & arrival JSON item arrays
 * (supports both statusOfAllFltDeOdp passenger+cargo and legacy StatusOfPassengerFlightsOdp).
 * Strictly filters codeshare slaves, already-departed flights, and un-arrived arrivals.
 */
export function parseIncheonGateboard(depItems, arrItems, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];

  for (const item of Array.isArray(depItems) ? depItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = resolveStandOrGate(item);
    if (!gate) continue;
    const remarkRaw = String(item.remark || "").trim();
    const remarkKey = remarkRaw.toLowerCase();
    if (DEPARTED_REMARKS.has(remarkKey)) continue;
    if (!ACTIVE_DEP_REMARKS.has(remarkKey)) continue;
    const outMs = parseIncheonScheduleMs(resolveEstimatedRaw(item), nowMs);
    if (!Number.isFinite(outMs)) continue;
    const cargo = isCargoItem(item);
    // Cargo turnarounds stay parked longer at C01/C02 (up to 3h before ETD); passenger gates up to 2h.
    const preWindowMs = cargo ? 3 * HOUR_MS : 2 * HOUR_MS;
    if (outMs < nowMs - 20 * MIN_MS || outMs > nowMs + preWindowMs) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const dest = String(item.airportCode || item.airport || "").trim();
    const baseLabel = remarkRaw || (cargo ? "Cargo Loading" : "Gate Open");
    const status = dest ? `${baseLabel} → ${dest}` : baseLabel;
    candidates.push({
      priority: 2, // active departure beats older arrival at the same stand
      sortMs: outMs,
      entry: {
        ident: id.ident,
        iata: id.iata,
        operator: id.operator,
        registration: resolveRegistration(item),
        aircraftType: iataSubtypeToIcao(item.aircraftSubtype),
        terminal,
        gate,
        since: new Date(outMs - preWindowMs).toISOString(),
        until: new Date(outMs).toISOString(),
        status,
        source: "incheon",
      },
    });
  }

  for (const item of Array.isArray(arrItems) ? arrItems : []) {
    if (!item || typeof item !== "object") continue;
    if (String(item.codeshare || "").trim().toLowerCase() === "slave") continue;
    const gate = resolveStandOrGate(item);
    if (!gate) continue;
    const remarkRaw = String(item.remark || "").trim();
    const remarkKey = remarkRaw.toLowerCase();
    if (!ARRIVED_REMARKS.has(remarkKey)) continue;
    const inMs = parseIncheonScheduleMs(resolveEstimatedRaw(item), nowMs);
    if (!Number.isFinite(inMs)) continue;
    const cargo = isCargoItem(item);
    const dwellMs = cargo ? 4 * HOUR_MS : 3 * HOUR_MS;
    if (inMs > nowMs + 10 * MIN_MS || nowMs - inMs > dwellMs) continue;
    const id = iataToIcaoFlight(item.flightId);
    if (!id) continue;
    const terminal = incheonTerminalLabel(item.terminalId ?? item.terminalid, gate);
    const orig = String(item.airportCode || item.airport || "").trim();
    const arrLabel = cargo ? "Cargo Arrived" : "Arrived";
    const status = orig ? `${arrLabel} ← ${orig}` : arrLabel;
    candidates.push({
      priority: 1,
      sortMs: inMs,
      entry: {
        ident: id.ident,
        iata: id.iata,
        operator: id.operator,
        registration: resolveRegistration(item),
        aircraftType: iataSubtypeToIcao(item.aircraftSubtype),
        terminal,
        gate,
        since: new Date(inMs).toISOString(),
        until: new Date(inMs + dwellMs).toISOString(),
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
 * bidirectionally enriching airframe type, registration, terminal, and status without
 * discarding any FlightAware or official gate/stand.
 */
export function mergeGateboards(faBoard, officialBoard, limit = MAX_MERGED_GATEBOARD) {
  const faParked = Array.isArray(faBoard?.parked) ? faBoard.parked : [];
  const offParked = Array.isArray(officialBoard?.parked) ? officialBoard.parked : [];
  const offTaxiOnly = Array.isArray(officialBoard?.taxiing) ? officialBoard.taxiing : [];
  if (offParked.length === 0 && offTaxiOnly.length === 0) return faBoard;
  if (faParked.length === 0) return officialBoard;
  const offSrc = String(officialBoard?.source || "incheon");
  const mergedSrc = faBoard?.source && faBoard.source !== "none" ? `flightaware+${offSrc}` : offSrc;

  const faByGate = new Map();
  const faByFlight = new Map();
  for (const f of faParked) {
    const gk = normalizeGateKey(f.gate);
    const fk = normalizeFlightKey(f);
    if (gk && !faByGate.has(gk)) faByGate.set(gk, f);
    if (fk && !faByFlight.has(fk)) faByFlight.set(fk, f);
  }

  const offByGate = new Map();
  const offByFlight = new Map();
  for (const o of offParked) {
    const gk = normalizeGateKey(o.gate);
    const fk = normalizeFlightKey(o);
    if (gk && !offByGate.has(gk)) offByGate.set(gk, o);
    if (fk && !offByFlight.has(fk)) offByFlight.set(fk, o);
  }

  const merged = [];
  const usedGates = new Set();
  const usedFlights = new Set();

  // 1. FlightAware-confirmed gates first, enriched with official aircraftType/registration/terminal/status
  for (const f of faParked) {
    const gk = normalizeGateKey(f.gate);
    const fk = normalizeFlightKey(f);
    const off = offByFlight.get(fk) || offByGate.get(gk) || null;
    if (gk) usedGates.add(gk);
    if (fk) usedFlights.add(fk);
    merged.push({
      ...f,
      registration: f.registration || off?.registration || null,
      aircraftType: f.aircraftType || off?.aircraftType || null,
      terminal: f.terminal || off?.terminal || null,
      status: f.status || off?.status || null,
      source: off ? mergedSrc : "flightaware",
    });
  }

  // 2. Remaining official gates & cargo/remote stands (with real aircraftType + registration when provided)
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
      source: faMatch ? mergedSrc : offSrc,
    });
  }

  // 3. Merge real taxiing flights from both boards (deduplicated per flight, bidirectional metadata enrichment)
  const faTaxi = Array.isArray(faBoard?.taxiing) ? faBoard.taxiing : [];
  const offTaxi = Array.isArray(officialBoard?.taxiing) ? officialBoard.taxiing : [];
  const offTaxiByFlight = new Map();
  for (const t of offTaxi) {
    const fk = normalizeFlightKey(t);
    if (fk && !offTaxiByFlight.has(fk)) offTaxiByFlight.set(fk, t);
  }
  const mergedTaxi = [];
  const seenTaxi = new Set();
  for (const t of faTaxi) {
    const fk = normalizeFlightKey(t);
    const off = fk ? offTaxiByFlight.get(fk) : null;
    if (fk) seenTaxi.add(fk);
    mergedTaxi.push({
      ...t,
      registration: t.registration || off?.registration || null,
      aircraftType: t.aircraftType || off?.aircraftType || null,
    });
  }
  for (const t of offTaxi) {
    const fk = normalizeFlightKey(t);
    if (fk && seenTaxi.has(fk)) continue;
    if (fk) seenTaxi.add(fk);
    mergedTaxi.push(t);
  }

  return {
    airport: faBoard?.airport || officialBoard?.airport || "RKSI",
    source: mergedSrc,
    boardAgeSec: faBoard?.boardAgeSec ?? 0,
    parked: merged.slice(0, limit),
    matches: merged.length,
    ...(mergedTaxi.length > 0 ? { taxiing: mergedTaxi.slice(0, 30) } : {}),
  };
}

function extractItems(json) {
  const code = json?.response?.header?.resultCode;
  if (code && code !== "00") return null;
  const items = json?.response?.body?.items;
  if (Array.isArray(items)) return items;
  if (items && Array.isArray(items.item)) return items.item;
  if (items === "" || items == null) return [];
  return [];
}

/**
 * Fetches & edge-caches one IIAC feed independently with stale-while-error retention
 * (1 h store, configurable fresh TTL, 60 s failure retry backoff) so an intermittent
 * data.go.kr timeout on one feed never wipes out the rest of the gateboard.
 */
async function fetchIncheonFeed(context, cache, cacheTag, url, freshTtlMs, nowMs) {
  const cacheKey = new Request(`https://livediorama.internal/${cacheTag}`, { method: "GET" });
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

  const fresh = prev.fetchedAt > 0 && nowMs - prev.fetchedAt < freshTtlMs;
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
    if (items === null) throw new Error("api_error_code");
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
 * Fetches & edge-caches the official Incheon unified flight board (statusOfAllFltDeOdp:
 * Passenger + Cargo with real aircraftSubtype, registration, and stand/gate), with
 * automatic fallback to StatusOfPassengerFlightsOdp if both primary passenger feeds fail.
 */
export async function fetchIncheonOfficialGateboard(context, apiKey, nowMs = Date.now()) {
  if (!apiKey) return null;
  const cache = caches.default;
  const encodedKey = apiKey.includes("%") ? apiKey : encodeURIComponent(apiKey);
  const { searchDate, fromTime, toTime } = incheonTimeWindowKst(nowMs);

  const mkAllUrl = (op, poc) =>
    `${ICN_ALL_BASE}/${op}?serviceKey=${encodedKey}&pageNo=1&numOfRows=500&searchdtCode=E&searchDate=${searchDate}&searchFrom=${fromTime}&searchTo=${toTime}&passengerOrCargo=${poc}&type=json`;

  try {
    const [depP, arrP, depC, arrC] = await Promise.all([
      fetchIncheonFeed(context, cache, "icn-all-dep-p-v1", mkAllUrl("getFltDeparturesDeOdp", "P"), ICN_PASSENGER_FRESH_TTL_MS, nowMs),
      fetchIncheonFeed(context, cache, "icn-all-arr-p-v1", mkAllUrl("getFltArrivalsDeOdp", "P"), ICN_PASSENGER_FRESH_TTL_MS, nowMs),
      fetchIncheonFeed(context, cache, "icn-all-dep-c-v1", mkAllUrl("getFltDeparturesDeOdp", "C"), ICN_CARGO_FRESH_TTL_MS, nowMs),
      fetchIncheonFeed(context, cache, "icn-all-arr-c-v1", mkAllUrl("getFltArrivalsDeOdp", "C"), ICN_CARGO_FRESH_TTL_MS, nowMs),
    ]);

    let depItems = [...depP, ...depC];
    let arrItems = [...arrP, ...arrC];

    // Automatic fallback to StatusOfPassengerFlightsOdp (separate 1,000/day quota) if primary passenger feeds are empty
    if (depP.length === 0 && arrP.length === 0) {
      const legacyDepUrl = `${ICN_LEGACY_BASE}/getPassengerDeparturesOdp?serviceKey=${encodedKey}&type=json&lang=E&from_time=${fromTime}&to_time=${toTime}`;
      const legacyArrUrl = `${ICN_LEGACY_BASE}/getPassengerArrivalsOdp?serviceKey=${encodedKey}&type=json&lang=E&from_time=${fromTime}&to_time=${toTime}`;
      const [legDep, legArr] = await Promise.all([
        fetchIncheonFeed(context, cache, "icn-official-dep-v2", legacyDepUrl, ICN_LEGACY_FRESH_TTL_MS, nowMs),
        fetchIncheonFeed(context, cache, "icn-official-arr-v2", legacyArrUrl, ICN_LEGACY_FRESH_TTL_MS, nowMs),
      ]);
      depItems = [...legDep, ...depC];
      arrItems = [...legArr, ...arrC];
    }

    if (depItems.length === 0 && arrItems.length === 0) return null;
    return parseIncheonGateboard(depItems, arrItems, nowMs);
  } catch {
    return null;
  }
}
