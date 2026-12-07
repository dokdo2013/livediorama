import { viewportApiFetch } from "./api-client";

export interface LiveRailRecord {
  id: string;
  lineCode: string;
  name: string;
  destination: string;
  platform: string;
  etaSec: number;
  delayMin: number;
  /** gtfs_rt = official GTFS-RT/open feeds; rtt = Realtime Trains (Network Rail); tfl = TfL Unified API */
  source: "gtfs_rt" | "rtt" | "tfl";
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
  // Realtime Trains (St Pancras International: Eurostar, Southeastern HS1, EMR, Thameslink) and
  // TfL arrivals (Victoria, Piccadilly). LNER runs from King's Cross, which the feed does not query.
  "london-st-pancras": ["Eurostar", "HS1", "EMR", "Thameslink", "Victoria", "Piccadilly"],
  // MTA GTFS-RT: Metro-North (both GCT levels) and subway 4/5/6/7. LIRR is not in the feed.
  "new-york-gct": ["MNR Upper", "MNR Lower", "Lexington 456", "Line 7"],
  // Seoul real-time subway arrivals: Line 1/4, AREX, GTX-A. KORAIL (KTX/ITX/Mugunghwa) has no feed.
  "seoul-station": ["Line 1", "Line 4", "AREX Express", "GTX-A"],
  // ODPT Tokyo Metro (Marunouchi). JR East / JR Central have no open real-time feed here.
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
