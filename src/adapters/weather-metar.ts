import type { HarborWeather } from "../types/diorama";
import { viewportApiFetch } from "./api-client";

export async function fetchHarborWeather(
  sceneOrStation = "RKPK",
  fallback: HarborWeather | null = null,
  isSceneId = false
): Promise<HarborWeather | null> {
  try {
    const query = isSceneId
      ? `/api/weather?scene=${encodeURIComponent(sceneOrStation)}`
      : `/api/weather?station=${encodeURIComponent(sceneOrStation)}`;
    const res = await viewportApiFetch(query);
    if (res.ok) {
      const json = (await res.json()) as HarborWeather & { error?: string };
      if (json && !json.error) return json;
    }
  } catch {
    // fallback in static / offline environments
  }
  return fallback;
}
