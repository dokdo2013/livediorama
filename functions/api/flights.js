/**
 * Cloudflare Pages Function: /api/flights?lat=37.4602&lon=126.4407&dist=28
 * Zero-cost live ADS-B proxy using opendata.adsb.fi (primary) with adsb.lol and OpenSky fallbacks.
 * Edge-cached for 15 seconds. Non-commercial open-source visualization only.
 */
const FEET_TO_M = 0.3048;
const KT_TO_MPS = 0.514444;

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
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
    // Skip stationary ground control towers / radar beacons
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
      registration: String(a.r || "").trim(),
      lon: a.lon,
      lat: a.lat,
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
      registration: "",
      lon,
      lat,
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
  const lat = clampNum(url.searchParams.get("lat"), -85, 85, 37.4602);
  const lon = clampNum(url.searchParams.get("lon"), -180, 180, 126.4407);
  const distNm = clampNum(url.searchParams.get("dist"), 5, 60, 32);

  const cache = caches.default;
  const cacheKey = new Request(
    `https://livediorama.internal/flights-v2?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&dist=${Math.round(distNm)}`,
    { method: "GET" }
  );
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const byHex = new Map();
  const sourcesOk = [];

  // 1. Primary: opendata.adsb.fi (public open-data endpoint, fast global & KR/US coverage)
  try {
    const res = await fetch(
      `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(distNm)}`,
      {
        headers: {
          "User-Agent": "LiveDiorama/0.6 (https://diorama24.live; open-source)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (res.ok) {
      const json = await res.json();
      const parsed = normalizeAdsbExchangeLike(json, "adsb.fi");
      for (const a of parsed) byHex.set(a.icao24, a);
      sourcesOk.push("adsb.fi");
    }
  } catch {
    // try fallback
  }

  // 2. Secondary: adsb.lol
  if (byHex.size < 3) {
    try {
      const res = await fetch(
        `https://api.adsb.lol/v2/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.round(distNm)}`,
        {
          headers: { "User-Agent": "LiveDiorama/0.6 (https://diorama24.live)" },
          signal: AbortSignal.timeout(3500),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const parsed = normalizeAdsbExchangeLike(json, "adsb.lol");
        for (const a of parsed) {
          if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
        }
        sourcesOk.push("adsb.lol");
      }
    } catch {
      // try fallback
    }
  }

  // 3. Tertiary: OpenSky Network
  if (byHex.size < 2) {
    try {
      const dLat = distNm * 0.017;
      const dLon = distNm * 0.022;
      const osUrl = `https://opensky-network.org/api/states/all?lamin=${(lat - dLat).toFixed(3)}&lomin=${(lon - dLon).toFixed(3)}&lamax=${(lat + dLat).toFixed(3)}&lomax=${(lon + dLon).toFixed(3)}`;
      const res = await fetch(osUrl, {
        headers: { "User-Agent": "LiveDiorama/0.6 (https://diorama24.live)" },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const json = await res.json();
        const parsed = normalizeOpenSky(json);
        for (const a of parsed) {
          if (!byHex.has(a.icao24)) byHex.set(a.icao24, a);
        }
        sourcesOk.push("opensky");
      }
    } catch {
      // graceful empty fallback
    }
  }

  const payload = {
    recordedAt: new Date().toISOString(),
    sourcesOk,
    attribution: "Live ADS-B via adsb.fi, adsb.lol & OpenSky Network (non-commercial visualization)",
    aircraft: [...byHex.values()],
  };

  const response = new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=12, s-maxage=15",
      "Access-Control-Allow-Origin": "*",
    },
  });
  context.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
