import { distanceMeters } from "../../core/projection.js";
import { shipCategoryKey, t } from "../../i18n/index.js";

export const BUSAN_NORTH_PORT_SCENE = {
  id: "busan-north-port",
  code: "KRPUS",
  bbox: { minLat: 35.068, minLon: 129.028, maxLat: 35.128, maxLon: 129.124 },
  aisBbox: { minLat: 35.055, minLon: 129.015, maxLat: 35.135, maxLon: 129.135 },
  defaultCenter: { lon: 129.069, lat: 35.102 },
  weatherStation: "RKPK",
  mapUrl: "./scenes/busan-north-port/data/map-osm.json",
  sampleReplayUrl: "./scenes/busan-north-port/data/sample-replay.json",
};

const HARBOR_ZONES = [
  { key: "zoneBridge", lon: 129.0642, lat: 35.1056, radiusM: 550 },
  { key: "zonePassenger", lon: 129.0488, lat: 35.1157, radiusM: 750 },
  { key: "zoneJaseongdae", lon: 129.0672, lat: 35.1172, radiusM: 800 },
  { key: "zoneUam", lon: 129.0772, lat: 35.1178, radiusM: 750 },
  { key: "zoneGamman", lon: 129.0788, lat: 35.1068, radiusM: 800 },
  { key: "zoneSinseondae", lon: 129.0928, lat: 35.103, radiusM: 950 },
  { key: "zoneYeongdo", lon: 129.0555, lat: 35.0865, radiusM: 1400 },
  { key: "zoneChannel", lon: 129.104, lat: 35.082, radiusM: 1700 },
];

export function classifyHarborZone(lon, lat) {
  let bestKey = "zoneInnerHarbor";
  let bestDist = Infinity;
  for (const z of HARBOR_ZONES) {
    const d = distanceMeters(lon, lat, z.lon, z.lat);
    if (d <= z.radiusM && d < bestDist) {
      bestDist = d;
      bestKey = z.key;
    }
  }
  return bestKey;
}

/**
 * Generates concise, bilingual harbor activity events from vessel movement
 * (bridge transits, ferry operations, underway channel movements, berthing).
 */
export class HarborEventFeed {
  constructor() {
    this.events = [];
    this.lastEventByVessel = new Map();
    this.maxEvents = 28;
  }

  pushSystem(key, vars = null) {
    this.events.unshift({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vesselId: null,
      time: formatKstShort(),
      key,
      vars,
      kind: "system",
    });
    if (this.events.length > this.maxEvents) this.events.pop();
  }

  observe(vessels, displayTimeStr) {
    const now = Date.now();
    for (const v of vessels) {
      const zoneKey = classifyHarborZone(v.lon, v.lat);
      const prev = this.lastEventByVessel.get(v.id);
      const isMoving = (v.sog || 0) >= 1.2;
      const cat = shipCategoryKey(v.shipType);

      // Avoid spamming duplicate zone logs for the same vessel
      if (prev && prev.zoneKey === zoneKey && now - prev.at < 45000) {
        continue;
      }

      if (zoneKey === "zoneBridge" && isMoving) {
        this.record(v, zoneKey, "logBridgePass", { name: v.name }, displayTimeStr, "bridge");
      } else if (cat === "passenger" && isMoving && (!prev || prev.zoneKey !== zoneKey)) {
        this.record(v, zoneKey, "logFerryDepart", { name: v.name }, displayTimeStr, "ferry");
      } else if (isMoving && (!prev || prev.zoneKey !== zoneKey)) {
        this.record(
          v,
          zoneKey,
          "logUnderway",
          { name: v.name, sog: v.sog.toFixed(1), zoneKey },
          displayTimeStr,
          "move"
        );
      } else if (!prev && (v.length || 0) >= 90) {
        this.record(v, zoneKey, "logBerth", { name: v.name, zoneKey }, displayTimeStr, "berth");
      }
    }
  }

  record(vessel, zoneKey, key, vars, displayTimeStr, kind) {
    this.lastEventByVessel.set(vessel.id, { zoneKey, at: Date.now() });
    this.events.unshift({
      id: `${vessel.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      vesselId: vessel.id,
      time: displayTimeStr.slice(0, 5),
      key,
      vars,
      kind,
    });
    if (this.events.length > this.maxEvents) {
      this.events.pop();
    }
  }

  formatEvent(ev) {
    const vars = ev.vars ? { ...ev.vars } : null;
    if (vars && vars.zoneKey) {
      vars.zone = t(vars.zoneKey);
    }
    return t(ev.key, vars);
  }
}

function formatKstShort() {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  return `${String(kst.getUTCHours()).padStart(2, "0")}:${String(kst.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * TV Mode director: smoothly cycles focus across moving & notable vessels.
 */
export class TvDirector {
  constructor() {
    this.enabled = false;
    this.currentId = null;
    this.switchedAt = 0;
    this.dwellMs = 14000;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.currentId = null;
    } else {
      this.switchedAt = 0;
    }
    return this.enabled;
  }

  stop() {
    this.enabled = false;
    this.currentId = null;
  }

  update(vessels, camera) {
    if (!this.enabled || vessels.length === 0) return null;
    const now = Date.now();
    const { minLat, maxLat, minLon, maxLon } = BUSAN_NORTH_PORT_SCENE.bbox;
    const inHarbor = vessels.filter(
      (v) => v.lat >= minLat && v.lat <= maxLat && v.lon >= minLon && v.lon <= maxLon
    );
    const candidates = inHarbor.length > 0 ? inHarbor : vessels;

    const moving = candidates
      .filter((v) => (v.sog || 0) > 0.6)
      .sort((a, b) => (b.length || 0) + (b.sog || 0) * 10 - ((a.length || 0) + (a.sog || 0) * 10));
    const pool = moving.length > 0 ? moving : candidates.slice(0, 8);

    const existing = pool.find((v) => v.id === this.currentId);
    if (!existing || now - this.switchedAt > this.dwellMs) {
      const idx = existing ? (pool.indexOf(existing) + 1) % pool.length : 0;
      const pick = pool[idx];
      this.currentId = pick.id;
      this.switchedAt = now;
    }

    const target = vessels.find((v) => v.id === this.currentId);
    if (target) {
      camera.focusOn(target.x, target.y, 0.36);
      return target.id;
    }
    return null;
  }
}
