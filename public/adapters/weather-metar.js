/**
 * Boundary 1 (Adapter): METAR weather adapter (RKPK Gimhae/Busan).
 */
export async function fetchHarborWeather(station = "RKPK", fallback = null) {
  try {
    const res = await fetch(`/api/weather?station=${encodeURIComponent(station)}`);
    if (res.ok) {
      const json = await res.json();
      if (json && !json.error) return json;
    }
  } catch {
    // ignore in local static mode
  }
  return fallback;
}
