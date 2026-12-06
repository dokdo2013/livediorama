/**
 * Cloudflare Pages Function: /api/track?mmsi=441163000&window=6h
 * Viewport-only, edge-coalesced proxy for Open Waters vessel track (60s TTL).
 */
import { edgeCachedJson, jsonError } from "./_guard.js";

const MMSI_RE = /^\d{7,10}$/;
const ALLOWED_WINDOWS = new Set(["1h", "3h", "6h"]);

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const mmsi = url.searchParams.get("mmsi") || "";
  if (!MMSI_RE.test(mmsi)) {
    return jsonError(400, "invalid_mmsi");
  }
  const rawWin = url.searchParams.get("window") || "6h";
  const win = ALLOWED_WINDOWS.has(rawWin) ? rawWin : "6h";

  const cacheKeyUrl = `https://livediorama.internal/track-v2/${mmsi}/${win}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, 60, async () => {
      const upstream = await fetch(
        `https://ais.openwaters.io/v1/vessels/${mmsi}/track?window=${win}`,
        {
          headers: {
            "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!upstream.ok) throw new Error(`track_${upstream.status}`);
      const json = await upstream.json();
      return { geometry: json?.geometry ?? null };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
