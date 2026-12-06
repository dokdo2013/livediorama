/**
 * Cloudflare Pages Function: /api/ais?scene=<maritime_scene_id>
 * Viewport-only, scene-allowlisted, edge-coalesced proxy for Open Waters AIS (20s TTL).
 * Rejects arbitrary bbox queries from outside our 24 scenes.
 * sydney-harbour additionally merges Transport for NSW Sydney Ferries GTFS-RT vehicle positions
 * (env.TFNSW_API_KEY, source "tfnsw_gtfs_rt", ids "tfnsw-<vehicle id>", AIS duplicates removed).
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import { dedupeFerriesAgainstAis, fetchTfnswFerries } from "./_ferries.js";

async function fetchOpenWaters(cfg) {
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
  return Array.isArray(raw?.features)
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
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || !cfg.aisBbox) {
    return jsonError(400, "invalid_scene");
  }

  const ferryKey = cfg.ferryFeed === "tfnsw-sydneyferries" ? (context.env && context.env.TFNSW_API_KEY) || "" : "";
  const cacheKeyUrl = `https://livediorama.internal/ais-v3/${encodeURIComponent(sceneId)}/${ferryKey ? "tfnsw" : "ais"}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, 20, async () => {
      const [aisRes, ferryRes] = await Promise.allSettled([
        fetchOpenWaters(cfg),
        ferryKey ? fetchTfnswFerries(ferryKey, cfg.aisBbox) : Promise.resolve([]),
      ]);
      const aisFeatures = aisRes.status === "fulfilled" ? aisRes.value : null;
      const ferries = ferryRes.status === "fulfilled" ? ferryRes.value : [];
      if (!aisFeatures && ferries.length === 0) {
        throw new Error("upstream_unavailable");
      }
      const merged = dedupeFerriesAgainstAis(ferries, aisFeatures || []);
      const sources = [];
      if (aisFeatures) sources.push("openwaters_ais");
      if (ferryKey && ferryRes.status === "fulfilled") sources.push("tfnsw_gtfs_rt");
      const payload = { type: "FeatureCollection", features: [...(aisFeatures || []), ...merged] };
      if (ferryKey) {
        payload.sources = sources;
        payload.attribution =
          "AIS via Open Waters · Sydney Ferries positions: Transport for NSW Open Data (CC BY 4.0)";
      }
      return payload;
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
