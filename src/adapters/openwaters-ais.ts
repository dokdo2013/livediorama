import type { GeoBBox, VesselRecord } from "../types/diorama";
import { viewportApiFetch } from "./api-client";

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
    const isFerryFeed = p.source === "tfnsw_gtfs_rt";
    const rawMmsi = isFerryFeed ? 0 : (p.mmsi ?? f.id);
    const mmsi = Number(rawMmsi);
    const feedId = isFerryFeed ? String(f.id ?? "").trim() : "";
    if (isFerryFeed ? !feedId.startsWith("tfnsw-") : !Number.isFinite(mmsi) || mmsi <= 0) continue;

    const rawHdg = p.heading != null ? Number(p.heading) : null;
    out.push({
      id: isFerryFeed ? feedId : String(mmsi),
      mmsi: isFerryFeed ? 0 : mmsi,
      imo: p.imo != null ? Number(p.imo) : null,
      name: String(p.name || (isFerryFeed ? feedId : `VESSEL ${mmsi}`)).trim(),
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
      source: isFerryFeed ? "gtfs_rt" : "ais",
    });
  }
  return out;
}

/**
 * Scenes where no public terrestrial AIS receiver network covers the water, so the live feed is
 * expected to stay empty (measured 2026-12-07: Yangshan 0 vessels over 24 h in a wide bbox).
 * The UI says so instead of padding the harbour with sample ships (docs/data-provenance.md).
 */
export const NO_PUBLIC_AIS_COVERAGE: ReadonlySet<string> = new Set(["shanghai-yangshan"]);

/**
 * Scenes where the public AIS receiver network only picks up a few vessels (Busan New Port: 1-7 in the
 * scene box, measured 2026-12-15; widening the box only adds ships outside the scene). The HUD says the
 * live count is partial instead of letting a near-empty harbour look like the real traffic.
 */
export const SPARSE_PUBLIC_AIS_COVERAGE: ReadonlySet<string> = new Set(["busan-new-port"]);

export interface AisSnapshotResult {
  vessels: VesselRecord[];
  source: "proxy" | "direct";
  attribution?: string;
}

export class OpenWatersAisAdapter {
  readonly bboxParam: string;
  readonly sceneId?: string;
  readonly maxAge: string;
  lastFetchedAt: number | null = null;
  source: "proxy" | "direct" = "proxy";

  constructor({
    bbox,
    sceneId,
    maxAge = "2h",
  }: {
    bbox: GeoBBox;
    sceneId?: string;
    maxAge?: string;
  }) {
    this.bboxParam = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
    this.sceneId = sceneId;
    this.maxAge = maxAge;
  }

  async fetchSnapshot(): Promise<AisSnapshotResult> {
    const proxyUrl = this.sceneId
      ? `/api/ais?scene=${encodeURIComponent(this.sceneId)}`
      : `/api/ais?bbox=${encodeURIComponent(this.bboxParam)}&max_age=${this.maxAge}`;
    const res = await viewportApiFetch(proxyUrl);
    if (!res.ok) {
      throw new Error(`Viewport AIS HTTP ${res.status}`);
    }
    const json = (await res.json()) as RawGeoJsonCollection;
    const vessels = normalizeGeoJsonVessels(json);
    this.lastFetchedAt = Date.now();
    this.source = "proxy";
    return { vessels, source: "proxy", attribution: json.attribution };
  }

  async fetchTrack(mmsi: string | number, windowStr = "6h"): Promise<[number, number][] | null> {
    const encoded = encodeURIComponent(String(mmsi));
    try {
      const res = await viewportApiFetch(`/api/track?mmsi=${encoded}&window=${windowStr}`);
      if (!res.ok) return null;
      const json = (await res.json()) as { geometry?: { coordinates?: unknown } };
      const coords = json?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        return coords as [number, number][];
      }
    } catch {
      // ignore track fetch failure
    }
    return null;
  }
}
