import { viewportApiFetch } from "./api-client";

export interface LiveRailRecord {
  id: string;
  lineCode: string;
  name: string;
  destination: string;
  platform: string;
  etaSec: number;
  delayMin: number;
  source: "gtfs_rt";
}

export interface LiveRailPayload {
  scene: string;
  recordedAt: string;
  provider: string;
  trains: LiveRailRecord[];
}

export const LIVE_RAIL_SCENES = new Set([
  "zurich-hb",
  "london-st-pancras",
  "new-york-gct",
  "seoul-station",
  "tokyo-station",
]);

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
