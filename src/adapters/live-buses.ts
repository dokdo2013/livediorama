import { viewportApiFetch } from "./api-client";

/** One official bus event at a terminal (see functions/api/buses.js). */
export interface LiveBusRecord {
  id: string;
  kind: "arrival" | "departure";
  terminal: string;
  /** live = realtime official feed, timetable = official published timetable */
  source: "live" | "timetable";
  /** Absolute epoch ms of the terminal event (predicted arrival or scheduled departure) */
  atMs: number;
  operator: string;
  operatorKo: string;
  routeName: string;
  routeNameKo: string;
  destination: string;
  destinationKo: string;
  busClass: "premium" | "honors" | "general" | "city" | "coach";
  bay: string;
  bayKo: string;
  locationKo?: string;
  /** Official route geometry clipped to the diorama, when the feed publishes it (ODPT) */
  track?: [number, number][];
  stopRatio?: number;
  speedMps?: number;
}

export interface LiveBusSource {
  id: string;
  kind: "live" | "timetable";
  label: string;
  count: number;
  ok?: boolean;
  /** Live feed failed; these are the last good positions from the edge (<= 3 min old) */
  stale?: boolean;
  /** Upstream failure code, e.g. odpt_429 */
  error?: string;
  /** Route index served from "last-good" copy or bundled "snapshot" while it refreshes */
  index?: string;
}

export interface LiveBusPayload {
  scene: string;
  recordedAt: string;
  provider: string;
  sources: LiveBusSource[];
  buses: LiveBusRecord[];
  /** The live part of the feed is down (timetable only or last good copy) */
  degraded?: boolean;
}

export const LIVE_BUS_SCENES = new Set(["seoul-express-bus", "shinjuku-busta"]);

export async function fetchLiveBuses(sceneId: string): Promise<LiveBusPayload | null> {
  if (!LIVE_BUS_SCENES.has(sceneId)) return null;
  try {
    const res = await viewportApiFetch(`/api/buses?scene=${encodeURIComponent(sceneId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveBusPayload;
    if (!Array.isArray(data.buses)) return null;
    return data;
  } catch {
    return null;
  }
}
