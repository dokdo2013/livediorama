/**
 * Official free public airport AODB / FIDS live gateboard & taxiing adapters for global hubs:
 *   - Tokyo Haneda (RJTT / tokyo-haneda):       tokyo-haneda.com official 4-feed JSON (int+dom dep/arr)
 *   - London Heathrow (EGLL / london-heathrow):  api-dp-prod.dp.heathrow.com/pihub/flights (dep/arr + TX status!)
 *   - Frankfurt (EDDF / frankfurt-airport):      frankfurt-airport.com _jcr_content.flights.json (ac+reg+gate!)
 *   - Dubai (OMDB / dubai-airport):              dubaiairports.ae flights-data.json (AODB stands + EOBT!)
 *
 * All adapters are pure, unit-testable parsers + independent edge-cached fetchers with 1h
 * stale-while-error retention, 60s failure retry backoff, fast timeouts, and $0 API cost.
 */

import { iataSubtypeToIcao, iataToIcaoFlight, MAX_MERGED_GATEBOARD } from "./_incheon_flights.js";

const HOUR_MS = 3600 * 1000;
const MIN_MS = 60 * 1000;
const JST_OFFSET_MS = 9 * HOUR_MS;
const STORE_TTL_SEC = 3600;
const FAIL_BACKOFF_MS = 60 * 1000;
const FEED_TIMEOUT_MS = 6500;
const DXB_TIMEOUT_MS = 9000;

/** Extra European & Middle-East airline IATA -> ICAO mappings for FRA / LHR / DXB callsigns. */
const EXTRA_IATA_TO_ICAO = {
  LH: "DLH", LX: "SWR", OS: "AUA", EW: "EWG", DE: "CFG", "4Y": "OCN", EN: "DLA",
  BA: "BAW", VS: "VIR", EI: "EIN", U2: "EZY", EJU: "EJU", FR: "RYR", LS: "EXS",
  AF: "AFR", KL: "KLM", IB: "IBE", VY: "VLG", TP: "TAP", SK: "SAS", DY: "NOZ",
  SN: "BEL", A3: "AEE", JU: "ASL", OU: "CTN", BT: "BTI", RO: "ROT", OK: "CSA",
  TK: "THY", PC: "PGT", XQ: "SXS",
  EK: "UAE", FZ: "FDB", EY: "ETD", QR: "QTR", WY: "OMA", GF: "GFA", KU: "KAC",
  SV: "SVA", RJ: "RJA", ME: "MEA", XY: "KNE", G9: "ABY", J9: "JZR",
  NH: "ANA", JL: "JAL", BC: "SKY", HD: "ADO", "7G": "SFJ", "6J": "SNJ", GK: "JJP",
  NU: "JTA", FW: "IBX",
  AI: "AIC", "6E": "IGO", IX: "AXB", UK: "VTI", PK: "PIA", BG: "BBC", UL: "ALK",
  SA: "SAA", ET: "ETH", KQ: "KQA", MS: "MSR", AT: "RAM",
  B6: "JBU", WN: "SWA", AS: "ASA", WS: "WJA", AM: "AMX", LA: "LAN", AV: "AVA",
};

function normGateKey(g) {
  return String(g || "").trim().toUpperCase().replace(/\s+/g, "").replace(/^(\D*)0+(\d)/, "$1$2");
}

function normFlightKey(entry) {
  const iata = String(entry?.iata || "").replace(/\s+/g, "").toUpperCase();
  if (iata) return iata;
  return String(entry?.ident || "").replace(/\s+/g, "").toUpperCase();
}

function resolveFlightIds(rawIata, explicitIcao = "", explicitOp = "") {
  const cleanIcao = String(explicitIcao || "").replace(/\s+/g, "").toUpperCase();
  const cleanIata = String(rawIata || "").replace(/\s+/g, "").toUpperCase();
  if (cleanIcao) {
    const m = cleanIata.match(/^([A-Z0-9]{2})0*(\d+[A-Z]?)$/);
    const op = String(explicitOp || (m ? m[1] : cleanIcao.slice(0, 3))).trim().toUpperCase();
    return {
      ident: cleanIcao.replace(/^([A-Z]{3})0+(\d)/, "$1$2"),
      iata: m ? `${m[1]}${m[2]}` : (cleanIata || cleanIcao),
      operator: op,
    };
  }
  const m = cleanIata.match(/^([A-Z0-9]{2})0*(\d{1,4})([A-Z]?)$/);
  if (m) {
    const [, pfx, num, sfx] = m;
    const icaoPfx = EXTRA_IATA_TO_ICAO[pfx];
    if (icaoPfx) return { ident: `${icaoPfx}${num}${sfx}`, iata: `${pfx}${num}${sfx}`, operator: pfx };
    return iataToIcaoFlight(`${pfx}${num}${sfx}`);
  }
  return iataToIcaoFlight(cleanIata);
}

function dedupeParked(candidates, limit = MAX_MERGED_GATEBOARD) {
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.priority === 2) return a.sortMs - b.sortMs || a.entry.ident.localeCompare(b.entry.ident);
    return b.sortMs - a.sortMs || a.entry.ident.localeCompare(b.entry.ident);
  });
  const usedGates = new Set();
  const usedFlights = new Set();
  const parked = [];
  for (const c of candidates) {
    const gk = normGateKey(c.entry.gate);
    const fk = normFlightKey(c.entry);
    if (!gk || usedGates.has(gk) || usedFlights.has(fk)) continue;
    usedGates.add(gk);
    usedFlights.add(fk);
    parked.push(c.entry);
    if (parked.length >= limit) break;
  }
  return parked;
}

function dedupeTaxiing(list, limit = 30) {
  const seen = new Set();
  const out = [];
  for (const e of list) {
    const fk = normFlightKey(e);
    if (!fk || seen.has(fk)) continue;
    seen.add(fk);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. TOKYO HANEDA (RJTT) — tokyo-haneda.com official 4-feed JSON
// ---------------------------------------------------------------------------

function parseJstTime(raw, nowMs) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  // "2026/12/07 15:11:00"
  const m1 = s.match(/^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2})/);
  if (m1) {
    return Date.UTC(+m1[1], +m1[2] - 1, +m1[3], +m1[4], +m1[5]) - JST_OFFSET_MS;
  }
  const digits = s.replace(/[^0-9]/g, "");
  if (digits.length === 12) {
    return Date.UTC(+digits.slice(0, 4), +digits.slice(4, 6) - 1, +digits.slice(6, 8), +digits.slice(8, 10), +digits.slice(10, 12)) - JST_OFFSET_MS;
  }
  if (digits.length === 4) {
    const h = +digits.slice(0, 2);
    const mi = +digits.slice(2, 4);
    if (h > 23 || mi > 59) return NaN;
    const jst = new Date(nowMs + JST_OFFSET_MS);
    let best = NaN;
    let bestDiff = Infinity;
    for (const d of [-1, 0, 1]) {
      const c = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() + d, h, mi) - JST_OFFSET_MS;
      const diff = Math.abs(c - nowMs);
      if (diff < bestDiff) { bestDiff = diff; best = c; }
    }
    return best;
  }
  return NaN;
}

function hanedaFlightIds(item) {
  const al = Array.isArray(item?.["航空会社"]) ? item["航空会社"][0] : null;
  if (!al) return null;
  const icao = String(al["ＡＬコード"] || "").trim().toUpperCase();
  const num = String(al["便名"] || "").trim().replace(/^0+(?=\d)/, "");
  if (!icao || !num) return null;
  return { ident: `${icao}${num}`, iata: `${icao}${num}`, operator: icao };
}

export function parseHanedaGateboard(intDep, intArr, domDep, domArr, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];
  const taxiing = [];

  const handleDeps = (items) => {
    for (const it of Array.isArray(items) ? items : []) {
      const id = hanedaFlightIds(it);
      if (!id) continue;
      const rawGate = String(it["スポット番号"] || it["ゲート番号コード"] || it["ゲート英名称"] || "").trim();
      const gate = normGateKey(rawGate);
      if (!gate) continue;
      const remark = String(it["備考英名称"] || it["備考和名称"] || "").trim();
      const rk = remark.toLowerCase();
      if (rk.includes("cancel") || rk.includes("欠航")) continue;
      const outMs = parseJstTime(it["ATD"] || it["AT"] || it["変更時刻"] || it["ETD"] || it["定刻"], nowMs);
      if (!Number.isFinite(outMs)) continue;
      const terminal = String(it["ターミナル区分"] || "").trim() || null;
      const dest = String(it["行先地空港コード"] || "").trim();
      const aircraftType = iataSubtypeToIcao(it["機種コード"]);

      const departed = rk.includes("departed") || rk.includes("boardingcomplete") || Boolean(String(it["ATD"] || "").trim());
      if (departed) {
        if (outMs <= nowMs + 2 * MIN_MS && nowMs - outMs <= 11 * MIN_MS) {
          taxiing.push({
            ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
            terminal, gate, direction: "outbound",
            since: new Date(outMs).toISOString(), until: new Date(outMs + 11 * MIN_MS).toISOString(),
            status: dest ? `Taxiing Out → ${dest}` : "Taxiing Out",
            source: "haneda",
          });
        }
        continue;
      }
      if (outMs < nowMs - 20 * MIN_MS || outMs > nowMs + 2 * HOUR_MS) continue;
      const status = remark ? (dest ? `${remark} → ${dest}` : remark) : (dest ? `Gate Open → ${dest}` : "At Gate");
      candidates.push({
        priority: 2, sortMs: outMs,
        entry: {
          ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
          terminal, gate, since: new Date(outMs - 2 * HOUR_MS).toISOString(), until: new Date(outMs).toISOString(),
          status, source: "haneda",
        },
      });
    }
  };

  const handleArrs = (items) => {
    for (const it of Array.isArray(items) ? items : []) {
      const id = hanedaFlightIds(it);
      if (!id) continue;
      const rawGate = String(it["スポット番号"] || it["ゲート番号コード"] || "").trim();
      const gate = normGateKey(rawGate);
      if (!gate) continue;
      const remark = String(it["備考英名称"] || it["備考和名称"] || "").trim();
      const rk = remark.toLowerCase();
      if (rk.includes("cancel") || rk.includes("欠航")) continue;
      const inMs = parseJstTime(it["ATA"] || it["AT"] || it["変更時刻"] || it["ETA"] || it["定刻"], nowMs);
      if (!Number.isFinite(inMs)) continue;
      const terminal = String(it["ターミナル区分"] || "").trim() || null;
      const orig = String(it["出発地空港コード"] || "").trim();
      const aircraftType = iataSubtypeToIcao(it["機種コード"]);

      if (rk.includes("arriving") || rk.includes("landing")) {
        if (nowMs - inMs <= 10 * MIN_MS && inMs - nowMs <= 6 * MIN_MS) {
          const startMs = Math.min(inMs, nowMs - 60 * 1000);
          taxiing.push({
            ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
            terminal, gate, direction: "inbound",
            since: new Date(startMs).toISOString(), until: new Date(startMs + 9 * MIN_MS).toISOString(),
            status: orig ? `Taxiing In ← ${orig}` : "Taxiing In",
            source: "haneda",
          });
        }
        continue;
      }
      const arrived = rk.includes("arrived") || rk.includes("baggage") || rk.includes("exit") || rk.includes("到着") || rk.includes("手荷物") || Boolean(String(it["ATA"] || "").trim());
      if (!arrived) continue;
      if (inMs > nowMs + 10 * MIN_MS || nowMs - inMs > 2.5 * HOUR_MS) continue;
      candidates.push({
        priority: 1, sortMs: inMs,
        entry: {
          ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
          terminal, gate, since: new Date(inMs).toISOString(), until: new Date(inMs + 2.5 * HOUR_MS).toISOString(),
          status: orig ? `Arrived ← ${orig}` : "Arrived",
          source: "haneda",
        },
      });
    }
  };

  handleDeps(intDep);
  handleDeps(domDep);
  handleArrs(intArr);
  handleArrs(domArr);

  const parked = dedupeParked(candidates, limit);
  const taxi = dedupeTaxiing(taxiing);
  return {
    airport: "RJTT",
    source: parked.length > 0 || taxi.length > 0 ? "haneda" : "none",
    parked,
    matches: parked.length,
    ...(taxi.length > 0 ? { taxiing: taxi } : {}),
  };
}

// ---------------------------------------------------------------------------
// 2. LONDON HEATHROW (EGLL) — api-dp-prod.dp.heathrow.com/pihub/flights
// ---------------------------------------------------------------------------

function parseLhrUtc(iso) {
  const s = String(iso || "").trim();
  if (!s) return NaN;
  return Date.parse(s.endsWith("Z") || /[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

export function parseHeathrowGateboard(depItems, arrItems, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];
  const taxiing = [];

  for (const raw of Array.isArray(depItems) ? depItems : []) {
    const fs = raw?.flightService;
    if (!fs || fs.codeShareStatus === "CODESHARE_MARKETING_FLIGHT") continue;
    const mv = fs.aircraftMovement;
    const ports = mv?.route?.portsOfCall || [];
    const origin = ports.find((p) => p.portOfCallType === "ORIGIN");
    const dest = ports.find((p) => p.portOfCallType === "DESTINATION");
    const fac = origin?.airportFacility;
    const gateNum = fac?.terminalFacility?.gateFacility?.gateNumber || "";
    const standNum = fac?.standFacility?.standNumber || fac?.standFacility?.provisionalStandNumber || "";
    const gate = normGateKey(gateNum || standNum);
    if (!gate) continue;
    const st = (mv?.aircraftMovementStatus || [])[0] || {};
    const code = String(st.statusCode || "").toUpperCase();
    if (code === "CX" || code === "DV") continue;
    const times = origin?.operatingTimes || {};
    const outMs = parseLhrUtc(times.actual?.utc || times.estimated?.utc || times.scheduled?.utc);
    if (!Number.isFinite(outMs)) continue;
    const id = resolveFlightIds(fs.iataFlightIdentifier, fs.icaoFlightIdentifier, fs.airlineParty?.iataIdentifier);
    if (!id) continue;
    const aircraftType = iataSubtypeToIcao(fs.aircraftTransport?.icaoTypeCode || fs.aircraftTransport?.iataTypeCode);
    const terminal = String(fac?.terminalFacility?.code || "").trim() || null;
    const destCode = String(dest?.airportFacility?.iataIdentifier || "").trim();

    // Heathrow explicitly reports TX ("Taxied") and AB ("Departed")!
    if (code === "TX" || code === "AB") {
      if (code === "TX" || (outMs <= nowMs + 2 * MIN_MS && nowMs - outMs <= 11 * MIN_MS)) {
        const startMs = code === "TX" ? Math.min(outMs, nowMs - 60 * 1000) : outMs;
        taxiing.push({
          ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
          terminal, gate, direction: "outbound",
          since: new Date(startMs).toISOString(), until: new Date(startMs + 11 * MIN_MS).toISOString(),
          status: destCode ? `Taxied → ${destCode}` : (st.message || "Taxied"),
          source: "heathrow",
        });
      }
      continue;
    }
    if (outMs < nowMs - 20 * MIN_MS || outMs > nowMs + 2 * HOUR_MS) continue;
    const label = st.message || (destCode ? `At Gate → ${destCode}` : "At Gate");
    candidates.push({
      priority: 2, sortMs: outMs,
      entry: {
        ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
        terminal, gate, since: new Date(outMs - 2 * HOUR_MS).toISOString(), until: new Date(outMs).toISOString(),
        status: label, source: "heathrow",
      },
    });
  }

  for (const raw of Array.isArray(arrItems) ? arrItems : []) {
    const fs = raw?.flightService;
    if (!fs || fs.codeShareStatus === "CODESHARE_MARKETING_FLIGHT") continue;
    const mv = fs.aircraftMovement;
    const ports = mv?.route?.portsOfCall || [];
    const orig = ports.find((p) => p.portOfCallType === "ORIGIN");
    const dest = ports.find((p) => p.portOfCallType === "DESTINATION");
    const fac = dest?.airportFacility;
    const gateNum = fac?.terminalFacility?.gateFacility?.gateNumber || "";
    const standNum = fac?.standFacility?.standNumber || fac?.standFacility?.provisionalStandNumber || "";
    const gate = normGateKey(gateNum || standNum);
    if (!gate) continue;
    const st = (mv?.aircraftMovementStatus || [])[0] || {};
    const code = String(st.statusCode || "").toUpperCase();
    if (code !== "LD" && code !== "FB" && code !== "LB" && code !== "AR") continue;
    const times = dest?.operatingTimes || {};
    const inMs = parseLhrUtc(times.actual?.utc || times.estimated?.utc || times.scheduled?.utc);
    if (!Number.isFinite(inMs)) continue;
    const id = resolveFlightIds(fs.iataFlightIdentifier, fs.icaoFlightIdentifier, fs.airlineParty?.iataIdentifier);
    if (!id) continue;
    const aircraftType = iataSubtypeToIcao(fs.aircraftTransport?.icaoTypeCode || fs.aircraftTransport?.iataTypeCode);
    const terminal = String(fac?.terminalFacility?.code || "").trim() || null;
    const origCode = String(orig?.airportFacility?.iataIdentifier || "").trim();

    if (code === "LD" && nowMs - inMs >= 0 && nowMs - inMs <= 9 * MIN_MS) {
      taxiing.push({
        ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
        terminal, gate, direction: "inbound",
        since: new Date(inMs).toISOString(), until: new Date(inMs + 9 * MIN_MS).toISOString(),
        status: origCode ? `Taxiing In ← ${origCode}` : "Taxiing In",
        source: "heathrow",
      });
      continue;
    }
    if (inMs > nowMs + 10 * MIN_MS || nowMs - inMs > 2.5 * HOUR_MS) continue;
    candidates.push({
      priority: 1, sortMs: inMs,
      entry: {
        ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType,
        terminal, gate, since: new Date(inMs).toISOString(), until: new Date(inMs + 2.5 * HOUR_MS).toISOString(),
        status: origCode ? `Landed ← ${origCode}` : (st.message || "Landed"),
        source: "heathrow",
      },
    });
  }

  const parked = dedupeParked(candidates, limit);
  const taxi = dedupeTaxiing(taxiing);
  return {
    airport: "EGLL",
    source: parked.length > 0 || taxi.length > 0 ? "heathrow" : "none",
    parked,
    matches: parked.length,
    ...(taxi.length > 0 ? { taxiing: taxi } : {}),
  };
}

// ---------------------------------------------------------------------------
// 3. FRANKFURT (EDDF) — frankfurt-airport.com _jcr_content.flights.json
// ---------------------------------------------------------------------------

export function parseFrankfurtGateboard(depItems, arrItems, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];
  const taxiing = [];

  for (const it of Array.isArray(depItems) ? depItems : []) {
    if (!it || typeof it !== "object") continue;
    const gate = normGateKey(it.gate);
    if (!gate) continue;
    const statusRaw = String(it.status || "").trim();
    const sk = statusRaw.toLowerCase();
    if (sk.includes("cancel") || sk.includes("annull")) continue;
    const outMs = Date.parse(String(it.est || it.sched || ""));
    if (!Number.isFinite(outMs)) continue;
    const id = resolveFlightIds(it.fnr, "", it.al);
    if (!id) continue;
    const aircraftType = iataSubtypeToIcao(it.ac);
    const reg = String(it.reg || "").trim().toUpperCase() || null;
    const terminal = String(it.terminal || "").trim() || null;
    const dest = String(it.iata || it.apname || "").trim();

    if (sk.includes("depart") || sk.includes("gestartet") || sk.includes("airborne")) {
      if (outMs <= nowMs + 2 * MIN_MS && nowMs - outMs <= 11 * MIN_MS) {
        taxiing.push({
          ident: id.ident, iata: id.iata, operator: id.operator, registration: reg, aircraftType,
          terminal, gate, direction: "outbound",
          since: new Date(outMs).toISOString(), until: new Date(outMs + 11 * MIN_MS).toISOString(),
          status: dest ? `Taxiing Out → ${dest}` : "Taxiing Out",
          source: "frankfurt",
        });
      }
      continue;
    }
    if (outMs < nowMs - 20 * MIN_MS || outMs > nowMs + 2 * HOUR_MS) continue;
    candidates.push({
      priority: 2, sortMs: outMs,
      entry: {
        ident: id.ident, iata: id.iata, operator: id.operator, registration: reg, aircraftType,
        terminal, gate, since: new Date(outMs - 2 * HOUR_MS).toISOString(), until: new Date(outMs).toISOString(),
        status: statusRaw ? (dest ? `${statusRaw} → ${dest}` : statusRaw) : (dest ? `At Gate → ${dest}` : "At Gate"),
        source: "frankfurt",
      },
    });
  }

  for (const it of Array.isArray(arrItems) ? arrItems : []) {
    if (!it || typeof it !== "object") continue;
    const gate = normGateKey(it.gate);
    if (!gate) continue;
    const statusRaw = String(it.status || "").trim();
    const sk = statusRaw.toLowerCase();
    if (sk.includes("cancel") || sk.includes("annull")) continue;
    const inMs = Date.parse(String(it.est || it.sched || ""));
    if (!Number.isFinite(inMs)) continue;
    const id = resolveFlightIds(it.fnr, "", it.al);
    if (!id) continue;
    const aircraftType = iataSubtypeToIcao(it.ac);
    const reg = String(it.reg || "").trim().toUpperCase() || null;
    const terminal = String(it.terminal || "").trim() || null;
    const orig = String(it.iata || it.apname || "").trim();

    const onPos = sk.includes("auf position") || sk.includes("on position") || sk.includes("on block") || sk.includes("arrived");
    const justLanded = sk.includes("landed") || sk.includes("gelandet");
    if (!onPos && !justLanded) continue;
    if (justLanded && !onPos && nowMs - inMs >= 0 && nowMs - inMs <= 9 * MIN_MS) {
      taxiing.push({
        ident: id.ident, iata: id.iata, operator: id.operator, registration: reg, aircraftType,
        terminal, gate, direction: "inbound",
        since: new Date(inMs).toISOString(), until: new Date(inMs + 9 * MIN_MS).toISOString(),
        status: orig ? `Taxiing In ← ${orig}` : "Taxiing In",
        source: "frankfurt",
      });
      continue;
    }
    if (inMs > nowMs + 15 * MIN_MS || nowMs - inMs > 2.5 * HOUR_MS) continue;
    candidates.push({
      priority: 1, sortMs: inMs,
      entry: {
        ident: id.ident, iata: id.iata, operator: id.operator, registration: reg, aircraftType,
        terminal, gate, since: new Date(inMs).toISOString(), until: new Date(inMs + 2.5 * HOUR_MS).toISOString(),
        status: orig ? `On Stand ← ${orig}` : "On Stand",
        source: "frankfurt",
      },
    });
  }

  const parked = dedupeParked(candidates, limit);
  const taxi = dedupeTaxiing(taxiing);
  return {
    airport: "EDDF",
    source: parked.length > 0 || taxi.length > 0 ? "frankfurt" : "none",
    parked,
    matches: parked.length,
    ...(taxi.length > 0 ? { taxiing: taxi } : {}),
  };
}

// ---------------------------------------------------------------------------
// 4. DUBAI (OMDB) — dubaiairports.ae flights-data.json (A-CDM GST timestamps)
// ---------------------------------------------------------------------------

const GST_OFFSET_MS = 4 * HOUR_MS;

/** Dubai flights-data.json encodes local GST (UTC+4) timestamps with a trailing "Z". */
function parseDubaiGst(raw) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - GST_OFFSET_MS;
}

export function parseDubaiGateboard(flights, nowMs = Date.now(), limit = MAX_MERGED_GATEBOARD) {
  const candidates = [];
  const taxiing = [];

  for (const it of Array.isArray(flights) ? flights : []) {
    if (!it || typeof it !== "object") continue;
    const flag = String(it.arrivalDepartureFlag || "").trim().toUpperCase();
    const code = String(it.flightRemarksCode || "").trim().toUpperCase();
    if (code === "CXX" || code === "NOP") continue;
    const gateStr = String(it.gateNumber || "").trim();
    const posStr = String(it.aircraftParkingPosition || "").trim();
    const gate = normGateKey(flag === "A" ? (posStr || gateStr) : (gateStr || posStr));
    if (!gate) continue;
    const numMatch = String(it.flightNumber || "").match(/(\d+[A-Z]?)$/);
    const num = numMatch ? numMatch[1].replace(/^0+(?=\d)/, "") : "";
    const icaoPfx = String(it.airlineCode_icao || "").trim().toUpperCase();
    const iataPfx = String(it.airlineCode_iata || "").trim().toUpperCase();
    const explicitIcao = icaoPfx && num ? `${icaoPfx}${num}` : "";
    const id = resolveFlightIds(it.flightNumber, explicitIcao, iataPfx);
    if (!id) continue;
    const terminal = String(it.aircraftTerminal || "").trim() || null;

    if (flag === "D") {
      const actualOffMs = parseDubaiGst(it.actualOffBlockTime);
      const timeMs = Number.isFinite(actualOffMs)
        ? actualOffMs
        : parseDubaiGst(it.estimatedOffBlockTime || it.scheduledoffblockTime);
      if (!Number.isFinite(timeMs)) continue;
      const dest = String(it.destination_iata || it.destinationName || "").trim();
      if (code === "DEP" || Number.isFinite(actualOffMs)) {
        if (timeMs <= nowMs + 2 * MIN_MS && nowMs - timeMs <= 12 * MIN_MS) {
          taxiing.push({
            ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType: null,
            terminal, gate, direction: "outbound",
            since: new Date(timeMs).toISOString(), until: new Date(timeMs + 12 * MIN_MS).toISOString(),
            status: dest ? `Off-Block Taxi → ${dest}` : "Off-Block Taxi",
            source: "dubai",
          });
        }
        continue;
      }
      if (timeMs < nowMs - 20 * MIN_MS || timeMs > nowMs + 2 * HOUR_MS) continue;
      const stText = String(it.flightStatus || "At Gate").trim();
      candidates.push({
        priority: 2, sortMs: timeMs,
        entry: {
          ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType: null,
          terminal, gate, since: new Date(timeMs - 2 * HOUR_MS).toISOString(), until: new Date(timeMs).toISOString(),
          status: dest ? `${stText} → ${dest}` : stText,
          source: "dubai",
        },
      });
    } else if (flag === "A") {
      const landMs = parseDubaiGst(it.actualLandingTime);
      const onBlockMs = parseDubaiGst(it.actualOnBlockTime);
      const estOnMs = parseDubaiGst(it.estimatedOnBlockTime || it.scheduledOnblockTime);
      const orig = String(it.origin_iata || it.originName || "").trim();

      // True A-CDM taxi-in: landed (ALDT) but not yet on-block (AIBT)
      if (Number.isFinite(landMs) && !Number.isFinite(onBlockMs)) {
        if (landMs <= nowMs + 2 * MIN_MS && nowMs - landMs <= 12 * MIN_MS) {
          taxiing.push({
            ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType: null,
            terminal, gate, direction: "inbound",
            since: new Date(landMs).toISOString(), until: new Date(landMs + 9 * MIN_MS).toISOString(),
            status: orig ? `Landed Taxi In ← ${orig}` : "Landed Taxi In",
            source: "dubai",
          });
        }
        continue;
      }
      const inMs = Number.isFinite(onBlockMs) ? onBlockMs : (code === "ARR" ? estOnMs : NaN);
      if (!Number.isFinite(inMs)) continue;
      if (inMs > nowMs + 10 * MIN_MS || nowMs - inMs > 2.5 * HOUR_MS) continue;
      candidates.push({
        priority: 1, sortMs: inMs,
        entry: {
          ident: id.ident, iata: id.iata, operator: id.operator, registration: null, aircraftType: null,
          terminal, gate, since: new Date(inMs).toISOString(), until: new Date(inMs + 2.5 * HOUR_MS).toISOString(),
          status: orig ? `Arrived ← ${orig}` : "Arrived",
          source: "dubai",
        },
      });
    }
  }

  const parked = dedupeParked(candidates, limit);
  const taxi = dedupeTaxiing(taxiing);
  return {
    airport: "OMDB",
    source: parked.length > 0 || taxi.length > 0 ? "dubai" : "none",
    parked,
    matches: parked.length,
    ...(taxi.length > 0 ? { taxiing: taxi } : {}),
  };
}

// ---------------------------------------------------------------------------
// Edge-cached board fetcher (caches the slim parsed Gateboard, NOT huge raw JSON!)
// ---------------------------------------------------------------------------

async function fetchJsonSafe(url, headers = {}, timeoutMs = FEED_TIMEOUT_MS) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; LiveDiorama/1.0; +https://diorama24.live)",
      Accept: "application/json, text/plain, */*",
      ...headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`http_${res.status}`);
  return res.json();
}

async function cachedOfficialBoard(context, cacheTag, freshTtlMs, nowMs, loader) {
  const cache = caches.default;
  const cacheKey = new Request(`https://livediorama.internal/${cacheTag}`, { method: "GET" });
  let prev = { board: null, fetchedAt: 0, failedAt: 0 };
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const parsed = await hit.json();
      if (parsed && typeof parsed === "object") prev = parsed;
    }
  } catch {
    // cache miss
  }

  const fresh = prev.fetchedAt > 0 && nowMs - prev.fetchedAt < freshTtlMs;
  const inBackoff = prev.failedAt > 0 && nowMs - prev.failedAt < FAIL_BACKOFF_MS;
  if (fresh || inBackoff) return prev.board;

  let next = prev;
  try {
    const board = await loader();
    if (board && (board.parked.length > 0 || (board.taxiing && board.taxiing.length > 0))) {
      next = { board, fetchedAt: nowMs, failedAt: 0 };
    } else {
      next = { board: prev.board, fetchedAt: prev.fetchedAt, failedAt: nowMs };
    }
  } catch {
    next = { board: prev.board, fetchedAt: prev.fetchedAt, failedAt: nowMs };
  }

  const put = cache.put(
    cacheKey,
    new Response(JSON.stringify(next), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${STORE_TTL_SEC}`,
      },
    })
  );
  if (context && typeof context.waitUntil === "function") context.waitUntil(put.catch(() => {}));
  return next.board;
}

/** Official airport scenes backed by free public AODB / FIDS boards (besides Incheon). */
export const OFFICIAL_GLOBAL_AIRPORT_SCENES = new Set([
  "tokyo-haneda",
  "london-heathrow",
  "frankfurt-airport",
  "dubai-airport",
]);

/**
 * Fetches & edge-caches the official free live gateboard for supported global airport hubs.
 * Never throws; returns null when unsupported or unavailable.
 */
export async function fetchGlobalOfficialGateboard(context, sceneId, nowMs = Date.now()) {
  if (!OFFICIAL_GLOBAL_AIRPORT_SCENES.has(sceneId)) return null;

  if (sceneId === "tokyo-haneda") {
    return cachedOfficialBoard(context, "official-board-hnd-v1", 5 * MIN_MS, nowMs, async () => {
      const [intDep, intArr, domDep, domArr] = await Promise.all([
        fetchJsonSafe("https://tokyo-haneda.com/app_resource/flight/data/int/hdacfdep.json").catch(() => ({})),
        fetchJsonSafe("https://tokyo-haneda.com/app_resource/flight/data/int/hdacfarv.json").catch(() => ({})),
        fetchJsonSafe("https://tokyo-haneda.com/app_resource/flight/data/dms/hdacfdep.json").catch(() => ({})),
        fetchJsonSafe("https://tokyo-haneda.com/app_resource/flight/data/dms/hdacfarv.json").catch(() => ({})),
      ]);
      return parseHanedaGateboard(
        intDep?.flight_info || [],
        intArr?.flight_info || [],
        domDep?.flight_info || [],
        domArr?.flight_info || [],
        nowMs
      );
    });
  }

  if (sceneId === "london-heathrow") {
    return cachedOfficialBoard(context, "official-board-lhr-v1", 5 * MIN_MS, nowMs, async () => {
      const utcDate = new Date(nowMs).toISOString().slice(0, 10);
      const h = { Origin: "https://www.heathrow.com", Referer: "https://www.heathrow.com/" };
      const [dep, arr] = await Promise.all([
        fetchJsonSafe(`https://api-dp-prod.dp.heathrow.com/pihub/flights/departures?date=${utcDate}`, h).catch(() => []),
        fetchJsonSafe(`https://api-dp-prod.dp.heathrow.com/pihub/flights/arrivals?date=${utcDate}`, h).catch(() => []),
      ]);
      return parseHeathrowGateboard(Array.isArray(dep) ? dep : [], Array.isArray(arr) ? arr : [], nowMs);
    });
  }

  if (sceneId === "frankfurt-airport") {
    return cachedOfficialBoard(context, "official-board-fra-v2", 5 * MIN_MS, nowMs, async () => {
      const base = "https://www.frankfurt-airport.com/en/_jcr_content.flights.json/filter";
      const [d1, d2, d3, a1, a2] = await Promise.all([
        fetchJsonSafe(`${base}?flighttype=departures&perpage=100&page=1`).catch(() => ({})),
        fetchJsonSafe(`${base}?flighttype=departures&perpage=100&page=2`).catch(() => ({})),
        fetchJsonSafe(`${base}?flighttype=departures&perpage=100&page=3`).catch(() => ({})),
        fetchJsonSafe(`${base}?flighttype=arrivals&perpage=100&page=1`).catch(() => ({})),
        fetchJsonSafe(`${base}?flighttype=arrivals&perpage=100&page=2`).catch(() => ({})),
      ]);
      return parseFrankfurtGateboard(
        [...(d1?.data || []), ...(d2?.data || []), ...(d3?.data || [])],
        [...(a1?.data || []), ...(a2?.data || [])],
        nowMs
      );
    });
  }

  if (sceneId === "dubai-airport") {
    return cachedOfficialBoard(context, "official-board-dxb-v2", 8 * MIN_MS, nowMs, async () => {
      const data = await fetchJsonSafe(
        "https://dubaiairports.ae/docs/passengerslibraries/flights-library/flights-data.json",
        {},
        DXB_TIMEOUT_MS
      );
      return parseDubaiGateboard(data?.Flights || [], nowMs);
    });
  }

  return null;
}
