/**
 * Cloudflare Pages Function: /api/flights?scene=<aviation_scene_id>
 * Viewport-only, scene-allowlisted, edge-coalesced live ADS-B aggregator (15s TTL).
 * Rejects arbitrary global lat/lon queries so paid/free ADS-B quotas cannot be scraped externally.
 * When env.FLIGHTAWARE_API_KEY is set, each aircraft gains a `route` object (origin/destination,
 * gates, terminals, times) from FlightAware AeroAPI (see _flightaware.js for the budget math).
 * Enrichment never blocks positions: failures leave `route: null`.
 * When env.RELAY_URL + env.RELAY_SECRET are set, a home-egress relay fills in when the feeds refuse
 * Cloudflare egress (see fetchViaRelay).
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import { enrichWithFlightAware, loadAirportBoard } from "./_flightaware.js";

const FEET_TO_M = 0.3048;
const KT_TO_MPS = 0.514444;

/**
 * ADS-B identification is 8 six-bit characters in which 0 decodes to "@" (and
 * spaces pad). A transponder with no flight ID set reports "@@@@@@@@", which a
 * label then draws as a row of circled glyphs. Keep letters and digits only.
 */
export function cleanCallsign(value) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Registration marks keep their dash (D-AIMA, HL8001); anything else is dropped. */
export function cleanRegistration(value) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/^-+|-+$/g, "");
}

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
    const callsign = cleanCallsign(a.flight) || cleanRegistration(a.r) || hex.toUpperCase();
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
      registration: cleanRegistration(a.r) || null,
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

/**
 * Egress relay (ops/adsb-relay/relay.py, published at env.RELAY_URL through a dedicated Cloudflare
 * Tunnel on an always-on home host). Workers egress is refused by the free feeds (measured
 * 2026-12-07 from a Worker: adsb.fi 403, airplanes.live 403, adsb.lol 429 after the shared-IP daily
 * quota, OpenSky api and auth hosts both time out, so an OpenSky account would not help either).
 * The relay only serves the 8 aviation scenes, checks an HMAC of `${ts}\n${scene}` with
 * env.RELAY_SECRET (+-120 s), serialises upstream calls to <= 1 req/s and caches 10 s per scene.
 * With this function's 15 s edge cache the relay sees at most 8 calls per 15 s per colo.
 */
async function fetchViaRelay(env, sceneId) {
  const base = String(env.RELAY_URL || "").replace(/\/+$/, "");
  const ts = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(env.RELAY_SECRET)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}\n${sceneId}`));
  const sig = [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
  return fetch(`${base}/v1/adsb?scene=${encodeURIComponent(sceneId)}`, {
    headers: { "X-Relay-Ts": ts, "X-Relay-Sig": sig, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || cfg.domain !== "aviation") {
    return jsonError(400, "invalid_scene");
  }

  const { lat, lon, dist } = cfg;
  const faKey = (context.env && context.env.FLIGHTAWARE_API_KEY) || "";
  const faAirport = faKey && cfg.faAirport ? cfg.faAirport : "";
  const cacheKeyUrl = `https://livediorama.internal/flights-v5/${encodeURIComponent(sceneId)}/${faAirport ? "fa" : "adsb"}`;

  return edgeCachedJson(context, cacheKeyUrl, 15, async () => {
    // Airport board loads in parallel with ADS-B (edge-cached for BOARD_TTL_SEC, never throws)
    const boardPromise = faAirport ? loadAirportBoard(context, faAirport, faKey).catch(() => []) : null;
    const byHex = new Map();
    const sourcesOk = [];
    const sourcesErr = {};
    const noteErr = (tag, res, err) => {
      sourcesErr[tag] = res ? `http_${res.status}` : String((err && err.name) || "error").slice(0, 40);
    };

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
      } else noteErr("adsb.fi", res);
    } catch (err) {
      noteErr("adsb.fi", null, err);
    }

    // 2. Egress relay (home IP) when the direct adsb.fi call is refused at the Workers edge
    const env = context.env || {};
    if (byHex.size < 3 && env.RELAY_URL && env.RELAY_SECRET) {
      try {
        const res = await fetchViaRelay(env, sceneId);
        if (res.ok) {
          const data = await res.json();
          const tag = String(data?.source || "relay");
          const parsed = normalizeAdsbExchangeLike(data, tag);
          for (const a of parsed) if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
          sourcesOk.push(`relay:${tag}`);
        } else noteErr("relay", res);
      } catch (err) {
        noteErr("relay", null, err);
      }
    }

    // 3. adsb.lol direct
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
        } else noteErr("adsb.lol", res);
      } catch (err) {
        noteErr("adsb.lol", null, err);
      }
    }

    // 4. airplanes.live (free community ADS-B, same readsb v2 schema, radius in nm, max 250)
    if (byHex.size < 3) {
      try {
        const res = await fetch(
          `https://api.airplanes.live/v2/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.min(250, Math.round(dist))}`,
          {
            headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
            signal: AbortSignal.timeout(3500),
          }
        );
        if (res.ok) {
          const parsed = normalizeAdsbExchangeLike(await res.json(), "airplanes.live");
          for (const a of parsed) if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
          sourcesOk.push("airplanes.live");
        } else noteErr("airplanes.live", res);
      } catch (err) {
        noteErr("airplanes.live", null, err);
      }
    }

    const aircraft = [...byHex.values()].slice(0, 120);
    let enrichment = null;
    if (faAirport) {
      enrichment = await enrichWithFlightAware(context, aircraft, faAirport, faKey, boardPromise);
    } else {
      for (const a of aircraft) a.route = null;
    }

    return {
      recordedAt: new Date().toISOString(),
      sourcesOk,
      sourcesErr,
      attribution: faAirport
        ? "Live ADS-B via adsb.fi, adsb.lol & airplanes.live · Flight schedules and routes by FlightAware AeroAPI"
        : "Live ADS-B via adsb.fi, adsb.lol & airplanes.live",
      enrichment,
      aircraft,
    };
  });
}
