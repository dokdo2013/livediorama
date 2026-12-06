/**
 * MTA GTFS-Realtime TripUpdates -> LiveRailRecord[] for the Grand Central scene (new-york-gct).
 * Pure module (no Workers globals) so it is unit-testable; rail.js does the fetching.
 *
 * Feeds (all keyless, https://api.mta.info):
 * - Subway  nyct/gtfs          Grand Central-42 St: 4/5/6 = stop 631 (631N/631S), 7 = stop 723 (723N/723S)
 * - Metro-North mnr/gtfs-mnr   Grand Central Terminal = stop "1"
 * - LIRR    lirr/gtfs-lirr     Grand Central Madison = stop "349" (GTFS static stops.txt: 349,GCT,Grand Central)
 *
 * Field numbers follow gtfs-realtime.proto: FeedMessage.entity = 2; FeedEntity { id = 1, trip_update = 3 };
 * TripUpdate { trip = 1, stop_time_update = 2 }; TripDescriptor { trip_id = 1, route_id = 5 };
 * StopTimeUpdate { arrival = 2, departure = 3, stop_id = 4 }; StopTimeEvent { time = 2 }.
 */
import { iterateFields, readStr } from "./_gtfsrt.js";

/** True when a feed stop_id is one of the wanted stops (subway stops carry an N/S direction suffix). */
export function stopMatches(stopId, wanted) {
  const s = String(stopId || "");
  if (!s) return false;
  for (const w of wanted) {
    if (s === w) return true;
    if (s.length === w.length + 1 && s.startsWith(w) && /[NS]$/.test(s)) return true;
  }
  return false;
}

/**
 * Walks TripUpdates and keeps, per trip, the nearest call at one of `opts.stopIds` within
 * [-60 s, 1800 s] of `nowSec`. Returns raw calls; mapping to records is done by the caller.
 * @returns {Array<{entityId:string, tripId:string, routeId:string, stopId:string, etaSec:number, arrives:boolean, departs:boolean}>}
 */
export function parseTripUpdateCalls(bytes, opts) {
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const out = [];
  iterateFields(bytes, 0, bytes.length, (field, wire, _v, s, e) => {
    if (field !== 2 || wire !== 2) return; // FeedMessage.entity
    let entityId = "";
    iterateFields(bytes, s, e, (ef, ew, _ev, es, ee) => {
      if (ef === 1 && ew === 2) entityId = readStr(bytes, es, ee);
      if (ef !== 3 || ew !== 2) return; // FeedEntity.trip_update
      let routeId = "";
      let tripId = "";
      let best = null;
      iterateFields(bytes, es, ee, (tf, tw, _tv, ts, te) => {
        if (tf === 1 && tw === 2) {
          iterateFields(bytes, ts, te, (df, dw, _dv, ds, de) => {
            if (df === 1 && dw === 2) tripId = readStr(bytes, ds, de);
            if (df === 5 && dw === 2) routeId = readStr(bytes, ds, de);
          });
        } else if (tf === 2 && tw === 2) {
          let stopId = "";
          let arrTime = 0;
          let depTime = 0;
          iterateFields(bytes, ts, te, (sf, sw, _sv, ss, se) => {
            if (sf === 4 && sw === 2) stopId = readStr(bytes, ss, se);
            if ((sf === 2 || sf === 3) && sw === 2) {
              iterateFields(bytes, ss, se, (xf, xw, xv) => {
                if (xf === 2 && xw === 0) {
                  if (sf === 2) arrTime = xv;
                  else depTime = xv;
                }
              });
            }
          });
          if (!stopMatches(stopId, opts.stopIds)) return;
          const tsSec = arrTime || depTime;
          if (!tsSec) return;
          const eta = tsSec - nowSec;
          if (eta < -60 || eta > 1800) return;
          if (best == null || eta < best.etaSec) {
            best = { stopId, etaSec: eta, arrives: arrTime > 0, departs: depTime > 0 };
          }
        }
      });
      if (best && (routeId || tripId)) out.push({ entityId, tripId, routeId, ...best });
    });
  });
  out.sort((a, b) => a.etaSec - b.etaSec);
  return out;
}

const MNR_ROUTES = { "1": "Hudson", "2": "Harlem", "3": "New Haven" };

/** LIRR GTFS static routes.txt (route_id -> branch). */
export const LIRR_BRANCHES = {
  "1": "Babylon",
  "2": "Hempstead",
  "3": "Oyster Bay",
  "4": "Ronkonkoma",
  "5": "Montauk",
  "6": "Long Beach",
  "7": "Far Rockaway",
  "8": "West Hempstead",
  "9": "Port Washington",
  "10": "Port Jefferson",
  "11": "Belmont Park",
  "12": "City Terminal Zone",
  "13": "Greenport",
};

function shortTrip(tripId, entityId) {
  // A GTFS trip id is a long opaque string ("4..N06X0" is only a fragment of it). Prefer a run of
  // digits for the chip, else a short alphanumeric tail, so a label never shows a broken dotted id.
  const raw = String(tripId || entityId || "");
  const numericTail = (raw.match(/\d{3,6}(?!.*\d)/) || [""])[0];
  if (numericTail) return numericTail;
  return (raw.split("_").pop() || String(entityId || "")).match(/[A-Za-z0-9]{3,8}$/)?.[0] || "";
}

/** Subway 4/5/6/7 at Grand Central-42 St. */
export function subwayRecords(calls, limit = 8) {
  return calls.slice(0, limit).map((c) => {
    const isFlushing = c.routeId === "7" || c.routeId === "7X";
    const dir = c.stopId.endsWith("N") ? "Northbound" : c.stopId.endsWith("S") ? "Southbound" : "Grand Central";
    return {
      id: `MTA-${c.entityId || c.tripId}`.slice(0, 40),
      lineCode: isFlushing ? "Line 7" : "Lexington 456",
      name: `MTA ${c.routeId || "Subway"} #${shortTrip(c.tripId, c.entityId)}`,
      destination: dir,
      platform: `Track ${c.stopId}`,
      etaSec: Math.max(0, Math.round(c.etaSec)),
      delayMin: 0,
      source: "gtfs_rt",
    };
  });
}

/** Metro-North at Grand Central Terminal (upper/lower level tracks are both "MNR ..."). */
export function metroNorthRecords(calls, limit = 8) {
  return calls.slice(0, limit).map((c) => {
    const line = MNR_ROUTES[c.routeId];
    return {
      id: `MNR-${c.entityId || c.tripId}`.slice(0, 40),
      lineCode: "MNR Upper",
      name: `${line ? `MNR ${line}` : `MNR ${c.routeId || ""}`.trim()} #${shortTrip(c.tripId, c.entityId)}`,
      destination: c.departs && !c.arrives ? line || "Metro-North" : "Grand Central",
      platform: "Grand Central",
      etaSec: Math.max(0, Math.round(c.etaSec)),
      delayMin: 0,
      source: "gtfs_rt",
    };
  });
}

/**
 * LIRR at Grand Central Madison. trip_id looks like GO203_26_7763 (or GO203_26_6461_2972_METS):
 * the third segment is the public train number (static trips.txt trip_short_name).
 */
export function lirrRecords(calls, limit = 6) {
  return calls.slice(0, limit).map((c) => {
    const branch = LIRR_BRANCHES[c.routeId] || "LIRR";
    const parts = String(c.tripId || "").split("_");
    const num = (parts.length >= 3 ? parts[2] : shortTrip(c.tripId, c.entityId)).slice(0, 8);
    const departing = c.departs && !c.arrives;
    return {
      id: `LIRR-${c.tripId || c.entityId}`.slice(0, 40),
      lineCode: "LIRR Madison",
      name: `LIRR ${branch} #${num}`,
      destination: departing ? branch : "Grand Central Madison",
      platform: "Grand Central Madison",
      etaSec: Math.max(0, Math.round(c.etaSec)),
      delayMin: 0,
      source: "gtfs_rt",
    };
  });
}
