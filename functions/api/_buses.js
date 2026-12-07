/**
 * Pure parsers for /api/buses (no fetch, no Cloudflare globals) so vitest can cover them.
 *
 * Sources (all official, measured 2026-12-07):
 * - Seoul Express Bus Terminal: MOLIT TAGO via data.go.kr
 *     ExpBusArrInfo/GetExpBusArrPrdtInfo  live arrival prediction per origin -> Seoul (arrPrdtTm is absolute KST;
 *                                          rmnTm is stale relative to the last upstream refresh, so it is ignored)
 *     ExpBusInfo/GetStrtpntAlocFndExpbusInfo official daily departure timetable per Seoul -> destination
 * - Busta Shinjuku area:
 *     ODPT public API (api-public.odpt.org, keyless) odpt:Bus live Toei Bus positions (stop-to-stop) on every route
 *     pattern that starts or ends at Shinjuku Sta. West Exit, with odpt:BusroutePattern ug:region route geometry.
 *     GTFS-JP (gtfs-data.jp, CC BY 4.0) Kochi Ekimae Kanko "Smile Liner" highway bus, the only published
 *     GTFS feed found with a Busta Shinjuku stop (stop_id 31002). Keio/JR Bus Kanto/Willer etc. publish no
 *     open timetable or realtime data for Busta, so their departures are not shown.
 */

const KST_OFFSET_MS = 9 * 3600 * 1000; // Korea and Japan: UTC+9, no DST

/** "2026-12-07 10:17", "2026-12-07 09:52:24.0" or 202612070640 (YYYYMMDDHHMI) as KST/JST -> epoch ms, or null. */
export function parseKstStamp(raw) {
  const s = String(raw ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - KST_OFFSET_MS;
}

/** KST/JST calendar date "YYYYMMDD" for an epoch ms. */
export function kstDateKey(ms) {
  const d = new Date(ms + KST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${mo}${da}`;
}

/** data.go.kr body.items.item is an array, a single object, or an empty string. */
export function tagoItems(json) {
  const items = json?.response?.body?.items;
  if (!items || typeof items !== "object") return [];
  const it = items.item;
  if (Array.isArray(it)) return it;
  return it && typeof it === "object" ? [it] : [];
}

export function tagoResultOk(json) {
  const code = json?.response?.header?.resultCode;
  return code === "00" || code === 0 || code === "0";
}

export function gradeToClass(grade) {
  const g = String(grade || "");
  if (/프리미엄/.test(g)) return "premium";
  if (/우등/.test(g)) return "honors";
  return "general";
}

const OPERATOR_EN = {
  금호고속: "Kumho Express",
  동양고속: "Dongyang Express",
  천일고속: "Chunil Express",
  중앙고속: "Jungang Express",
  한일고속: "Hanil Express",
  동부고속: "Dongbu Express",
  삼화고속: "Samhwa Express",
  속리산고속: "Songnisan Express",
  대원고속: "Daewon Express",
  코리아와이드대성: "Korea Wide Daesung",
  코리아와이드경북: "Korea Wide Gyeongbuk",
  호남고속: "Honam Express",
};

export function operatorEn(ko) {
  const k = String(ko || "").trim();
  return OPERATOR_EN[k] || k;
}

/**
 * Seoul terminal groups. arrCode = ExpBusArrInfo terminal code, depId = ExpBusInfo terminal id.
 * Each listed origin/destination costs one upstream call per refresh (see TTL notes in buses.js).
 */
export const SEOUL_TERMINALS = [
  {
    key: "gyeongbu",
    arrCode: "010",
    depId: "NAEK010",
    bayEn: "Gyeongbu/Yeongdong Line terminal",
    bayKo: "경부·영동선 터미널",
    peers: [
      { code: "700", en: "Busan", ko: "부산" },
      { code: "300", en: "Daejeon", ko: "대전복합" },
      { code: "801", en: "Dongdaegu", ko: "동대구" },
      { code: "715", en: "Ulsan", ko: "울산" },
      { code: "400", en: "Cheongju", ko: "청주고속" },
      { code: "200", en: "Gangneung", ko: "강릉" },
      { code: "230", en: "Sokcho", ko: "속초" },
    ],
  },
  {
    key: "central",
    arrCode: "021",
    depId: "NAEK021",
    bayEn: "Central City (Honam Line)",
    bayKo: "센트럴시티(호남선)",
    peers: [
      { code: "500", en: "Gwangju", ko: "광주" },
      { code: "602", en: "Jeonju", ko: "전주" },
      { code: "505", en: "Mokpo", ko: "목포" },
      { code: "510", en: "Yeosu", ko: "여수" },
      { code: "615", en: "Iksan", ko: "익산" },
    ],
  },
];

// Visibility windows around the terminal event (ms). Outside them a bus is not in the diorama.
export const ARRIVAL_WINDOW = { beforeMs: 25 * 60_000, afterMs: 6 * 60_000 };
export const DEPARTURE_WINDOW = { beforeMs: 20 * 60_000, afterMs: 4 * 60_000 };

function inWindow(atMs, nowMs, win) {
  return atMs - nowMs <= win.beforeMs && nowMs - atMs <= win.afterMs;
}

/** GetExpBusArrPrdtInfo items (origin -> Seoul) -> live arrival records near the terminal. */
export function parseTagoArrivals(items, nowMs, terminal, peer) {
  const out = [];
  for (const r of items || []) {
    const atMs = parseKstStamp(r?.arrPrdtTm);
    if (atMs == null || !inWindow(atMs, nowMs, ARRIVAL_WINDOW)) continue;
    const depTm = String(r.depTm || "").trim();
    const corpKo = String(r.corpNm || "").trim();
    const fromKo = String(r.depTmnNm || peer.ko).trim();
    out.push({
      id: `tago-arr-${terminal.arrCode}-${peer.code}-${depTm.replace(":", "")}-${corpKo}`.slice(0, 64),
      kind: "arrival",
      terminal: terminal.key,
      source: "live",
      atMs,
      operator: operatorEn(corpKo),
      operatorKo: corpKo,
      routeName: `${peer.en} ${depTm} -> Seoul`,
      routeNameKo: `${fromKo} ${depTm} -> 서울`,
      destination: "Seoul",
      destinationKo: String(r.arrTmnNm || "서울").trim(),
      busClass: gradeToClass(r.busGrdNm),
      gradeKo: String(r.busGrdNm || "").trim(),
      bay: terminal.bayEn,
      bayKo: terminal.bayKo,
      locationKo: String(r.curLocNm || "").trim(),
    });
  }
  return out;
}

/** GetStrtpntAlocFndExpbusInfo items (Seoul -> destination) -> timetable departure records near now. */
export function parseTagoTimetable(items, nowMs, terminal, peer) {
  const out = [];
  for (const r of items || []) {
    const atMs = parseKstStamp(r?.depPlandTime);
    if (atMs == null || !inWindow(atMs, nowMs, DEPARTURE_WINDOW)) continue;
    const hhmm = String(r.depPlandTime).slice(8, 12);
    const destKo = String(r.arrPlaceNm || peer.ko).trim();
    out.push({
      id: `tago-dep-${String(r.routeId || terminal.depId + peer.code)}-${hhmm}`.slice(0, 64),
      kind: "departure",
      terminal: terminal.key,
      source: "timetable",
      atMs,
      operator: "",
      operatorKo: "",
      routeName: `Seoul ${hhmm.slice(0, 2)}:${hhmm.slice(2)} -> ${peer.en}`,
      routeNameKo: `서울 ${hhmm.slice(0, 2)}:${hhmm.slice(2)} -> ${destKo}`,
      destination: peer.en,
      destinationKo: destKo,
      busClass: gradeToClass(r.gradeNm),
      gradeKo: String(r.gradeNm || "").trim(),
      bay: terminal.bayEn,
      bayKo: terminal.bayKo,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Seoul: city buses at the Express Bus Terminal median-lane stop      */
/* ------------------------------------------------------------------ */

/**
 * Seoul TOPIS arrival service (data.go.kr 15000314, ws.bus.go.kr arrive/getLowArrInfoByStId, http only;
 * https times out). One call returns every route at the stop. Dev account quota: 1,000 calls/day per operation.
 * stId found with arrive/getArrInfoByRouteAll (routes 142/143/148/360 list arsId 22020 as stId 121000020),
 * measured 2026-12-07: 37 routes.
 */
export const SEOUL_CITY_STOP = {
  stId: "121000020",
  arsId: "22020",
  en: "Express Bus Terminal (median bus lane)",
  ko: "고속터미널(중앙차로)",
};

export const CITY_ARRIVAL_WINDOW = { beforeMs: 20 * 60_000, afterMs: 2 * 60_000 };
const CITY_IDLE = /출발대기|운행종료|회차대기/;

/** ws.bus.go.kr JSON: msgHeader.headerCd "0" = ok; msgBody.itemList is an array or null. */
export function seoulBusItems(json) {
  const cd = json?.msgHeader?.headerCd;
  if (!(cd === "0" || cd === 0 || cd === "4")) return null; // 4 = no data
  const list = json?.msgBody?.itemList;
  return Array.isArray(list) ? list : list && typeof list === "object" ? [list] : [];
}

/** getLowArrInfoByStId items -> live arrival records (first and second bus of every route). */
export function parseSeoulCityArrivals(items, nowMs, stop = SEOUL_CITY_STOP) {
  const out = [];
  const seen = new Set();
  for (const r of items || []) {
    const rtNm = String(r?.rtNm || "").trim();
    if (!rtNm) continue;
    const madeMs = parseKstStamp(r.mkTm) ?? nowMs;
    for (const n of [1, 2]) {
      const sec = Number(r[`traTime${n}`]);
      const msg = String(r[`arrmsg${n}`] || "");
      if (!Number.isFinite(sec) || sec <= 0 || CITY_IDLE.test(msg)) continue;
      const atMs = madeMs + sec * 1000;
      if (!inWindow(atMs, nowMs, CITY_ARRIVAL_WINDOW)) continue;
      const veh = String(r[`vehId${n}`] || r[`plainNo${n}`] || `${n}`).trim();
      const id = `seoul-city-${String(r.busRouteId || rtNm)}-${veh}`.slice(0, 64);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        kind: "arrival",
        terminal: "seoul-city",
        source: "live",
        atMs,
        operator: "Seoul City Bus",
        operatorKo: "서울 시내버스",
        routeName: `Seoul bus ${rtNm}`,
        routeNameKo: `${rtNm}번`,
        destination: stop.en,
        destinationKo: stop.ko,
        busClass: "city",
        bay: `${stop.en} stop ${stop.arsId}`,
        bayKo: `${stop.ko} 정류소 ${stop.arsId}`,
        locationKo: String(r[`stationNm${n}`] || "").trim(),
        speedMps: 7,
      });
    }
  }
  return out;
}

/** Interleave arrivals/departures by time-to-event and cap so the diorama stays readable. */
export function pickNearest(records, nowMs, cap) {
  return [...records]
    .sort((a, b) => Math.abs(a.atMs - nowMs) - Math.abs(b.atMs - nowMs))
    .slice(0, cap)
    .sort((a, b) => a.atMs - b.atMs);
}

/* ------------------------------------------------------------------ */
/* Tokyo: ODPT Toei Bus at Shinjuku Sta. West Exit                     */
/* ------------------------------------------------------------------ */

export const SHINJUKU_POLE_TITLE = "新宿駅西口";
const SEC_PER_STOP = 75; // urban Toei average incl. dwell; used only to estimate time to/from the West Exit stop

function distM(a, b) {
  const kx = 111320 * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  const dx = (a[0] - b[0]) * kx;
  const dy = (a[1] - b[1]) * 110540;
  return Math.hypot(dx, dy);
}

function inBox(p, box) {
  return p[0] >= box.minLon && p[0] <= box.maxLon && p[1] >= box.minLat && p[1] <= box.maxLat;
}

/**
 * Keep the contiguous run of the route polyline that is inside `box` and contains the point nearest
 * to `pole`; return the run and the along-track ratio of the pole projection.
 */
export function clipTrackAroundPole(coords, pole, box) {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = distM(coords[i], pole);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0 || bestD > 400) return null;
  let s = best;
  let e = best;
  while (s > 0 && inBox(coords[s - 1], box)) s--;
  while (e < coords.length - 1 && inBox(coords[e + 1], box)) e++;
  const track = coords.slice(s, e + 1).map((p) => [Number(p[0]), Number(p[1])]);
  if (track.length < 2) return null;
  let total = 0;
  let atPole = 0;
  for (let i = 0; i < track.length - 1; i++) {
    if (i + s === best) atPole = total;
    total += distM(track[i], track[i + 1]);
  }
  if (best === e) atPole = total;
  if (total < 30) return null;
  return { track, stopRatio: Math.round((atPole / total) * 1000) / 1000 };
}

/** "odpt.BusstopPole:Toei.TokyoJoshiIdaimae.123.1" -> "Tokyo Joshi Idaimae" */
export function poleNameEn(poleId) {
  const part = String(poleId || "").split(":")[1]?.split(".")[1] || "";
  return part.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2");
}

/** "odpt.Busroute:Toei.Shuku74" -> "Shuku 74" */
export function routeCodeEn(routeId) {
  const code = String(routeId || "").split(".").pop() || "";
  return code.replace(/([A-Za-z])(\d)/, "$1 $2");
}

/**
 * Build the per-pattern index from odpt:BusstopPole (West Exit poles) and odpt:BusroutePattern.
 * Only patterns that start or end at the West Exit are kept (all Toei patterns there do, measured 2026-12-07).
 */
export function buildToeiPatternIndex(poles, patterns, box) {
  const poleById = new Map();
  for (const p of poles || []) {
    const id = p?.["owl:sameAs"];
    const lat = Number(p?.["geo:lat"]);
    const lon = Number(p?.["geo:long"]);
    if (id && Number.isFinite(lat) && Number.isFinite(lon)) poleById.set(id, [lon, lat]);
  }
  const index = {};
  for (const pat of patterns || []) {
    const pid = pat?.["owl:sameAs"];
    const order = Array.isArray(pat?.["odpt:busstopPoleOrder"]) ? pat["odpt:busstopPoleOrder"] : [];
    if (!pid || order.length < 2) continue;
    const poleIds = order.map((o) => String(o?.["odpt:busstopPole"] || ""));
    const last = poleIds.length - 1;
    // CH01 is a loop that both starts and ends at the West Exit: treat as arrival (it ends there).
    let k = -1;
    let kind = "";
    if (poleById.has(poleIds[last])) {
      k = last;
      kind = "arrival";
    } else if (poleById.has(poleIds[0])) {
      k = 0;
      kind = "departure";
    }
    if (k < 0) continue;
    const clip = clipTrackAroundPole(pat?.["ug:region"]?.coordinates, poleById.get(poleIds[k]), box);
    if (!clip) continue;
    const title = String(pat?.["dc:title"] || "");
    const terminalPole = poleIds[last];
    const termNoteJa = String(order[last]?.["odpt:note"] || "").trim();
    index[pid] = {
      kind,
      k,
      poleIds,
      routeJa: title.split(/\s+/)[0] || "",
      routeEn: routeCodeEn(pat?.["odpt:busroute"]),
      destJa: termNoteJa || title.replace(/^\S+\s+/, "").replace(/行$/, ""),
      destEn: kind === "arrival" ? "Shinjuku Sta. West Exit" : poleNameEn(terminalPole),
      pole: poleIds[k],
      track: clip.track,
      stopRatio: clip.stopRatio,
    };
  }
  return index;
}

/** odpt:Bus live list -> records for buses within a few stops of the West Exit. */
export function parseToeiBuses(buses, index, nowMs) {
  const out = [];
  for (const b of buses || []) {
    const pat = index[b?.["odpt:busroutePattern"]];
    if (!pat) continue;
    const from = pat.poleIds.indexOf(String(b["odpt:fromBusstopPole"] || ""));
    if (from < 0) continue;
    const fromMs = Date.parse(String(b["odpt:fromBusstopPoleTime"] || ""));
    const elapsedSec = Number.isFinite(fromMs) ? Math.max(0, Math.min(600, (nowMs - fromMs) / 1000)) : 0;
    let etaSec;
    if (pat.kind === "arrival") {
      const stopsLeft = pat.k - from;
      if (stopsLeft < 1 || stopsLeft > 4) continue;
      etaSec = Math.max(15, stopsLeft * SEC_PER_STOP - elapsedSec);
    } else {
      const stopsSince = from - pat.k;
      if (stopsSince < 0 || stopsSince > 2) continue;
      etaSec = -(stopsSince * SEC_PER_STOP + elapsedSec);
    }
    const busNo = String(b["odpt:busNumber"] || b["owl:sameAs"] || "").trim();
    const poleNo = pat.pole.split(".").pop() || "";
    out.push({
      id: `toei-${busNo}`.slice(0, 48),
      kind: pat.kind,
      terminal: "nishiguchi",
      source: "live",
      atMs: Math.round(nowMs + etaSec * 1000),
      operator: "Toei Bus",
      operatorKo: "도에이 버스",
      routeName: `${pat.routeEn} to ${pat.destEn}`,
      routeNameKo: `${pat.routeJa} ${pat.destJa}`,
      destination: pat.destEn,
      destinationKo: pat.destJa,
      busClass: "city",
      bay: `Shinjuku Sta. West Exit stop ${poleNo}`,
      bayKo: `신주쿠역 서쪽 출구 ${poleNo}번 정류장`,
      track: pat.track,
      stopRatio: pat.stopRatio,
      speedMps: 6,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Tokyo: GTFS-JP highway bus stopping at Busta Shinjuku               */
/* ------------------------------------------------------------------ */

/**
 * Extract of gtfs-data.jp kochi-ekimae-kanko/GTFS-Ekimae_Expressbus "2026年12月版V2" (CC BY 4.0,
 * Kochi Ekimae Kanko Co., Ltd.). Only trips with a Busta Shinjuku (stop_id 31002_*) stop_time.
 * Times are GTFS service-day times (hour may exceed 24). Re-extract when the feed passes validTo.
 */
export const BUSTA_GTFS = {
  feedVersion: "2026-12 V2",
  validFrom: "20261203",
  validTo: "20270313",
  services: {
    // calendar.txt monday..sunday; calendar_dates.txt exception_type=1 additions
    kochiDep: { days: [0, 0, 0, 1, 1, 1, 1], added: ["20261228", "20270104", "20270111"] },
    tokyoDep: { days: [1, 0, 0, 0, 1, 1, 1], added: ["20261229", "20270105", "20270112"] },
  },
  trips: [
    {
      tripId: "1002",
      service: "tokyoDep",
      kind: "departure",
      time: "21:45:00",
      destEn: "Kochi (via Tokushima)",
      destJa: "高知（徳島 経由）",
    },
    {
      tripId: "1001",
      service: "kochiDep",
      kind: "arrival",
      time: "30:40:00",
      destEn: "Tokyo Disney Resort",
      destJa: "東京ディズニーランド",
    },
  ],
};

function serviceActive(svc, dateKey, feed) {
  if (dateKey < feed.validFrom || dateKey > feed.validTo) return false;
  if (svc.added.includes(dateKey)) return true;
  const y = +dateKey.slice(0, 4);
  const m = +dateKey.slice(4, 6);
  const d = +dateKey.slice(6, 8);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return svc.days[(dow + 6) % 7] === 1;
}

export function bustaTimetableRecords(nowMs, feed = BUSTA_GTFS) {
  const out = [];
  for (const dayOffset of [-1, 0]) {
    const dateKey = kstDateKey(nowMs + dayOffset * 86_400_000);
    const midnight = Date.UTC(+dateKey.slice(0, 4), +dateKey.slice(4, 6) - 1, +dateKey.slice(6, 8)) - KST_OFFSET_MS;
    for (const trip of feed.trips) {
      const svc = feed.services[trip.service];
      if (!svc || !serviceActive(svc, dateKey, feed)) continue;
      const [h, mi] = trip.time.split(":").map(Number);
      const atMs = midnight + (h * 60 + mi) * 60_000;
      const win = trip.kind === "arrival" ? ARRIVAL_WINDOW : DEPARTURE_WINDOW;
      if (!inWindow(atMs, nowMs, win)) continue;
      out.push({
        id: `gtfs-kochi-${trip.tripId}-${dateKey}`,
        kind: trip.kind,
        terminal: "busta",
        source: "timetable",
        atMs,
        operator: "Kochi Ekimae Kanko",
        operatorKo: "고치에키마에칸코",
        routeName: `Smile Liner ${trip.tripId}`,
        routeNameKo: `スマイルライナー ${trip.tripId}`,
        destination: trip.destEn,
        destinationKo: trip.destJa,
        // GTFS-JP publishes no seat class: label it as a highway coach, not a Korean grade
        busClass: "coach",
        bay: "Busta Shinjuku 4F",
        bayKo: "바스타 신주쿠 4층",
      });
    }
  }
  return out;
}
