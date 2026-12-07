import { viewportApiFetch } from "./api-client";

export interface LiveTrafficFlow {
  scene: string;
  recordedAt: string;
  live: boolean;
  provider: string;
  currentSpeedKmh: number | null;
  freeFlowSpeedKmh: number | null;
  speedFactor: number;
  /** null when the feed measures counts only (no speed), e.g. Japan's MLIT Traffic Volume API. */
  congestion: number | null;
  densityBoost: number;
  roadClosure: boolean;
  confidence: number | null;
  /** "volume" when only vehicle counts are measured: speed is unknown and stays simulated. */
  metric?: "volume";
  /** Measured volume vs the same stations' typical volume for that hour (1 = typical). */
  volumeRatio?: number;
  /** End of the newest observed slot (volume feeds lag real time). */
  observedAt?: string;
  /** Required upstream attribution / notice strings (verbatim, not translated). */
  attribution?: string;
  notice?: string;
}

/** True when the live feed carries measured counts only (density), not speed. */
export function isVolumeOnlyTraffic(flow: LiveTrafficFlow | null): boolean {
  return Boolean(flow?.live && flow.metric === "volume" && flow.currentSpeedKmh == null);
}

/** Minutes between the newest observed slot and nowMs, or null without observedAt. */
export function trafficObservedAgoMin(flow: LiveTrafficFlow | null, nowMs: number): number | null {
  const at = flow?.observedAt ? Date.parse(flow.observedAt) : NaN;
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.round((nowMs - at) / 60000));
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
