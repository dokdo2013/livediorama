/**
 * Cloudflare Pages Function: /api/traffic?scene=<scene_id>
 * Viewport-only, edge-coalesced (180s TTL) live city road traffic congestion feed:
 * 1. TomTom Traffic Flow Segment API (when env.TOMTOM_API_KEY is configured — 2,500 free/day + pay-as-you-go)
 * 2. Transport for London (TfL Road API, keyless official live road status for london-st-pancras)
 * 3. Graceful non-fabricated fallback (live: false, neutral speedFactor: 1) when no key is set.
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";

async function fetchTomTomFlow(lat, lon, apiKey) {
  const url =
    `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json` +
    `?point=${lat.toFixed(5)},${lon.toFixed(5)}&unit=KMPH&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`tomtom_${res.status}`);
  const data = await res.json();
  const seg = data?.flowSegmentData;
  if (!seg || typeof seg.currentSpeed !== "number" || typeof seg.freeFlowSpeed !== "number") {
    return null;
  }
  const free = Math.max(10, seg.freeFlowSpeed);
  const curr = Math.max(4, seg.currentSpeed);
  const ratio = Math.max(0.22, Math.min(1.15, curr / free));
  const congestion = Math.max(0, Math.min(1, 1 - ratio));
  return {
    live: true,
    provider: "TomTom Live Traffic",
    currentSpeedKmh: Math.round(curr),
    freeFlowSpeedKmh: Math.round(free),
    speedFactor: Number(ratio.toFixed(2)),
    congestion: Number(congestion.toFixed(2)),
    densityBoost: Number((1 + congestion * 0.48).toFixed(2)),
    roadClosure: Boolean(seg.roadClosure),
    confidence: typeof seg.confidence === "number" ? seg.confidence : null,
  };
}

async function fetchTflRoadStatus() {
  const res = await fetch("https://api.tfl.gov.uk/Road", {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) return null;
  // Focus on central London corridors near Euston/King's Cross (A1, A40, A41, Inner Ring)
  const watched = list.filter((r) => /^(a1|a40|a41|a406|central)$/i.test(String(r.id || "")) || /ring|euston/i.test(String(r.displayName || "")));
  const sample = watched.length > 0 ? watched : list.slice(0, 8);
  let penalty = 0;
  for (const r of sample) {
    const sev = String(r.statusSeverity || "Good").toLowerCase();
    if (sev.includes("severe") || sev.includes("closed")) penalty += 0.65;
    else if (sev.includes("serious")) penalty += 0.42;
    else if (sev.includes("moderate") || sev.includes("minor")) penalty += 0.22;
  }
  const congestion = Math.max(0, Math.min(0.75, penalty / sample.length));
  const speedFactor = Math.max(0.32, 1 - congestion);
  return {
    live: true,
    provider: "Transport for London (TfL Road)",
    currentSpeedKmh: Math.round(42 * speedFactor),
    freeFlowSpeedKmh: 42,
    speedFactor: Number(speedFactor.toFixed(2)),
    congestion: Number(congestion.toFixed(2)),
    densityBoost: Number((1 + congestion * 0.42).toFixed(2)),
    roadClosure: false,
    confidence: 0.9,
  };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg) {
    return jsonError(400, "invalid_scene");
  }
  if (cfg.domain === "aviation") {
    return jsonError(400, "traffic_not_applicable");
  }

  const hasTomTom = Boolean(context.env && context.env.TOMTOM_API_KEY);
  const cacheKeyUrl = `https://livediorama.internal/traffic-v1/${encodeURIComponent(sceneId)}/${hasTomTom ? "tt" : "free"}`;

  try {
    return await edgeCachedJson(context, cacheKeyUrl, 180, async () => {
      if (hasTomTom) {
        try {
          const tt = await fetchTomTomFlow(cfg.lat, cfg.lon, context.env.TOMTOM_API_KEY);
          if (tt) {
            return { scene: sceneId, recordedAt: new Date().toISOString(), ...tt };
          }
        } catch {
          // fall through to regional free feed or neutral fallback
        }
      }

      if (sceneId === "london-st-pancras") {
        const tfl = await fetchTflRoadStatus();
        if (tfl) {
          return { scene: sceneId, recordedAt: new Date().toISOString(), ...tfl };
        }
      }

      return {
        scene: sceneId,
        recordedAt: new Date().toISOString(),
        live: false,
        provider: "time-of-day",
        currentSpeedKmh: null,
        freeFlowSpeedKmh: null,
        speedFactor: 1,
        congestion: 0,
        densityBoost: 1,
        roadClosure: false,
        confidence: null,
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
