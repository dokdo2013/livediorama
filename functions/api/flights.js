/**
 * Cloudflare Pages Function: /api/flights?scene=<aviation_scene_id>
 * Viewport-only, scene-allowlisted, edge-coalesced live ADS-B aggregator (15s TTL).
 * Rejects arbitrary global lat/lon queries so paid/free ADS-B quotas cannot be scraped externally.
 * Each airline callsign is first resolved against the free VRS standing-data route table
 * (_routes.js: origin/destination only, checked against the live position). When
 * env.FLIGHTAWARE_API_KEY is set, FlightAware AeroAPI adds gates, terminals, times and status and
 * wins where it matches (see _flightaware.js for the budget math). `route.routeSource` says which:
 * "flightaware", "flightaware+vrs-standing-data" or "vrs-standing-data".
 * Enrichment never blocks positions: failures leave `route: null`.
 * When env.RELAY_URL + env.RELAY_SECRET are set, positions come from a home-egress relay first, because
 * the feeds refuse Cloudflare egress (see loadFromRelay); direct feeds are tried only if it fails.
 * sourcesErr carries the reason of every failed source (relay errors include the per-feed causes).
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import { enrichWithFlightAware, readBoardState } from "./_flightaware.js";
import { gateboardFromState } from "./_gateboard.js";
import { fetchIncheonOfficialGateboard, mergeGateboards } from "./_incheon_flights.js";
import { fetchGlobalOfficialGateboard, OFFICIAL_GLOBAL_AIRPORT_SCENES } from "./_global_gateboards.js";
import { mergeRoutes, resolveRouteDb, ROUTE_DB_SOURCE } from "./_routes.js";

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
 * The relay keeps every recently requested scene warm in a background poller (adsb.fi, adsb.lol
 * fallback) and answers from that cache at once. The request signs the scene and its coordinates:
 * HMAC-SHA256(env.RELAY_SECRET, relaySignatureMessage(...)), +-120 s.
 */
export function relaySignatureMessage(ts, sceneId, lat, lon, dist) {
  return `${ts}\n${sceneId}\n${lat}\n${lon}\n${dist}`;
}

/** Relay query coordinates as the exact strings that are signed. */
export function relayCoords(cfg) {
  return { lat: cfg.lat.toFixed(4), lon: cfg.lon.toFixed(4), dist: String(Math.round(cfg.dist)) };
}

/**
 * sourcesErr text for the relay: HTTP status (or abort/network error name) plus the per-feed errors
 * the relay reported, e.g. "http_502 adsb.fi=http_429 adsb.lol=daily_cap".
 */
export function describeRelayError(status, body, errName) {
  const head = status ? `http_${status}` : String(errName || "error").slice(0, 40);
  const parts = [head];
  if (body && typeof body === "object") {
    if (typeof body.error === "string" && body.error) parts.push(body.error.slice(0, 20));
    const errs = body.errors && typeof body.errors === "object" ? body.errors : {};
    for (const [k, v] of Object.entries(errs).slice(0, 3)) parts.push(`${String(k).slice(0, 16)}=${String(v).slice(0, 24)}`);
  }
  return parts.join(" ");
}

export const RELAY_TIMEOUT_MS = 7000;
export const RELAY_RETRY_TIMEOUT_MS = 3000;

async function fetchViaRelay(env, sceneId, cfg, timeoutMs) {
  const base = String(env.RELAY_URL || "").replace(/\/+$/, "");
  const ts = String(Math.floor(Date.now() / 1000));
  const { lat, lon, dist } = relayCoords(cfg);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(env.RELAY_SECRET)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(relaySignatureMessage(ts, sceneId, lat, lon, dist))
  );
  const sig = [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const qs = `scene=${encodeURIComponent(sceneId)}&lat=${lat}&lon=${lon}&dist=${dist}`;
  return fetch(`${base}/v1/adsb?${qs}`, {
    headers: { "X-Relay-Ts": ts, "X-Relay-Sig": sig, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Relay call with one short retry for a cold scene (503) or a network error. Never throws.
 * Returns { data } on success or { error } with a sourcesErr string.
 */
async function loadFromRelay(env, sceneId, cfg) {
  let lastError = "error";
  for (const timeoutMs of [RELAY_TIMEOUT_MS, RELAY_RETRY_TIMEOUT_MS]) {
    let retry = false;
    try {
      const res = await fetchViaRelay(env, sceneId, cfg, timeoutMs);
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (res.ok && body && (Array.isArray(body.ac) || Array.isArray(body.aircraft))) return { data: body };
      lastError = describeRelayError(res.status, body);
      retry = res.status === 503;
    } catch (err) {
      const name = String((err && err.name) || "error");
      lastError = describeRelayError(0, null, name);
      retry = name !== "TimeoutError" && name !== "AbortError";
    }
    if (!retry) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { error: lastError };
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
  const dataGoKey = (context.env && context.env.DATA_GO_KR_KEY) || "";
  const useIcnOfficial = sceneId === "incheon-airport" && Boolean(dataGoKey);
  const useGlobalOfficial = OFFICIAL_GLOBAL_AIRPORT_SCENES.has(sceneId);
  const officialTag = useIcnOfficial ? "-icn" : useGlobalOfficial ? "-off" : "";
  const cacheKeyUrl = `https://livediorama.internal/flights-v10/${encodeURIComponent(sceneId)}/${faAirport ? "fa" : "adsb"}${officialTag}`;

  return edgeCachedJson(context, cacheKeyUrl, 15, async () => {
    // Cached airport board state + optional official airport live board load in parallel with ADS-B
    const boardPromise = faAirport ? readBoardState(faAirport) : null;
    const officialPromise = useIcnOfficial
      ? fetchIncheonOfficialGateboard(context, dataGoKey, Date.now())
      : useGlobalOfficial
        ? fetchGlobalOfficialGateboard(context, sceneId, Date.now())
        : null;
    const byHex = new Map();
    const sourcesOk = [];
    const sourcesErr = {};
    let relayAgeSec = null;
    const noteErr = (tag, res, err) => {
      sourcesErr[tag] = res ? `http_${res.status}` : String((err && err.name) || "error").slice(0, 40);
    };

    // 1. Egress relay (home IP) first: the feeds refuse Workers egress directly
    const env = context.env || {};
    let relayOk = false;
    if (env.RELAY_URL && env.RELAY_SECRET) {
      const r = await loadFromRelay(env, sceneId, cfg);
      if (r.data) {
        const tag = String(r.data.source || "relay");
        for (const a of normalizeAdsbExchangeLike(r.data, tag)) byHex.set(a.icao24, a);
        sourcesOk.push(`relay:${tag}`);
        relayOk = true;
        relayAgeSec = typeof r.data.ageSec === "number" ? r.data.ageSec : null;
        const errs = r.data.errors && typeof r.data.errors === "object" ? r.data.errors : {};
        for (const [k, v] of Object.entries(errs).slice(0, 3)) {
          sourcesErr[`relay:${String(k).slice(0, 16)}`] = String(v).slice(0, 24);
        }
      } else {
        sourcesErr.relay = r.error;
      }
    }

    // 2. Direct feeds only when the relay is missing or failed
    if (!relayOk) {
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
    }

    // 3. adsb.lol direct
    if (!relayOk && byHex.size < 3) {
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
    if (!relayOk && byHex.size < 3) {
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
    // Free route table first (cached; at most ROUTE_FETCHES_PER_REQUEST new callsigns per poll)
    const db = await resolveRouteDb(context, sceneId, aircraft);
    const routeKnown = new Set();
    for (const a of aircraft) if (db.legs.has(a.icao24)) routeKnown.add(String(a.callsign).toUpperCase());
    let enrichment;
    let gateboard = gateboardFromState(cfg.faAirport || cfg.weather || null, null, Date.now());
    if (faAirport) {
      enrichment = await enrichWithFlightAware(context, aircraft, faAirport, faKey, boardPromise, routeKnown, (state, nowMs) => {
        gateboard = gateboardFromState(faAirport, state, nowMs);
      });
    } else {
      for (const a of aircraft) a.route = null;
      enrichment = { provider: "VRS standing data", matched: 0, total: aircraft.length };
    }
    if (officialPromise) {
      const officialBoard = await officialPromise;
      if (officialBoard && (officialBoard.parked.length > 0 || (officialBoard.taxiing && officialBoard.taxiing.length > 0))) {
        gateboard = mergeGateboards(gateboard, officialBoard);
      }
    }
    const counts = mergeRoutes(aircraft, db.legs);
    enrichment.routeMatched = counts.routeMatched;
    enrichment.faMatched = counts.faMatched;
    enrichment.routeSources = { flightaware: counts.faMatched, [ROUTE_DB_SOURCE]: counts.dbMatched };
    enrichment.routeDb = db.stats;

    const OFFICIAL_ATTRIBUTION = {
      incheon: "Official Incheon Airport (IIAC / data.go.kr)",
      haneda: "Official Tokyo Haneda Airport (tokyo-haneda.com)",
      heathrow: "Official London Heathrow Airport",
      frankfurt: "Official Frankfurt Airport (Fraport)",
      dubai: "Official Dubai Airports (DXB)",
    };
    const offKey = String(gateboard?.source || "").replace(/^flightaware\+/, "");
    const officialAttr = OFFICIAL_ATTRIBUTION[offKey] || "";
    return {
      recordedAt: new Date().toISOString(),
      sourcesOk,
      sourcesErr,
      relayAgeSec,
      attribution: faAirport
        ? officialAttr
          ? `Live ADS-B via adsb.fi, adsb.lol & airplanes.live · ${officialAttr} & FlightAware AeroAPI gates/routes · Other routes from VRS standing data (CC0)`
          : "Live ADS-B via adsb.fi, adsb.lol & airplanes.live · Flight schedules, gates and routes by FlightAware AeroAPI · Other routes from VRS standing data (community, CC0) via adsb.lol"
        : officialAttr
          ? `Live ADS-B via adsb.fi, adsb.lol & airplanes.live · ${officialAttr} gates/stands · Routes from VRS standing data (CC0)`
          : "Live ADS-B via adsb.fi, adsb.lol & airplanes.live · Routes from VRS standing data (community, CC0) via adsb.lol",
      enrichment,
      gateboard,
      aircraft,
    };
  });
}
