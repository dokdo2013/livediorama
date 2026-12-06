/**
 * Cloudflare Pages Function: /api/ais?scene=<maritime_scene_id>
 * Viewport-only, scene-allowlisted, edge-coalesced proxy for Open Waters AIS (20s TTL).
 * Rejects arbitrary bbox queries from outside our 24 scenes.
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || !cfg.aisBbox) {
    return jsonError(400, "invalid_scene");
  }

  const cacheKeyUrl = `https://livediorama.internal/ais-v2/${encodeURIComponent(sceneId)}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, 20, async () => {
      const upstreamUrl = `https://ais.openwaters.io/v1/vessels?bbox=${encodeURIComponent(cfg.aisBbox)}&max_age=2h`;
      const upstream = await fetch(upstreamUrl, {
        headers: {
          "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!upstream.ok) {
        throw new Error(`upstream_${upstream.status}`);
      }
      const raw = await upstream.json();
      // Viewport-minimal shaping: return only fields needed for canvas rendering
      const features = Array.isArray(raw?.features)
        ? raw.features.slice(0, 220).map((f) => {
            const p = f.properties || {};
            return {
              id: f.id,
              geometry: f.geometry,
              properties: {
                mmsi: p.mmsi,
                name: p.name,
                flag: p.flag,
                type: p.type,
                length: p.length,
                beam: p.beam,
                destination: p.destination,
                nav_status: p.nav_status,
                sog: p.sog,
                cog: p.cog,
                heading: p.heading,
                seen: p.seen,
              },
            };
          })
        : [];
      return { type: "FeatureCollection", features };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
