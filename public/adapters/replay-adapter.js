/**
 * Boundary 1 (Adapter): Recorded sample replay loader.
 * Enables zero-API-key local development, 6h timelapse mode, and graceful upstream fallback.
 */
export async function loadSampleReplay(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load sample replay (${res.status})`);
  }
  const data = await res.json();
  return {
    recordedAt: data.recordedAt || new Date().toISOString(),
    weather: data.weather || null,
    attribution: data.attribution || "",
    vessels: Array.isArray(data.vessels) ? data.vessels : [],
  };
}
