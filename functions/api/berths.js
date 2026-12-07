/**
 * Cloudflare Pages Function: Zero-cost live berth schedule aggregator for Busan New Port and
 * Busan North Port. New Port: official public berth schedules from PNIT (T1), PNC (T2), HPNT (T4)
 * and BNCT. North Port: BPT (Sinseondae/Gamman) and Hutchison Ports Busan (Sin-Gamman/Gamman 1),
 * parsed in _berths_north.js. 10-minute internal edge caching behind the viewport-only API guard.
 */

import { edgeCachedJson, jsonApiResponse } from "./_guard.js";
import { decodeKr, parseBptBitts, parseBptSchedule, parseHbctSchedule } from "./_berths_north.js";

const BERTH_COORDS = {
  PNIT: {
    T1: [128.7876, 35.07712, 90],
    T2: [128.7918, 35.07712, 90],
    T3: [128.796, 35.07712, 90],
  },
  PNC: {
    B4: [128.8006, 35.07712, 90],
    B5: [128.804, 35.07712, 90],
    B6: [128.8074, 35.07712, 90],
    B7: [128.8108, 35.07712, 90],
    B8: [128.8142, 35.07712, 90],
    B9: [128.8176, 35.07712, 90],
    B1: [128.8006, 35.07712, 90],
    B2: [128.804, 35.07712, 90],
    B3: [128.8074, 35.07712, 90],
  },
  HPNT: {
    T1: [128.8294, 35.07135, 79],
    T2: [128.8258, 35.07072, 79],
    T3: [128.8222, 35.0701, 79],
    T4: [128.8186, 35.06948, 79],
  },
  BNCT: {
    B1: [128.8154, 35.06893, 79],
    B2: [128.8124, 35.06841, 79],
    B3: [128.8094, 35.06789, 79],
    B4: [128.8064, 35.06737, 79],
  },
};

const DEEP_SEA_CARRIERS = new Set([
  "MSC", "MAE", "MSK", "HLC", "CMA", "ONE", "HMM", "EMC", "COS", "ZIM", "OOC",
]);

function stripHtml(str) {
  return str.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function extractRows(html) {
  const rows = [];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = trRegex.exec(html)) !== null) {
    const cells = [];
    const tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let c;
    while ((c = tdRegex.exec(m[1])) !== null) {
      cells.push(stripHtml(c[1]));
    }
    if (cells.length >= 8) rows.push(cells);
  }
  return rows;
}

function parseKstIso(s) {
  const m = /(\d{4})[-/](\d{2})[-/](\d{2})\s+(\d{2}:\d{2})/.exec(s || "");
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00+09:00` : null;
}

function parseBerthKey(raw) {
  const m = /^([A-Z]+\d+)/.exec((raw || "").toUpperCase().trim());
  return m ? m[1] : "";
}

function parseSide(raw) {
  const u = (raw || "").toUpperCase();
  return u.includes("(S)") || u.includes("STAR") ? "S" : "P";
}

function estimateLength(bayStr, carrier) {
  const m = /(\d+)\s*\(\d+\)\s*(\d+)/.exec(bayStr || "");
  if (m) {
    const span = Math.abs(Number(m[2]) - Number(m[1]));
    if (span >= 6) return Math.min(400, Math.max(120, Math.round(span * 13.5)));
  }
  return DEEP_SEA_CARRIERS.has((carrier || "").toUpperCase()) ? 295 : 175;
}

function slug(name) {
  return (name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14);
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "LiveDiorama/0.3 (+https://diorama24.live)" },
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function parsePnit() {
  const html = await fetchHtml("https://www.pnitl.com/infoservice/vessel/vslScheduleList.jsp");
  const out = [];
  for (const c of extractRows(html)) {
    if (!/^T\d/.test(c[0])) continue;
    const berth = parseBerthKey(c[0]);
    const coord = BERTH_COORDS.PNIT[berth];
    const name = c[5]?.trim();
    const atb = parseKstIso(c[8]);
    if (!coord || !name || !atb) continue;
    const side = parseSide(c[0]);
    const carrier = c[1]?.trim() || "";
    const length = estimateLength(c[4], carrier);
    out.push({
      id: `berth-PNIT-${berth}-${slug(name)}`,
      terminal: "PNIT",
      berth,
      side,
      name,
      carrier,
      route: c[6]?.trim() || "",
      length,
      beam: Math.round(length * 0.15),
      lon: coord[0],
      lat: coord[1],
      heading: side === "P" ? coord[2] : (coord[2] + 180) % 360,
      atb,
      atd: parseKstIso(c[9]),
    });
  }
  return out;
}

async function parsePnc() {
  const html = await fetchHtml("https://svc.pncport.com/info/CMS/Ship/Info.pnc?mCode=MN014");
  const out = [];
  for (const c of extractRows(html)) {
    if (!/^\d+$/.test(c[0]) || c.length < 10) continue;
    const berth = parseBerthKey(c[9]);
    const coord = BERTH_COORDS.PNC[berth];
    const name = c[1]?.trim();
    const atb = parseKstIso(c[7]);
    if (!coord || !name || !atb) continue;
    const side = parseSide(c[6]);
    const carrier = c[4]?.trim() || "";
    const length = estimateLength("", carrier);
    out.push({
      id: `berth-PNC-${berth}-${slug(name)}`,
      terminal: "PNC",
      berth,
      side,
      name,
      carrier,
      route: c[5]?.trim() || "",
      length,
      beam: Math.round(length * 0.15),
      lon: coord[0],
      lat: coord[1],
      heading: side === "P" ? coord[2] : (coord[2] + 180) % 360,
      atb,
      atd: parseKstIso(c[8]),
    });
  }
  return out;
}

async function parseHpnt() {
  const html = await fetchHtml("https://www.hpnt.co.kr/infoservice/vessel/vslScheduleList.jsp");
  const out = [];
  for (const c of extractRows(html)) {
    if (!/^T\d/.test(c[0]) || c.length < 10) continue;
    const berth = parseBerthKey(c[0]);
    const coord = BERTH_COORDS.HPNT[berth];
    const name = c[4]?.trim();
    const atb = parseKstIso(c[8]);
    if (!coord || !name || !atb) continue;
    const side = parseSide(c[0]);
    const carrier = c[1]?.trim() || "";
    const length = estimateLength("", carrier);
    out.push({
      id: `berth-HPNT-${berth}-${slug(name)}`,
      terminal: "HPNT",
      berth,
      side,
      name,
      carrier,
      route: c[5]?.trim() || "",
      length,
      beam: Math.round(length * 0.15),
      lon: coord[0],
      lat: coord[1],
      heading: side === "S" ? coord[2] : (coord[2] + 180) % 360,
      atb,
      atd: parseKstIso(c[9]),
    });
  }
  return out;
}

async function parseBnct() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const start = new Date(now.getTime() - 2 * 86400 * 1000).toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 2 * 86400 * 1000).toISOString().slice(0, 10);
  const url = `https://info.bnctkorea.com/esvc/vessel/berthScheduleT/list?VVD=&StrDate=${start}&EndDate=${end}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "LiveDiorama/0.3 (+https://diorama24.live)",
      "X-Requested-With": "XMLHttpRequest",
      Accept: "application/json",
    },
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    const berthNum = String(r.BERTHNO || "").trim();
    const berth = berthNum ? `B${berthNum}` : "";
    const coord = BERTH_COORDS.BNCT[berth];
    const name = String(r.VSLNAME || "").trim();
    const atb = parseKstIso(r.ATBDATE || r.ETBDATE);
    if (!coord || !name || !atb) continue;
    const side = String(r.BERTHSIDE || "S").toUpperCase().startsWith("P") ? "P" : "S";
    const carrier = String(r.OPERATOR || "").trim();
    const rawLen = Number(r.VSLLENGTH) || 0;
    const length =
      rawLen > 5000 ? Math.min(400, Math.round(rawLen / 100)) : estimateLength("", carrier);
    out.push({
      id: `berth-BNCT-${berth}-${slug(name)}`,
      terminal: "BNCT",
      berth,
      side,
      name,
      carrier,
      route: String(r.ROUTE || "").trim(),
      length,
      beam: Math.round(length * 0.15),
      lon: coord[0],
      lat: coord[1],
      heading: side === "S" ? coord[2] : (coord[2] + 180) % 360,
      atb,
      atd: parseKstIso(r.ATDDATE || r.ETDDATE),
    });
  }
  return out;
}

export function selectActiveSlots(calls, nowMs) {
  const bySlot = new Map();
  for (const item of calls) {
    // Calls sharing one stretch of quay (Hutchison Gamman 1, 1 A, 1 B) compete for one slot.
    const slot = `${item.terminal}:${item.slot || item.berth}`;
    const atbMs = Date.parse(item.atb);
    const atdMs = item.atd ? Date.parse(item.atd) : atbMs + 18 * 3600 * 1000;
    if (!Number.isFinite(atbMs)) continue;

    let berthStatus;
    let rank;
    let dist;
    if (atbMs <= nowMs && nowMs <= atdMs) {
      berthStatus = "berthed";
      rank = 0;
      dist = Math.abs(nowMs - atbMs);
    } else if (nowMs < atbMs && atbMs <= nowMs + 36 * 3600 * 1000) {
      berthStatus = "scheduled";
      rank = 1;
      dist = atbMs - nowMs;
    } else if (nowMs - 18 * 3600 * 1000 <= atdMs && atdMs < nowMs) {
      berthStatus = "departed";
      rank = 2;
      dist = nowMs - atdMs;
    } else {
      continue;
    }

    const prev = bySlot.get(slot);
    if (!prev || rank < prev.rank || (rank === prev.rank && dist < prev.dist)) {
      const { slot: _slot, ...rest } = item;
      bySlot.set(slot, { rank, dist, item: { ...rest, berthStatus } });
    }
  }
  return [...bySlot.values()]
    .map((x) => x.item)
    .sort((a, b) => `${a.terminal}:${a.berth}`.localeCompare(`${b.terminal}:${b.berth}`));
}

const KR_UA = "LiveDiorama/0.3 (+https://diorama24.live)";

async function fetchKr(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": KR_UA, ...(init.headers || {}) },
    cf: init.method === "POST" ? undefined : { cacheTtl: 600, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return decodeKr(await res.arrayBuffer());
}

const FORM = { "Content-Type": "application/x-www-form-urlencoded" };

async function northBpt() {
  const [list, plan] = await Promise.allSettled([
    fetchKr("https://info.bptc.co.kr/Berth_status_text_servlet_sw_kr", {
      method: "POST",
      headers: FORM,
      body: "v_time=3days&ROCD=ALL&ORDER=item1&v_gu=A&v_oper_cd=",
    }),
    fetchKr("https://info.bptc.co.kr/content/sw/jsp/berth_g_sw_kr.jsp?p_id=BEGR_SH_KR&snb_num=2&pop_ok=Y"),
  ]);
  if (list.status !== "fulfilled") throw list.reason;
  const bitts = plan.status === "fulfilled" ? parseBptBitts(plan.value) : new Map();
  return parseBptSchedule(list.value, bitts);
}

async function northHbct() {
  const html = await fetchKr("https://custom.hktl.com/jsp/T01/sunsuk.jsp", {
    method: "POST",
    headers: FORM,
    body: "langType=K&mainType=T01&subType=01&optType=T&terminal=HBCTLIB",
  });
  return parseHbctSchedule(html);
}

function busanNorthBerths(context, scene) {
  return edgeCachedJson(
    context,
    "https://livediorama.internal/berths-v2/busan-north-port",
    600,
    async () => {
      const results = await Promise.allSettled([northBpt(), northHbct()]);
      const names = ["BPT", "HBCT"];
      const allCalls = [];
      const sourcesOk = [];
      results.forEach((r, idx) => {
        if (r.status === "fulfilled" && r.value.length > 0) {
          sourcesOk.push(names[idx]);
          allCalls.push(...r.value);
        }
      });
      return {
        scene,
        recordedAt: new Date().toISOString(),
        sourcesOk,
        attribution: "Official Busan North Port Terminal Berth Schedules (BPT Sinseondae/Gamman, Hutchison Ports Busan)",
        berths: selectActiveSlots(allCalls, Date.now()),
      };
    }
  );
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const scene = url.searchParams.get("scene") || "busan-new-port";
  if (scene === "busan-north-port") {
    return busanNorthBerths(context, scene);
  }
  if (scene !== "busan-new-port") {
    return jsonApiResponse({ scene, berths: [] }, 200);
  }

  return edgeCachedJson(
    context,
    "https://livediorama.internal/berths-v2/busan-new-port",
    600,
    async () => {
      const results = await Promise.allSettled([parsePnit(), parsePnc(), parseHpnt(), parseBnct()]);
      const allCalls = [];
      const sourcesOk = [];
      const names = ["PNIT", "PNC", "HPNT", "BNCT"];
      results.forEach((r, idx) => {
        if (r.status === "fulfilled" && r.value.length > 0) {
          sourcesOk.push(names[idx]);
          allCalls.push(...r.value);
        }
      });

      const berths = selectActiveSlots(allCalls, Date.now());
      return {
        scene,
        recordedAt: new Date().toISOString(),
        sourcesOk,
        attribution: "Official Busan New Port Terminal Berth Schedules (PNIT, PNC, HPNT, BNCT)",
        berths,
      };
    }
  );
}
