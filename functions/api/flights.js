/**
 * Cloudflare Pages Function: /api/flights?scene=<aviation_scene_id>
 * Viewport-only, scene-allowlisted, edge-coalesced live ADS-B aggregator (15s TTL).
 * Rejects arbitrary global lat/lon queries so paid/free ADS-B quotas cannot be scraped externally.
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";

const FEET_TO_M = 0.3048;
const KT_TO_MPS = 0.514444;

function normalizeAdsbExchangeLike(data, feedTag) {
  const list = Array.isArray(data?.aircraft)
    ? data.aircraft
    : Array.isArray(data?.ac)
      ? data.ac
      : [];
  const out = [];
  for (const a of list) {
    if (typeof a.lat !== "number" || typeof a.lon !== "number") continue;
    if (a.t === "TWR" || a.t === "GND" || a.category === "C1" || a.category === "C2") continue;
    const hex = String(a.hex || "").trim().toLowerCase();
    if (!hex) continue;
    const callsign = String(a.flight || a.r || hex).trim().toUpperCase();
    const onGround = a.alt_baro === "ground" || a.alt_geom === "ground";
    const altFt =
      typeof a.alt_baro === "number"
        ? a.alt_baro
        : typeof a.alt_geom === "number"
          ? a.alt_geom
          : 0;
    const altM = onGround ? 0 : Math.max(0, Math.round(altFt * FEET_TO_M));
    const gsKt = typeof a.gs === "number" ? a.gs : 0;
    const track =
      typeof a.track === "number"
        ? a.track
        : typeof a.true_heading === "number"
          ? a.true_heading
          : 0;
    const vrate =
      typeof a.baro_rate === "number"
        ? a.baro_rate
        : typeof a.geom_rate === "number"
          ? a.geom_rate
          : 0;
    out.push({
      id: hex,
      icao24: hex,
      callsign,
      aircraftType: String(a.t || "JET").trim().toUpperCase(),
      lon: Number(a.lon.toFixed(5)),
      lat: Number(a.lat.toFixed(5)),
      altitudeM: altM,
      speedKt: Math.round(gsKt),
      speedMps: Number((gsKt * KT_TO_MPS).toFixed(1)),
      heading: Math.round(((track % 360) + 360) % 360),
      verticalRateFpm: Math.round(vrate),
      onGround,
      source: "adsb",
      feed: feedTag,
    });
  }
  return out;
}

function normalizeOpenSky(data) {
  const states = Array.isArray(data?.states) ? data.states : [];
  const out = [];
  for (const s of states) {
    const lon = s[5];
    const lat = s[6];
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    const hex = String(s[0] || "").trim().toLowerCase();
    if (!hex) continue;
    const callsign = String(s[1] || hex).trim().toUpperCase();
    const onGround = Boolean(s[8]);
    const altM = onGround ? 0 : Math.max(0, Math.round(Number(s[7] ?? s[13] ?? 0)));
    const velMps = typeof s[9] === "number" ? s[9] : 0;
    const heading =
      typeof s[10] === "number" ? Math.round(((s[10] % 360) + 360) % 360) : 0;
    const vrateMps = typeof s[11] === "number" ? s[11] : 0;
    out.push({
      id: hex,
      icao24: hex,
      callsign,
      aircraftType: "JET",
      lon: Number(lon.toFixed(5)),
      lat: Number(lat.toFixed(5)),
      altitudeM: altM,
      speedKt: Math.round(velMps / KT_TO_MPS),
      speedMps: Number(velMps.toFixed(1)),
      heading,
      verticalRateFpm: Math.round(vrateMps * 196.85),
      onGround,
      source: "adsb",
      feed: "opensky",
    });
  }
  return out;
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || cfg.domain !== "aviation") {
    return jsonError(400, "invalid_scene");
  }

  const { lat, lon, dist } = cfg;
  const cacheKeyUrl = `https://livediorama.internal/flights-v3/${encodeURIComponent(sceneId)}`;

  return edgeCachedJson(context, cacheKeyUrl, 15, async () => {
    const byHex = new Map();
    const sourcesOk = [];

    // 1. Primary: opendata.adsb.fi
    try {
      const res = await fetch(
        `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
        {
          headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (res.ok) {
        const parsed = normalizeAdsbExchangeLike(await res.json(), "adsb.fi");
        for (const a of parsed) byHex.set(a.icao24, a);
        sourcesOk.push("adsb.fi");
      }
    } catch {
      // fallback
    }

    // 2. Secondary: adsb.lol
    if (byHex.size < 3) {
      try {
        const res = await fetch(
          `https://api.adsb.lol/v2/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.round(dist)}`,
          {
            headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
            signal: AbortSignal.timeout(3500),
          }
        );
        if (res.ok) {
          const parsed = normalizeAdsbExchangeLike(await res.json(), "adsb.lol");
          for (const a of parsed) if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
          sourcesOk.push("adsb.lol");
        }
      } catch {
        // fallback
      }
    }

    // 3. Tertiary: OpenSky Network
    if (byHex.size < 2) {
      try {
        const dLat = dist * 0.017;
        const dLon = dist * 0.022;
        const osUrl = `https://opensky-network.org/api/states/all?lamin=${(lat - dLat).toFixed(3)}&lomin=${(lon - dLon).toFixed(3)}&lamax=${(lat + dLat).toFixed(3)}&lomax=${(lon + dLon).toFixed(3)}`;
        const res = await fetch(osUrl, {
          headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
          signal: AbortSignal.timeout(3000),
        });
        if (res.ok) {
          const parsed = normalizeOpenSky(await res.json());
          for (const a of parsed) if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
          sourcesOk.push("opensky");
        }
      } catch {
        // graceful empty
      }
    }

    return {
      recordedAt: new Date().toISOString(),
      sourcesOk,
      attribution: "Live ADS-B via adsb.fi, adsb.lol & OpenSky Network",
      aircraft: [...byHex.values()].slice(0, 120),
    };
  });
}
