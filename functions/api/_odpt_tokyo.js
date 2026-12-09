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

export async function fetchTokyoOdpt(apiKey) {
  if (!apiKey) return { provider: "ODPT Tokyo (key pending)", trains: [] };
  const url =
    "https://api.odpt.org/api/v4/odpt:Train?odpt:operator=odpt.Operator:TokyoMetro" +
    `&odpt:railway=odpt.Railway:TokyoMetro.Marunouchi&acl:consumerKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`odpt_${res.status}`);
  return { provider: "ODPT Tokyo Metro (live position)", trains: marunouchiNearTokyo(await res.json()) };
}
