/**
 * London St Pancras live rail parsers (pure functions, unit-tested in tests/uk-rail.test.ts).
 *
 * Sources merged into one /api/rail payload:
 * - Realtime Trains NG API (data.rtt.io, Network Rail gb-nr namespace): National Rail
 *   main-line calls at St Pancras International (CRS STP; the location group also covers the
 *   Thameslink box STPXBOX and the HS1 domestic platforms STPADOM), i.e. Thameslink, EMR and
 *   Southeastern high speed. Times come as London local wall-clock without offset.
 * - TfL Unified API: King's Cross St Pancras Underground arrivals (940GZZLUKSX).
 *
 * Output records follow src/adapters/live-rail.ts LiveRailRecord. lineCode values are chosen to
 * match the seeded corridor lineCodes in public/scenes/london-st-pancras/data/sample-trains.json
 * (Eurostar, LNER, HS1, EMR, Thameslink, Victoria, Piccadilly) because CorridorEntityStore pass 2
 * matches live trains to tracks by lineCode similarity.
 */

/** Last Sunday of a month (UTC date number). */
function lastSundayUtc(year, monthIndex) {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  return lastDay.getUTCDate() - lastDay.getUTCDay();
}

/** True when the UTC instant falls inside British Summer Time (last Sun Mar 01:00Z .. last Sun Oct 01:00Z). */
export function isBritishSummerTime(utcMs) {
  const y = new Date(utcMs).getUTCFullYear();
  const start = Date.UTC(y, 2, lastSundayUtc(y, 2), 1, 0, 0);
  const end = Date.UTC(y, 9, lastSundayUtc(y, 9), 1, 0, 0);
  return utcMs >= start && utcMs < end;
}

/**
 * Parse an RTT StandardisedDateTime. Values with Z/offset are absolute; values without an offset
 * are London local time (GMT in winter, BST = UTC+1 in summer). Returns epoch ms or null.
 */
export function londonLocalToEpochMs(value) {
  const s = String(value || "").trim();
  if (!s) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  // Wall-clock -> UTC: try the BST interpretation first, keep it only if that instant is in BST.
  const bstGuess = asUtc - 3600_000;
  return isBritishSummerTime(bstGuess) ? bstGuess : asUtc;
}

const RTT_OPERATOR_LINE = {
  TL: "Thameslink",
  EM: "EMR",
  SE: "HS1",
  ES: "Eurostar",
  GR: "LNER",
};

/** Map an RTT/ATOC operator code to the St Pancras corridor lineCode. */
export function rttLineCode(operatorCode, operatorName) {
  const code = String(operatorCode || "").toUpperCase();
  if (RTT_OPERATOR_LINE[code]) return RTT_OPERATOR_LINE[code];
  const name = String(operatorName || "");
  if (/thameslink/i.test(name)) return "Thameslink";
  if (/east midlands/i.test(name)) return "EMR";
  if (/southeastern/i.test(name)) return "HS1";
  if (/eurostar/i.test(name)) return "Eurostar";
  if (/london north eastern|\blner\b/i.test(name)) return "LNER";
  return name || code || "National Rail";
}

function bestTime(t) {
  if (!t || typeof t !== "object") return null;
  return (
    londonLocalToEpochMs(t.realtimeActual) ??
    londonLocalToEpochMs(t.realtimeForecast) ??
    londonLocalToEpochMs(t.realtimeEstimate) ??
    londonLocalToEpochMs(t.scheduleAdvertised) ??
    londonLocalToEpochMs(t.scheduleInternal)
  );
}

function lateMinutes(t) {
  if (!t || typeof t !== "object") return null;
  if (Number.isFinite(t.realtimeAdvertisedLateness)) return t.realtimeAdvertisedLateness;
  const sched = londonLocalToEpochMs(t.scheduleAdvertised) ?? londonLocalToEpochMs(t.scheduleInternal);
  const live = londonLocalToEpochMs(t.realtimeActual) ?? londonLocalToEpochMs(t.realtimeForecast);
  if (sched == null || live == null) return null;
  return Math.round((live - sched) / 60000);
}

function lastDescription(list) {
  if (!Array.isArray(list) || list.length === 0) return "";
  const loc = list[list.length - 1]?.location;
  return String(loc?.description || "").trim();
}

const SKIP_DISPLAY = new Set(["CANCELLED", "DIVERTED", "PASS"]);

/**
 * Parse an RTT /gb-nr/location line-up into LiveRailRecord[] (nearest first).
 * Drops passes, cancellations, departed trains and anything more than 60 min out.
 * opts (defaults = St Pancras International):
 * - stationRe: destination names that mean "this station" (terminating trains are labelled by origin)
 * - stationLabel / defaultPlatform: text used for those labels and when RTT has no platform
 * - operators: keep only these lineCodes (e.g. ["LNER"] at King's Cross, where only LNER has a corridor)
 */
export function parseRttLocationLineUp(data, nowMs = Date.now(), limit = 8, opts = {}) {
  const stationRe = opts.stationRe || /st\.?\s*pancras/i;
  const stationLabel = opts.stationLabel || "St Pancras";
  const defaultPlatform = opts.defaultPlatform || "St Pancras International";
  const keep = Array.isArray(opts.operators) ? new Set(opts.operators) : null;
  const services = Array.isArray(data?.services) ? data.services : [];
  const out = [];
  for (const s of services) {
    const td = s?.temporalData || {};
    const displayAs = td.displayAs == null ? "PASS" : String(td.displayAs);
    if (SKIP_DISPLAY.has(displayAs)) continue;
    const meta = s?.scheduleMetadata || {};
    if (meta.inPassengerService === false) continue;
    const arr = td.arrival;
    const dep = td.departure;
    if (arr?.isCancelled && (!dep || dep.isCancelled)) continue;
    if (dep?.realtimeActual) continue; // already left St Pancras
    const arrMs = bestTime(arr);
    const depMs = bestTime(dep);
    if (depMs != null && depMs < nowMs - 60_000) continue;
    if (depMs == null && arrMs != null && arrMs < nowMs - 300_000) continue; // terminated a while ago
    const refMs = arrMs ?? depMs;
    if (refMs == null) continue;
    const etaSec = Math.max(0, Math.round((refMs - nowMs) / 1000));
    if (etaSec > 3600) continue;

    const opCode = meta.operator?.code;
    const opName = String(meta.operator?.name || opCode || "National Rail").trim();
    const lineCode = rttLineCode(opCode, opName);
    if (keep && !keep.has(lineCode)) continue;
    const origin = lastDescription(s.origin);
    let destination = lastDescription(s.destination) || "London";
    if (stationRe.test(destination) && origin) destination = `${origin} → ${stationLabel}`;
    const head = String(meta.trainReportingIdentity || meta.identity || "").trim();
    const plat = s?.locationMetadata?.platform;
    const platCode = String(plat?.forecast || plat?.actual || plat?.planned || "").trim();
    const late = lateMinutes(arr) ?? lateMinutes(dep) ?? 0;
    const uid = String(meta.uniqueIdentity || `${meta.identity || head}-${meta.departureDate || ""}`);

    out.push({
      id: `rtt-${uid.replace(/^gb-nr:/, "").replace(/[^A-Za-z0-9-]/g, "-")}`.slice(0, 40),
      lineCode,
      name: `${opName}${head ? ` ${head}` : ""} (${destination})`,
      destination,
      platform: platCode ? `Platform ${platCode}` : defaultPlatform,
      etaSec,
      delayMin: Math.max(0, Math.round(late)),
      source: "rtt",
    });
  }
  out.sort((a, b) => a.etaSec - b.etaSec);
  return out.slice(0, limit);
}

/**
 * Map a TfL Underground line name to the St Pancras corridor lineCode.
 *
 * Every Tube line keeps its own code. Folding Circle, Metropolitan, Hammersmith & City and
 * Northern into one "Thameslink" code put their departures onto Thameslink's single below-ground
 * corridor and, once that was full, onto the Eurostar surface approaches.
 */
export function tflLineCode(lineName) {
  const n = String(lineName || "");
  if (/victoria/i.test(n)) return "Victoria";
  if (/piccadilly/i.test(n)) return "Piccadilly";
  if (/hammersmith\s*(&|and)\s*city/i.test(n)) return "Hammersmith & City";
  if (/circle/i.test(n)) return "Circle";
  if (/metropolitan/i.test(n)) return "Metropolitan";
  if (/northern/i.test(n)) return "Northern";
  if (/thameslink/i.test(n)) return "Thameslink";
  return n.trim() || "Underground";
}

/** Parse TfL StopPoint Arrivals into LiveRailRecord[] (one per vehicle, nearest first). */
export function parseTflArrivals(list, limit = 6) {
  if (!Array.isArray(list)) return [];
  const sorted = [...list].sort((a, b) => (a?.timeToStation ?? 9999) - (b?.timeToStation ?? 9999));
  const seen = new Set();
  const out = [];
  for (const item of sorted) {
    const vid = String(item?.vehicleId || item?.id || "");
    const lineName = String(item?.lineName || item?.lineId || "Tube").trim();
    const key = `${lineName}-${vid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const dest = String(item?.destinationName || item?.towards || "London")
      .replace(/\s*Underground Station$/i, "")
      .trim();
    out.push({
      id: `tfl-${item?.id || key}`.slice(0, 40),
      lineCode: tflLineCode(lineName),
      name: `TfL ${lineName} #${vid.slice(0, 4)} (${dest})`,
      destination: dest,
      platform: String(item?.platformName || "King's Cross St Pancras").trim(),
      etaSec: Math.max(0, Math.round(Number(item?.timeToStation || 0))),
      delayMin: 0,
      source: "tfl",
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Merge main-line and Underground records. National Rail trains go first so that
 * CorridorEntityStore pass 3 (fill leftovers in array order) gives surface tracks to surface trains.
 */
export function mergeStPancras(rail, tube) {
  const r = Array.isArray(rail) ? rail : [];
  const t = Array.isArray(tube) ? tube : [];
  return [...r, ...t];
}

/** Short, secret-free failure reason for sourcesErr. */
export function sourceErrorReason(prefix, err) {
  const msg = String(err?.message || "");
  if (new RegExp(`^${prefix}_[a-z0-9_]+$`, "i").test(msg)) return msg;
  const name = String(err?.name || "error").replace(/[^A-Za-z]/g, "");
  return `${prefix}_${name || "error"}`.toLowerCase();
}

/**
 * Re-base cached records to "now": etaSec was measured at `atMs`. Trains whose call is more than
 * 60 s in the past are dropped (they have left or terminated); the rest count down.
 */
export function ageRailRecords(trains, atMs, nowMs = Date.now()) {
  if (!Array.isArray(trains)) return [];
  const elapsed = Number.isFinite(atMs) ? Math.max(0, Math.round((nowMs - atMs) / 1000)) : 0;
  if (elapsed === 0) return trains;
  const out = [];
  for (const t of trains) {
    const base = Number(t?.etaSec ?? 0);
    // etaSec 0 = already at the platform when measured (dwelling until its departure): keep it.
    const eta = base - elapsed;
    if (base > 0 && eta < -60) continue;
    out.push({ ...t, etaSec: Math.max(0, eta) });
  }
  return out;
}
