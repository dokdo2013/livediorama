import type { GeoBBox, VesselRecord } from "../types/diorama";

interface RawGeoJsonFeature {
  id?: string | number;
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
}

interface RawGeoJsonCollection {
  features?: RawGeoJsonFeature[];
  attribution?: string;
}

export function normalizeGeoJsonVessels(geojson: unknown): VesselRecord[] {
  const data = geojson as RawGeoJsonCollection | null;
  if (!data || !Array.isArray(data.features)) return [];
  const out: VesselRecord[] = [];
  for (const f of data.features) {
    const p = f.properties ?? {};
    const c = f.geometry?.coordinates;
    if (!Array.isArray(c) || c.length < 2) continue;
    const rawMmsi = p.mmsi ?? f.id;
    const mmsi = Number(rawMmsi);
    if (!Number.isFinite(mmsi) || mmsi <= 0) continue;

    const rawHdg = p.heading != null ? Number(p.heading) : null;
    out.push({
      id: String(mmsi),
      mmsi,
      imo: p.imo != null ? Number(p.imo) : null,
      name: String(p.name || `VESSEL ${mmsi}`).trim(),
      callsign: String(p.callsign || "").trim(),
      flag: String(p.flag || ""),
      shipType: Number(p.type) || 0,
      length: Number(p.length) || 0,
      beam: Number(p.beam) || 0,
      draught: Number(p.draught) || 0,
      destination: String(p.destination || "").trim(),
      navStatus: p.nav_status != null ? Number(p.nav_status) : null,
      lon: Number(c[0]),
      lat: Number(c[1]),
      sog: Number(p.sog) || 0,
      cog: p.cog != null ? Number(p.cog) : null,
      heading: rawHdg != null && rawHdg !== 511 && Number.isFinite(rawHdg) ? rawHdg : null,
      seen: typeof p.seen === "string" ? p.seen : null,
    });
  }
  return out;
}

export interface AisSnapshotResult {
  vessels: VesselRecord[];
  source: "proxy" | "direct";
  attribution?: string;
}

export class OpenWatersAisAdapter {
  readonly bboxParam: string;
  readonly maxAge: string;
  lastFetchedAt: number | null = null;
  source: "proxy" | "direct" = "proxy";

  constructor({ bbox, maxAge = "2h" }: { bbox: GeoBBox; maxAge?: string }) {
    this.bboxParam = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
    this.maxAge = maxAge;
  }

  async fetchSnapshot(): Promise<AisSnapshotResult> {
    const proxyUrl = `/api/ais?bbox=${encodeURIComponent(this.bboxParam)}&max_age=${this.maxAge}`;
    const directUrl = `https://ais.openwaters.io/v1/vessels?bbox=${encodeURIComponent(this.bboxParam)}&max_age=${this.maxAge}`;

    try {
      const res = await fetch(proxyUrl, { headers: { Accept: "application/json" } });
      if (res.ok) {
        const json = (await res.json()) as RawGeoJsonCollection;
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

    const res = await fetch(directUrl, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      throw new Error(`Open Waters AIS HTTP ${res.status}`);
    }
    const json = (await res.json()) as RawGeoJsonCollection;
    const vessels = normalizeGeoJsonVessels(json);
    this.lastFetchedAt = Date.now();
    this.source = "direct";
    return { vessels, source: "direct", attribution: json.attribution };
  }

  async fetchTrack(mmsi: string | number, windowStr = "6h"): Promise<[number, number][] | null> {
    const encoded = encodeURIComponent(String(mmsi));
    const urls = [
      `/api/track?mmsi=${encoded}&window=${windowStr}`,
      `https://ais.openwaters.io/v1/vessels/${encoded}/track?window=${windowStr}`,
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = (await res.json()) as { geometry?: { coordinates?: unknown } };
        const coords = json?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          return coords as [number, number][];
        }
      } catch {
        // try next
      }
    }
    return null;
  }
}
