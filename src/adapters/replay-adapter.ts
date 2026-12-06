import type { SampleReplayData } from "../types/diorama";

export async function loadSampleReplay(url: string): Promise<SampleReplayData> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load sample replay (${res.status})`);
  }
  const data = (await res.json()) as Partial<SampleReplayData>;
  return {
    scene: data.scene,
    recordedAt: data.recordedAt ?? new Date().toISOString(),
    weather: data.weather ?? null,
    attribution: data.attribution ?? "",
    vessels: Array.isArray(data.vessels) ? data.vessels : [],
  };
}
