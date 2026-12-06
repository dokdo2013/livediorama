import { viewportApiFetch } from "./api-client";

export interface LiveTrafficFlow {
  scene: string;
  recordedAt: string;
  live: boolean;
  provider: string;
  currentSpeedKmh: number | null;
  freeFlowSpeedKmh: number | null;
  speedFactor: number;
  congestion: number;
  densityBoost: number;
  roadClosure: boolean;
  confidence: number | null;
}

export async function fetchLiveTraffic(sceneId: string): Promise<LiveTrafficFlow | null> {
  try {
    const res = await viewportApiFetch(`/api/traffic?scene=${encodeURIComponent(sceneId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveTrafficFlow;
    if (typeof data.speedFactor !== "number") return null;
    return data;
  } catch {
    return null;
  }
}
