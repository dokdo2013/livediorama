/**
 * Transport for NSW Sydney Ferries GTFS-RT vehicle positions → AIS-shaped GeoJSON features.
 * Feed: https://api.transport.nsw.gov.au/v1/gtfs/vehiclepos/ferries/sydneyferries
 * Auth: header "Authorization: apikey <TFNSW_API_KEY>" (Transport for NSW Open Data Hub, CC BY 4.0).
 *
 * Ferries carry no MMSI in GTFS-RT, so ids are "tfnsw-<vehicle id>" and mmsi stays null (never faked).
 */
import { parseVehiclePositions } from "./_gtfsrt.js";

export const TFNSW_FERRY_URL = "https://api.transport.nsw.gov.au/v1/gtfs/vehiclepos/ferries/sydneyferries";
const MPS_TO_KT = 1.943844;

function parseBbox(bbox) {
  const [minLat, minLon, maxLat, maxLon] = String(bbox || "").split(",").map(Number);
  if (![minLat, minLon, maxLat, maxLon].every(Number.isFinite)) return null;
  return { minLat, minLon, maxLat, maxLon };
}

/** VehiclePosition records → GeoJSON features (source "tfnsw_gtfs_rt"), filtered to the scene bbox. */
export function ferryFeaturesFromPositions(positions, aisBbox, nowMs = Date.now()) {
  const box = parseBbox(aisBbox);
  const out = [];
  const seen = new Set();
  for (const p of positions || []) {
    if (box) {
      const padLat = (box.maxLat - box.minLat) * 0.15;
      const padLon = (box.maxLon - box.minLon) * 0.15;
      if (
        p.lat < box.minLat - padLat ||
        p.lat > box.maxLat + padLat ||
        p.lon < box.minLon - padLon ||
        p.lon > box.maxLon + padLon
      ) {
        continue;
      }
    }
    const vid = String(p.vehicleId || p.entityId || "").trim();
    if (!vid) continue;
    const id = `tfnsw-${vid}`.slice(0, 64);
    if (seen.has(id)) continue;
    seen.add(id);
    const ageSec = p.timestamp ? Math.max(0, Math.round(nowMs / 1000 - p.timestamp)) : null;
    if (ageSec != null && ageSec > 1800) continue;
    const bearing = Number.isFinite(p.bearing) ? Math.round(((p.bearing % 360) + 360) % 360) : null;
    const sog = Number.isFinite(p.speedMps) && p.speedMps >= 0 ? Number((p.speedMps * MPS_TO_KT).toFixed(1)) : null;
    // Sydney Ferries GTFS-RT: vehicle.id is the vessel name ("Clontarf") and vehicle.label is the
    // trip headsign ("05:50am Circular Quay - Manly"). Numeric ids fall back to the label as name.
    const label = String(p.label || "").trim();
    const vidStr = String(vid).trim();
    const labelIsHeadsign = /\d{1,2}:\d{2}\s*[ap]m|\s-\s/i.test(label);
    const vesselName = /[A-Za-z]/.test(vidStr) && (labelIsHeadsign || !label) ? vidStr : label || `Sydney Ferry ${vidStr}`;
    const headsign = labelIsHeadsign ? label.replace(/^\d{1,2}:\d{2}\s*[ap]m\s*/i, "").trim() : "";
    out.push({
      id,
      geometry: { type: "Point", coordinates: [Number(p.lon.toFixed(6)), Number(p.lat.toFixed(6))] },
      properties: {
        mmsi: null,
        name: vesselName,
        flag: "AU",
        type: 60,
        length: null,
        beam: null,
        destination: headsign || String(p.routeId || "").trim() || null,
        nav_status: sog != null && sog > 0.5 ? 0 : null,
        sog,
        cog: bearing,
        heading: bearing,
        seen: p.timestamp ? new Date(p.timestamp * 1000).toISOString() : null,
        source: "tfnsw_gtfs_rt",
        route_id: String(p.routeId || "").trim() || null,
      },
    });
  }
  return out;
}

function nameKey(name) {
  return String(name || "")
    .toUpperCase()
    .replace(/^(MV|M\.V\.|FERRY|SYDNEY FERRY)\s+/, "")
    .replace(/[^A-Z0-9]/g, "");
}

function metersBetween(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat = toRad((a[1] + b[1]) / 2);
  return R * Math.hypot(dLat, dLon * Math.cos(lat));
}

/**
 * Removes TfNSW ferries already present in AIS: same normalized name, or a passenger-type
 * AIS target (type 60-69) within 120 m. AIS stays authoritative (real MMSI, dimensions).
 */
export function dedupeFerriesAgainstAis(ferries, aisFeatures) {
  const aisNames = new Set();
  const aisPax = [];
  for (const f of aisFeatures || []) {
    const p = f?.properties || {};
    const key = nameKey(p.name);
    if (key) aisNames.add(key);
    const c = f?.geometry?.coordinates;
    const t = Number(p.type);
    if (Array.isArray(c) && c.length >= 2 && (t === 0 || (t >= 60 && t <= 69))) aisPax.push(c);
  }
  return (ferries || []).filter((fe) => {
    const key = nameKey(fe.properties?.name);
    if (key && aisNames.has(key)) return false;
    const c = fe.geometry.coordinates;
    for (const a of aisPax) {
      if (metersBetween(a, c) < 120) return false;
    }
    return true;
  });
}

export async function fetchTfnswFerries(apiKey, aisBbox) {
  const res = await fetch(TFNSW_FERRY_URL, {
    headers: {
      Authorization: `apikey ${apiKey}`,
      Accept: "application/x-google-protobuf, application/octet-stream",
      "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)",
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`tfnsw_${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return ferryFeaturesFromPositions(parseVehiclePositions(bytes), aisBbox);
}
