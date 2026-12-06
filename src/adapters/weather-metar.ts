import type { HarborWeather } from "../types/diorama";

export async function fetchHarborWeather(
  station = "RKPK",
  fallback: HarborWeather | null = null
): Promise<HarborWeather | null> {
  try {
    const res = await fetch(`/api/weather?station=${encodeURIComponent(station)}`);
    if (res.ok) {
      const json = (await res.json()) as HarborWeather & { error?: string };
      if (json && !json.error) return json;
    }
  } catch {
    // fallback in static / offline environments
  }
  return fallback;
}
