/**
 * Boundary 1 (Adapter): Open Waters AIS feed -> normalized LiveDiorama vessel stream.
 * Uses Cloudflare Pages Functions proxy (/api/ais, /api/track) in production
 * to edge-cache and stay well below upstream rate limits, with direct fallback for local static dev.
 */

export function normalizeGeoJsonVessels(geojson) {
  if (!geojson || !Array.isArray(geojson.features)) return [];
  const out = [];
  for (const f of geojson.features) {
    const p = f.properties || {};
    const c = f.geometry?.coordinates;
    if (!Array.isArray(c) || c.length < 2) continue;
    const mmsi = p.mmsi ?? f.id;
    if (!mmsi) continue;
    out.push({
      id: String(mmsi),
      mmsi,
      imo: p.imo ?? null,
      name: (p.name || `VESSEL ${mmsi}`).trim(),
      callsign: (p.callsign || "").trim(),
      flag: p.flag || "",
      shipType: Number(p.type) || 0,
      length: Number(p.length) || 0,
      beam: Number(p.beam) || 0,
      draught: Number(p.draught) || 0,
      destination: (p.destination || "").trim(),
      navStatus: p.nav_status ?? null,
      lon: Number(c[0]),
      lat: Number(c[1]),
      sog: Number(p.sog) || 0,
      cog: p.cog != null ? Number(p.cog) : null,
      heading: p.heading != null && p.heading !== 511 ? Number(p.heading) : null,
      seen: p.seen || null,
    });
  }
  return out;
}

export class OpenWatersAisAdapter {
  constructor({ bbox, maxAge = "2h" }) {
    this.bboxParam = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
    this.maxAge = maxAge;
    this.lastFetchedAt = null;
    this.source = "proxy";
  }

  async fetchSnapshot() {
    const proxyUrl = `/api/ais?bbox=${encodeURIComponent(this.bboxParam)}&max_age=${this.maxAge}`;
    const directUrl = `https://ais.openwaters.io/v1/vessels?bbox=${encodeURIComponent(this.bboxParam)}&max_age=${this.maxAge}`;

    // Try edge-cached proxy first
    try {
      const res = await fetch(proxyUrl, { headers: { Accept: "application/json" } });
      if (res.ok) {
        const json = await res.json();
        const vessels = normalizeGeoJsonVessels(json);
        if (vessels.length > 0) {
          this.lastFetchedAt = Date.now();
          this.source = "proxy";
          return { vessels, source: "proxy", attribution: json.attribution };
        }
      }
    } catch {
      // fall through to direct
    }

    // Fallback to direct Open Waters endpoint (for local static dev)
    const res = await fetch(directUrl, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      throw new Error(`Open Waters AIS HTTP ${res.status}`);
    }
    const json = await res.json();
    const vessels = normalizeGeoJsonVessels(json);
    this.lastFetchedAt = Date.now();
    this.source = "direct";
    return { vessels, source: "direct", attribution: json.attribution };
  }

  async fetchTrack(mmsi, windowStr = "6h") {
    const urls = [
      `/api/track?mmsi=${encodeURIComponent(mmsi)}&window=${windowStr}`,
      `https://ais.openwaters.io/v1/vessels/${encodeURIComponent(mmsi)}/track?window=${windowStr}`,
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = await res.json();
        const coords = json?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          return coords;
        }
      } catch {
        // try next
      }
    }
    return null;
  }
}
