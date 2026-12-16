import { viewportApiFetch } from "./api-client";

export interface LiveRailRecord {
  id: string;
  lineCode: string;
  name: string;
  destination: string;
  platform: string;
  etaSec: number;
  delayMin: number;
  /**
   * gtfs_rt = official GTFS-RT/open feeds; rtt = Realtime Trains (Network Rail); tfl = TfL Unified API;
   * official_timetable = an official published timetable with no live position (KORAIL via TAGO).
   */
  source: "gtfs_rt" | "rtt" | "tfl" | "official_timetable";
  /** Who published this record (shown on the entity card); defaults to the payload provider. */
  provider?: string;
  /**
   * Only place this train on a corridor whose seed lineCode equals its lineCode (no substring or
   * operator-family match). Used where sibling lines share a prefix but not a track, e.g. KTX
   * (Gyeongbu) vs KTX-Eum (Gangneung line).
   */
  strictLine?: boolean;
}

export interface LiveRailPayload {
  scene: string;
  recordedAt: string;
  provider: string;
  trains: LiveRailRecord[];
  /** Per-source record counts when a scene merges several feeds (e.g. London St Pancras). */
  sources?: Record<string, number>;
  /** Per-source failures; the payload still carries the sources that answered. */
  sourcesErr?: { source: string; error: string }[];
  /** Keyless official live vehicles at the station while the rail feed is unavailable (Tokyo: Toei Bus). */
  nearbyLive?: { provider: string; observedAt: string; live: number; routes: string[]; stale?: boolean; error?: string };
  /** Official live trains at stations joined to this one but with no corridor in the scene (Tokyo: Toei subway). Counted, not drawn. */
  nearbyRail?: { provider: string; observedAt: string; live: number; routes: string[] };
}

export const LIVE_RAIL_SCENES = new Set([
  "zurich-hb",
  "london-st-pancras",
  "new-york-gct",
  "seoul-station",
  "tokyo-station",
]);

/**
 * Seed lineCodes (public/scenes/<scene>/data/sample-trains.json) that each scene's live feed
 * actually reports. While the feed delivers, these corridors show live trains only; every other
 * corridor keeps a simulated vehicle labelled "Simulated (no live feed)". docs/data-provenance.md.
 */
export const LIVE_RAIL_COVERAGE: Readonly<Record<string, readonly string[] | "all">> = {
  // SBB stationboard lists every departure at Zürich HB (IC/IR/EC/ICE/TGV, S-Bahn, SZU).
  "zurich-hb": "all",
  // Realtime Trains (St Pancras International: Eurostar, Southeastern HS1, EMR, Thameslink; King's
  // Cross: LNER) and TfL arrivals (Victoria, Piccadilly).
  "london-st-pancras": ["Eurostar", "LNER", "HS1", "EMR", "Thameslink", "Victoria", "Piccadilly"],
  // MTA GTFS-RT: Metro-North (both GCT levels), subway 4/5/6/7 and LIRR (Grand Central Madison).
  "new-york-gct": ["MNR Upper", "MNR Lower", "LIRR Madison", "Lexington 456", "Line 7"],
  // Seoul real-time subway arrivals (Line 1/4, AREX, GTX-A) and the official KORAIL timetable
  // (TAGO train info: KTX, KTX-Cheongryong, KTX-Sancheon, KTX-Eum, ITX-Saemaeul, ITX-Maeum, Mugunghwa).
  "seoul-station": [
    "Line 1",
    "Line 4",
    "AREX Express",
    "GTX-A",
    "KTX",
    "KTX-Cheongryong",
    "KTX-Sancheon",
    "KTX-Eum",
    "ITX-Saemaeul",
    "ITX-Maeum",
    "Mugunghwa",
  ],
  // ODPT Tokyo Metro (Marunouchi). Since 2026-12-17 Tokyo Metro answers an empty position list, so this
  // corridor stays simulated and the HUD says why; Toei subway at Otemachi / Nihombashi is counted instead.
  // JR East real-time data exists only under the ODPT Challenge 2026 limited licence (and excludes the
  // Shinkansen); JR Central publishes no open feed. JR stays simulated.
  "tokyo-station": ["Marunouchi Line"],
};

export async function fetchLiveRail(sceneId: string): Promise<LiveRailPayload | null> {
  if (!LIVE_RAIL_SCENES.has(sceneId)) return null;
  try {
    const res = await viewportApiFetch(`/api/rail?scene=${encodeURIComponent(sceneId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveRailPayload;
    if (!Array.isArray(data.trains)) return null;
    return data;
  } catch {
    return null;
  }
}
