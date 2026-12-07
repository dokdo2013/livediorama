/**
 * KORAIL main-line trains at Seoul Station from the official timetable:
 * 국토교통부 (TAGO) 열차정보 TrainInfo/GetStrtpntAlocFndTrainInfo (data.go.kr 15098552, env DATA_GO_KR_KEY).
 *
 * There is no open KORAIL real-time position or arrival feed, so these records are "official_timetable":
 * the scheduled departure/arrival time at Seoul, labelled as a timetable (never as live).
 * Pure module (no Workers globals) so it is unit-testable; rail.js does the fetching and caching.
 *
 * Response shape (JSON, _type=json): response.body.items.item = object | object[] with
 * { trainno, traingradename, depplacename, arrplacename, depplandtime, arrplandtime, adultcharge },
 * times as YYYYMMDDHHMMSS in Korea Standard Time (UTC+9, no DST).
 */

export const TAGO_SEOUL = "NAT010000";

/**
 * Station pairs queried once per KST day. Each answer lists every train of the day that calls at
 * both stations, so "Seoul -> far terminus" pairs catch the long-distance trains and the
 * "Seoul -> Daejeon" pair catches the Gyeongbu trains that stop short of Busan.
 * Earlier pairs win when a train shows up twice (its destination is the farther station).
 */
export const TAGO_PAIRS = [
  { dep: TAGO_SEOUL, arr: "NAT014445", dir: "dep" }, // Seoul -> Busan
  { dep: TAGO_SEOUL, arr: "NAT032563", dir: "dep" }, // Seoul -> Mokpo
  { dep: TAGO_SEOUL, arr: "NAT601936", dir: "dep" }, // Seoul -> Gangneung
  { dep: TAGO_SEOUL, arr: "NAT011668", dir: "dep", via: true }, // Seoul -> Daejeon (terminus unknown)
  { dep: "NAT014445", arr: TAGO_SEOUL, dir: "arr" }, // Busan -> Seoul
  { dep: "NAT032563", arr: TAGO_SEOUL, dir: "arr" }, // Mokpo -> Seoul
  { dep: "NAT601936", arr: TAGO_SEOUL, dir: "arr" }, // Gangneung -> Seoul
  { dep: "NAT011668", arr: TAGO_SEOUL, dir: "arr", via: true }, // Daejeon -> Seoul (origin unknown)
];

export const KORAIL_TIMETABLE_PROVIDER = "KORAIL official timetable (MOLIT TAGO train info)";

const STATION_EN = {
  서울: "Seoul",
  부산: "Busan",
  대전: "Daejeon",
  목포: "Mokpo",
  강릉: "Gangneung",
  동대구: "Dongdaegu",
  광주송정: "Gwangju-Songjeong",
  행신: "Haengsin",
  용산: "Yongsan",
  청량리: "Cheongnyangni",
  여수엑스포: "Yeosu-EXPO",
  포항: "Pohang",
  진주: "Jinju",
  마산: "Masan",
};

export function stationEn(name) {
  const k = String(name || "").trim();
  return STATION_EN[k] || k;
}

/** TAGO traingradename -> Seoul Station corridor lineCode (seeded in public/scenes/seoul-station). */
export function tagoLineCode(grade) {
  const g = String(grade || "").trim();
  if (/산천/.test(g)) return "KTX-Sancheon";
  if (/청룡/.test(g)) return "KTX-Cheongryong";
  if (/이음/.test(g)) return "KTX-Eum";
  if (/^KTX/i.test(g)) return "KTX";
  if (/마음/.test(g)) return "ITX-Maeum";
  if (/새마을/.test(g)) return "ITX-Saemaeul";
  if (/무궁화|누리로/.test(g)) return "Mugunghwa";
  return g;
}

/** YYYYMMDDHHMMSS (KST) -> epoch ms, or null. */
export function kstStampToMs(v) {
  const m = String(v ?? "").match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +(m[6] || 0));
}

/** KST calendar date YYYYMMDD for an instant. */
export function kstDate(nowMs = Date.now()) {
  const d = new Date(nowMs + 9 * 3600_000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** response.body.items.item (object or array) -> normalized rows; [] on errors or empty days. */
export function parseTagoTrainInfo(json) {
  const items = json?.response?.body?.items;
  const raw = items && typeof items === "object" ? items.item : null;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out = [];
  for (const r of list) {
    const depMs = kstStampToMs(r?.depplandtime);
    const arrMs = kstStampToMs(r?.arrplandtime);
    // TAGO pads train numbers ("00101"); KORAIL publishes them without the padding ("101").
    const trainNo = String(r?.trainno ?? "").trim().replace(/^0+(?=\d)/, "");
    if (!trainNo || depMs == null || arrMs == null) continue;
    out.push({
      trainNo,
      grade: String(r?.traingradename ?? "").trim(),
      depPlace: String(r?.depplacename ?? "").trim(),
      arrPlace: String(r?.arrplacename ?? "").trim(),
      depMs,
      arrMs,
    });
  }
  return out;
}

/**
 * Timetable rows per pair (same order as TAGO_PAIRS) -> LiveRailRecord[] for trains whose scheduled
 * time at Seoul is within [-60 s, windowSec] of now. Departures use the Seoul departure time, arrivals
 * the Seoul arrival time. strictLine keeps a KTX off the KTX-Eum (Gangneung line) corridor.
 */
export function seoulTimetableRecords(pairs, rowsByPair, nowMs = Date.now(), windowSec = 1800, limit = 10) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    const rows = Array.isArray(rowsByPair?.[i]) ? rowsByPair[i] : [];
    for (const r of rows) {
      const key = `${pair.dir}-${r.trainNo}`;
      if (seen.has(key)) continue;
      const atMs = pair.dir === "dep" ? r.depMs : r.arrMs;
      const eta = Math.round((atMs - nowMs) / 1000);
      if (eta < -60 || eta > windowSec) continue;
      seen.add(key);
      const lineCode = tagoLineCode(r.grade);
      // A "via" pair names an intermediate station, not the train's terminus or origin.
      const destination =
        pair.dir === "dep"
          ? pair.via
            ? `via ${stationEn(r.arrPlace)}`
            : stationEn(r.arrPlace)
          : `${pair.via ? "via " : ""}${stationEn(r.depPlace)} → Seoul`;
      out.push({
        id: `korail-${pair.dir}-${r.trainNo}`.slice(0, 40),
        lineCode,
        name: `${r.grade || lineCode} ${r.trainNo} (${destination})`,
        destination,
        platform: pair.dir === "dep" ? "Seoul (departure)" : "Seoul (arrival)",
        etaSec: Math.max(0, eta),
        delayMin: 0,
        source: "official_timetable",
        provider: KORAIL_TIMETABLE_PROVIDER,
        strictLine: true,
      });
    }
  }
  out.sort((a, b) => a.etaSec - b.etaSec);
  return out.slice(0, limit);
}
