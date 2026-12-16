/**
 * ODPT Tokyo Metro Marunouchi trains around Tokyo Station (M-17).
 *
 * odpt:Train gives a position only (fromStation, and toStation while running between stations), not a
 * time. We keep only trains that are at Tokyo, running into Tokyo, or stopped one station before Tokyo
 * in the direction of travel, and turn that real position into a coarse ETA. Trains elsewhere on the
 * line or already past Tokyo are dropped (they used to be listed with made-up ETAs).
 */
const ST = "odpt.Station:TokyoMetro.Marunouchi.";
const TOKYO = `${ST}Tokyo`;
// Marunouchi order around Tokyo: Ginza (M-16) - Tokyo (M-17) - Otemachi (M-18).
// Toward Ikebukuro trains come from Ginza; toward Ogikubo/Honancho they come from Otemachi.
const PREV_BY_DIRECTION = {
  "odpt.RailDirection:TokyoMetro.Ikebukuro": `${ST}Ginza`,
  "odpt.RailDirection:TokyoMetro.Ogikubo": `${ST}Otemachi`,
  "odpt.RailDirection:TokyoMetro.Honancho": `${ST}Otemachi`,
};

export const ETA_AT_PLATFORM_SEC = 0;
export const ETA_RUNNING_IN_SEC = 60;
export const ETA_ONE_STATION_SEC = 150;

function lastPart(v, fallback) {
  const s = String(v || "");
  return s.split(".").pop() || fallback;
}

/** Pure: ODPT odpt:Train list -> LiveRailRecord[] for Tokyo Station (sorted by ETA). */
export function marunouchiNearTokyo(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list) {
    if (!/Marunouchi$/.test(String(t["odpt:railway"] || ""))) continue;
    const from = String(t["odpt:fromStation"] || "");
    const to = t["odpt:toStation"] ? String(t["odpt:toStation"]) : "";
    const dir = String(t["odpt:railDirection"] || "");
    let etaSec = null;
    if (from === TOKYO && !to) etaSec = ETA_AT_PLATFORM_SEC;
    else if (to === TOKYO) etaSec = ETA_RUNNING_IN_SEC;
    else if (!to && PREV_BY_DIRECTION[dir] && from === PREV_BY_DIRECTION[dir]) etaSec = ETA_ONE_STATION_SEC;
    if (etaSec === null) continue;
    const num = String(t["odpt:trainNumber"] || "");
    const destRaw = Array.isArray(t["odpt:destinationStation"]) ? t["odpt:destinationStation"][0] : "";
    const dest = lastPart(destRaw, lastPart(dir, "Tokyo"));
    out.push({
      id: `odpt-${num || out.length + 1}`,
      lineCode: "Marunouchi",
      name: `Tokyo Metro Marunouchi #${num || "?"} (${dest})`,
      destination: dest,
      platform: lastPart(dir, "Tokyo"),
      etaSec,
      delayMin: Math.round(Number(t["odpt:delay"] || 0) / 60),
      source: "gtfs_rt",
      provider: "ODPT Tokyo Metro (live position)",
    });
  }
  out.sort((a, b) => a.etaSec - b.etaSec);
  return out.slice(0, 10);
}

/**
 * Provider when the key works but Tokyo Metro returns no trains. Checked 2026-12-17 07:08 JST with an
 * approved consumerKey: odpt:Train for TokyoMetro answers 200 with an empty list at rush hour (a wrong key
 * answers 403), and the Tokyo Metro realtime dataset on ckan.odpt.org is GTFS-RT Alert only. The HUD says so
 * instead of "feed empty or unreachable".
 */
export const TOKYO_METRO_NO_POSITIONS = "ODPT Tokyo Metro (no public train positions)";

export async function fetchTokyoOdpt(apiKey) {
  if (!apiKey) return { provider: "ODPT Tokyo (key pending)", trains: [] };
  const url =
    "https://api.odpt.org/api/v4/odpt:Train?odpt:operator=odpt.Operator:TokyoMetro" +
    `&odpt:railway=odpt.Railway:TokyoMetro.Marunouchi&acl:consumerKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`odpt_${res.status}`);
  const list = await res.json();
  if (Array.isArray(list) && list.length === 0) return { provider: TOKYO_METRO_NO_POSITIONS, trains: [] };
  return { provider: "ODPT Tokyo Metro (live position)", trains: marunouchiNearTokyo(list) };
}

/**
 * Toei subway positions are still published with the key (2026-12-17: 106 Toei trains at 07:08 JST).
 * The two Toei stations joined to Tokyo Station on foot are Mita Line Otemachi (I-09) and Asakusa Line
 * Nihombashi (A-13). Trains stopped at, or running into, either one are counted. Counted, not drawn: the
 * Tokyo Station scene has no Toei corridor, and a train is never put on another line's track.
 */
export const TOEI_SUBWAY_STOPS = {
  "odpt.Station:Toei.Mita.Otemachi": "三田線 大手町",
  "odpt.Station:Toei.Asakusa.Nihombashi": "浅草線 日本橋",
};
export const TOEI_SUBWAY_MAX_AGE_MS = 5 * 60 * 1000;

/** Pure: odpt:Train list -> { live, routes } for Toei trains at / into Otemachi (Mita) and Nihombashi (Asakusa). */
export function toeiSubwayNearTokyo(list, nowMs = Date.now()) {
  if (!Array.isArray(list)) return { live: 0, routes: [] };
  const routes = new Set();
  let live = 0;
  for (const t of list) {
    const from = String(t?.["odpt:fromStation"] || "");
    const to = t?.["odpt:toStation"] ? String(t["odpt:toStation"]) : "";
    const stop = to ? to : from;
    if (!TOEI_SUBWAY_STOPS[stop]) continue;
    const at = Date.parse(String(t["dc:date"] || ""));
    if (!Number.isFinite(at) || nowMs - at > TOEI_SUBWAY_MAX_AGE_MS) continue;
    live += 1;
    routes.add(TOEI_SUBWAY_STOPS[stop]);
  }
  return { live, routes: [...routes].sort() };
}

export async function fetchToeiSubwayNearTokyo(apiKey, nowMs = Date.now()) {
  if (!apiKey) return null;
  const url =
    "https://api.odpt.org/api/v4/odpt:Train?odpt:operator=odpt.Operator:Toei" +
    `&odpt:railway=odpt.Railway:Toei.Mita,odpt.Railway:Toei.Asakusa&acl:consumerKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`odpt_toei_${res.status}`);
  const r = toeiSubwayNearTokyo(await res.json(), nowMs);
  return { provider: "ODPT Toei Subway (live position)", observedAt: new Date(nowMs).toISOString(), ...r };
}

/**
 * Keyless official live data at Tokyo Station while the ODPT consumerKey is pending:
 * Toei Bus routes that stop at the Tokyo Station Marunouchi / Yaesu poles (from odpt:BusstopPole,
 * 2026-12-15). api-public.odpt.org serves Toei Bus positions without a key. Only the count of buses
 * running on these routes is reported (no train is invented from it).
 */
export const TOKYO_STATION_TOEI_ROUTES = [
  "Higashi15",
  "Higashi16",
  "Higashi22",
  "Higashi42-1",
  "Higashi43",
  "T03",
  "T04",
  "T05-1",
  "T05-2",
  "T05-2Shutsunyuu",
];
export const TOEI_BUS_MAX_AGE_MS = 5 * 60 * 1000;

/** Official on-board route label: "Higashi42-1" -> "東42-1", "T05-2Shutsunyuu" -> "都05-2(出入)". */
export function toeiRouteLabel(code) {
  const c = String(code || "");
  const m = /^(Higashi|T)(\d+(?:-\d+)?)(Shutsunyuu)?$/.exec(c);
  if (!m) return c;
  return `${m[1] === "T" ? "都" : "東"}${m[2]}${m[3] ? "(出入)" : ""}`;
}

/** Pure: odpt:Bus list -> { live, routes } for the Tokyo Station routes, dropping records older than 5 min. */
export function toeiBusesAtTokyo(list, nowMs = Date.now()) {
  if (!Array.isArray(list)) return { live: 0, routes: [] };
  const want = new Set(TOKYO_STATION_TOEI_ROUTES.map((r) => `odpt.Busroute:Toei.${r}`));
  const routes = new Set();
  let live = 0;
  for (const b of list) {
    const route = String(b?.["odpt:busroute"] || "");
    if (!want.has(route)) continue;
    const t = Date.parse(String(b["dc:date"] || ""));
    if (!Number.isFinite(t) || nowMs - t > TOEI_BUS_MAX_AGE_MS) continue;
    live += 1;
    routes.add(toeiRouteLabel(route.split(".").pop()));
  }
  return { live, routes: [...routes].sort() };
}

export async function fetchToeiNearTokyo(nowMs = Date.now()) {
  const routes = TOKYO_STATION_TOEI_ROUTES.map((r) => `odpt.Busroute:Toei.${r}`).join(",");
  const res = await fetch(`https://api-public.odpt.org/api/v4/odpt:Bus?odpt:busroute=${routes}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`odpt_public_${res.status}`);
  const r = toeiBusesAtTokyo(await res.json(), nowMs);
  return { provider: "ODPT Toei Bus (keyless public API)", observedAt: new Date(nowMs).toISOString(), ...r };
}

/** Keep the last good Toei count for this long when one upstream call fails (marked stale). */
export const TOEI_LAST_GOOD_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Pure: pick what to report when the live Toei call failed. A last-good reading younger than 5 min is
 * returned with stale:true and the error; anything older is dropped so the HUD never shows an old count as live.
 */
export function toeiFallback(lastGood, error, nowMs = Date.now()) {
  const t = Date.parse(String(lastGood?.observedAt || ""));
  if (!lastGood || !Number.isFinite(t) || nowMs - t > TOEI_LAST_GOOD_MAX_AGE_MS) return null;
  return { ...lastGood, stale: true, error: String(error || "upstream") };
}
