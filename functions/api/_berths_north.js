/**
 * Busan North Port official berth schedules (pure parsers + quay geometry).
 *
 * Sources (public, no login):
 * - BPT 부산항터미널 (Sinseondae berths 1-5, Gamman berths 6-8)
 *   text list  POST https://info.bptc.co.kr/Berth_status_text_servlet_sw_kr (v_time=3days)
 *   berth plan GET  https://info.bptc.co.kr/content/sw/jsp/berth_g_sw_kr.jsp (per-call bitt F/E in metres)
 * - HBCT Hutchison Ports Busan (Sin-Gamman berths 1-3, Gamman berth 1 A/B)
 *   POST https://custom.hktl.com/jsp/T01/sunsuk.jsp (선석배정현황)
 *
 * Quay lines come from the scene's OSM coastline (public/scenes/busan-north-port/data/map-osm.json).
 * Bitt origins and directions were checked on 2026-12-07 against live AIS positions of berthed ships
 * (docs/fidelity/busan-north-port.md, "Berth schedule"). No MMSI is ever invented.
 */

const M_PER_DEG_LAT = 110_900;

/** Quay polylines: `a` is bitt 0, the water lies to the right of a→b. */
export const NORTH_QUAYS = {
  // Sinseondae west face: bitt 0 at the north end (BPT berth 1), berth 5 at the south end.
  sinseondae: { a: [129.0939, 35.10741], b: [129.09517, 35.09389] },
  // Gamman south face: bitt 0 at the west end (HBCT Gamman 1), BPT berth 6 at the east end.
  gamman: { a: [129.07497, 35.1036], b: [129.09031, 35.10361] },
  // Sin-Gamman south-west face: HBCT berth 1 at the north-west end, berth 3 next to Gamman.
  singamman: { a: [129.06759, 35.10794], b: [129.07497, 35.1036] },
};

function quayFrame(q) {
  const midLat = ((q.a[1] + q.b[1]) / 2) * (Math.PI / 180);
  const mPerDegLon = M_PER_DEG_LAT * Math.cos(midLat);
  const dx = (q.b[0] - q.a[0]) * mPerDegLon;
  const dy = (q.b[1] - q.a[1]) * M_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);
  const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return { len, ux: dx / len, uy: dy / len, mPerDegLon, bearing };
}

/**
 * Point `alongM` metres from bitt 0 along a quay, moved `offM` metres onto the water side.
 * `side` is the official mooring side: "S" (starboard to the quay) or "P".
 * Water is on the right of a→b, so a ship heading a→b has its starboard side to the water:
 * starboard-to means heading b→a.
 */
export function quayPlacement(quayKey, alongM, offM, side) {
  const q = NORTH_QUAYS[quayKey];
  if (!q) return null;
  const f = quayFrame(q);
  const t = Math.max(0, Math.min(f.len, alongM));
  // Right-hand normal of (ux, uy) in east/north metres.
  const nx = f.uy;
  const ny = -f.ux;
  const east = f.ux * t + nx * offM;
  const north = f.uy * t + ny * offM;
  const lon = q.a[0] + east / f.mPerDegLon;
  const lat = q.a[1] + north / M_PER_DEG_LAT;
  const heading = side === "S" ? (f.bearing + 180) % 360 : f.bearing;
  return {
    lon: Number(lon.toFixed(6)),
    lat: Number(lat.toFixed(6)),
    heading: Math.round(heading * 10) / 10,
  };
}

/** Typical bitt window centre (metres) per BPT berth, used when the berth plan has no bitts. */
export const BPT_BERTH_CENTRE = {
  1: ["sinseondae", 150],
  2: ["sinseondae", 430],
  3: ["sinseondae", 700],
  4: ["sinseondae", 1000],
  5: ["sinseondae", 1320],
  6: ["gamman", 1180],
  7: ["gamman", 860],
  8: ["gamman", 550],
};

/** HBCT berths along the joined Sin-Gamman (826 m) + Gamman quay, metres from Sin-Gamman bitt 0. */
const SINGAMMAN_LEN = 826;
export const HBCT_BERTH_CENTRE = {
  1: 137,
  2: 413,
  3: 688,
  G1: SINGAMMAN_LEN + 175,
  G1A: SINGAMMAN_LEN + 90,
  G1B: SINGAMMAN_LEN + 265,
};
/** HBCT bitt spacing (bitt numbers run on from Sin-Gamman 1 into Gamman 1); fitted to AIS. */
export const HBCT_BITT_M = 16;

function hbctPlacement(alongM, offM, side) {
  if (alongM <= SINGAMMAN_LEN) return quayPlacement("singamman", alongM, offM, side);
  return quayPlacement("gamman", alongM - SINGAMMAN_LEN, offM, side);
}

const DEEP_SEA = new Set(["MSC", "MAE", "MSK", "HLC", "CMA", "ONE", "HMM", "EMC", "COS", "ZIM", "OOC"]);

function stripHtml(str) {
  return String(str || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function tableRows(html, minCells = 8) {
  const rows = [];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = trRegex.exec(html)) !== null) {
    const cells = [];
    const tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let c;
    while ((c = tdRegex.exec(m[1])) !== null) cells.push(stripHtml(c[1]));
    if (cells.length >= minCells) rows.push(cells);
  }
  return rows;
}

export function kstIso(s) {
  const m = /(\d{4})[-/](\d{2})[-/](\d{2})\s+(\d{2}:\d{2})/.exec(s || "");
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00+09:00` : null;
}

function slug(name) {
  return (name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14);
}

function fallbackLength(carrier) {
  return DEEP_SEA.has((carrier || "").toUpperCase()) ? 260 : 165;
}

/**
 * BPT berth plan page → Map "SHIPCODE-CALLNO" → { side, f, e } (bitt metres, f <= e).
 * Entries look like VslMsg('S','HTVY','2026','48',...,'SKR','HAKATA VOYAGER','1154 ( F: 1040, E: 1170)','').
 */
export function parseBptBitts(html) {
  const out = new Map();
  const re =
    /VslMsg\('([SP])','([A-Z0-9]+)','\d{4}','(\d+)'(?:,'[^']*'){5},'([^']*)','\d+\s*\(\s*F:\s*(\d+),\s*E:\s*(\d+)\s*\)'/g;
  let m;
  while ((m = re.exec(String(html || ""))) !== null) {
    const f = Number(m[5]);
    const e = Number(m[6]);
    if (!Number.isFinite(f) || !Number.isFinite(e)) continue;
    out.set(`${m[2]}-${Number(m[3])}`, { side: m[1], f: Math.min(f, e), e: Math.max(f, e), name: m[4] });
  }
  return out;
}

/**
 * BPT text list (17 columns): 구분, 선석, 모선항차, 선박명, 접안(S/P), 선사, 입항예정, 입항, 작업완료,
 * 출항, 반입마감, 양하, 선적, S/H, 전배, 항로, 검역. Terminal is taken from the berth number
 * (1-5 Sinseondae, 6-8 Gamman), so the parser does not depend on the Korean column decoding.
 */
export function parseBptSchedule(html, bitts = new Map()) {
  const out = [];
  for (const c of tableRows(html, 17)) {
    if (c.length !== 17 || !/^\d$/.test(c[1])) continue;
    const berthNo = Number(c[1]);
    const centre = BPT_BERTH_CENTRE[berthNo];
    const name = c[3];
    const atb = kstIso(c[7]) || kstIso(c[6]);
    if (!centre || !name || !atb) continue;
    const side = /^P/i.test(c[4]) ? "P" : "S";
    const carrier = c[5] || "";
    const voyMatch = /^([A-Z0-9]+)-(\d+)$/.exec(c[2] || "");
    const bitt = voyMatch ? bitts.get(`${voyMatch[1]}-${Number(voyMatch[2])}`) : undefined;
    let along = centre[1];
    let length = fallbackLength(carrier);
    if (bitt && bitt.e - bitt.f >= 60 && bitt.e - bitt.f <= 420) {
      along = (bitt.f + bitt.e) / 2;
      length = bitt.e - bitt.f;
    }
    const beam = Math.round(length * 0.16);
    const pos = quayPlacement(centre[0], along, beam / 2 + 6, side);
    out.push({
      id: `berth-BPT-${berthNo}-${slug(name)}`,
      terminal: "BPT",
      berth: String(berthNo),
      side,
      name,
      carrier,
      route: c[15] || "",
      length,
      beam,
      lon: pos.lon,
      lat: pos.lat,
      heading: pos.heading,
      atb,
      atd: kstIso(c[9]),
    });
  }
  return out;
}

/** "1" | "3" | "감만1 A" (any non-digit prefix = Gamman) → HBCT berth key. */
export function hbctBerthKey(raw) {
  const m = /^\s*(\S*?)\s*(\d+)\s*([AB])?\s*$/i.exec(String(raw || ""));
  if (!m) return "";
  if (m[1]) return `G${m[2]}${(m[3] || "").toUpperCase()}`;
  return m[2];
}

/**
 * HBCT 선석배정현황 rows (14 cells): 선사항차, 항차, 선석, Bitt F/A, 접안예정, 작업예정, 출항예정,
 * Closing, Port/STBD, 총물량, QC, 선명, 선사, Route.
 */
export function parseHbctSchedule(html) {
  const out = [];
  for (const c of tableRows(html, 14)) {
    if (c.length !== 14 || !/^\d+\s*\/\s*\d+$/.test(c[3])) continue;
    const berth = hbctBerthKey(c[2]);
    const centre = HBCT_BERTH_CENTRE[berth];
    const name = c[11];
    const atb = kstIso(c[4]);
    if (centre == null || !name || !atb) continue;
    const side = /^P/i.test(c[8]) ? "P" : "S";
    const carrier = c[12] || "";
    const [bf, ba] = c[3].split("/").map((x) => Number(x.trim()));
    let along = centre;
    if (bf > 0 && ba > bf && ba - bf <= 30) {
      const fromBitt = ((bf + ba) / 2) * HBCT_BITT_M;
      // Only trust bitts that land within 250 m of the assigned berth.
      if (Math.abs(fromBitt - centre) <= 250) along = fromBitt;
    }
    const length = fallbackLength(carrier);
    const beam = Math.round(length * 0.16);
    const pos = hbctPlacement(along, beam / 2 + 6, side);
    out.push({
      id: `berth-HBCT-${berth}-${slug(name)}`,
      terminal: "HBCT",
      berth,
      // Gamman 1 and its A/B halves are one quay stretch: only one call is shown there.
      slot: berth.startsWith("G") ? "G1" : berth,
      side,
      name,
      carrier,
      route: c[13] || "",
      length,
      beam,
      lon: pos.lon,
      lat: pos.lat,
      heading: pos.heading,
      atb,
      atd: kstIso(c[6]),
    });
  }
  return out;
}

/** EUC-KR pages: decode when the runtime supports it, otherwise byte-wise (ASCII fields stay intact). */
export function decodeKr(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try {
    return new TextDecoder("euc-kr").decode(bytes);
  } catch {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)));
    }
    return s;
  }
}
