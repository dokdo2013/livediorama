import { describe, expect, it } from "vitest";
import { cleanCallsign } from "../src/adapters/adsb-flights";
import { LocalProjection, distanceMeters, bearingDegrees, lerpAngleDeg } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { AmbientTraffic, laneSlots, vehicleModel } from "../src/renderer/diorama/traffic";
import {
  buildChain,
  cumulativeLengths,
  offsetPolyline,
  pointAlong,
  stitchPolylines,
  findCrosswalks,
} from "../src/renderer/diorama/polyline";
import { maritimeSolarCast, shadowCast, sunPosition } from "../src/renderer/diorama/sun";
import { flashOn } from "../src/renderer/diorama/ambient";
import { planStaticLayer } from "../src/renderer/diorama/static-cache";
import {
  estimateBuildingHeight,
  pointInPolygon,
  shade,
  signedArea,
} from "../src/renderer/diorama/geometry";
import { TimeEngine, resolveHudTheme } from "../src/core/time-engine";
import { WorldAtlasRenderer } from "../src/renderer/world-atlas";
import { sampleTrackAt, VesselStore } from "../src/core/entities";
import { normalizeGeoJsonVessels } from "../src/adapters/openwaters-ais";
import { resolveNonOverlappingLabels } from "../src/renderer/vessel-sprites";
import {
  BUSAN_NEW_PORT_SCENE,
  BUSAN_NORTH_PORT_SCENE,
  INCHEON_AIRPORT_SCENE,
  LONDON_HEATHROW_SCENE,
  NEW_YORK_JFK_SCENE,
  ROTTERDAM_PORT_SCENE,
  SAN_FRANCISCO_AIRPORT_SCENE,
  SEOUL_EXPRESS_BUS_SCENE,
  SEOUL_STATION_SCENE,
  TOKYO_STATION_SCENE,
  SCENE_LIST,
  classifyHarborZone,
  getSceneTimezone,
  GLOBAL_SCENE_CATALOG,
} from "../src/scenes/registry";
import { CorridorEntityStore } from "../src/core/corridor-entities";
import { AviationEntityStore } from "../src/core/aviation-entities";
import { parseWeatherPhenomena } from "../src/renderer/atmosphere";
import { berthCallToVessel } from "../src/adapters/berth-schedule";
import { summarizeEntity } from "../src/domains";
import { en } from "../src/i18n/en";
import { ko } from "../src/i18n/ko";
import { ICON_NAMES, iconSvg } from "../src/design-system/icons";

describe("Core projection & geometry", () => {
  it("round-trips lon/lat <-> local meter coordinates accurately", () => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const p = proj.lonLatToWorld(129.0642, 35.1056);
    const back = proj.worldToLonLat(p.x, p.y);
    expect(Math.abs(back.lon - 129.0642)).toBeLessThan(1e-6);
    expect(Math.abs(back.lat - 35.1056)).toBeLessThan(1e-6);
    expect(distanceMeters(129.06, 35.1, 129.07, 35.1)).toBeGreaterThan(800);
    expect(bearingDegrees(129.06, 35.1, 129.06, 35.11)).toBeCloseTo(0, 1);
    expect(lerpAngleDeg(350, 10, 0.5)).toBeCloseTo(0, 1);
  });

  it("clamps camera targets and zooms around cursor", () => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 720);
    cam.fitDefault(0, 0);
    const before = cam.zoom;
    cam.zoomAtScreen(1.5, 640, 360);
    expect(cam.targetZoom).toBeGreaterThan(before);
    cam.update(0.1, true);
    expect(cam.zoom).toBeCloseTo(cam.targetZoom, 4);
  });
});

describe("TimeEngine & Auto HUD Theme Snap", () => {
  it("clamps progress to [0, 1] and snaps HUD theme cleanly", () => {
    const te = new TimeEngine();
    te.setProgress(1.5);
    expect(te.replayProgress).toBe(1);
    te.setProgress(-0.4);
    expect(te.replayProgress).toBe(0);

    expect(resolveHudTheme(0.0, 0.0)).toBe("day");
    expect(resolveHudTheme(0.3, 0.6)).toBe("dusk");
    expect(resolveHudTheme(0.7, 0.4)).toBe("night");
  });
});

describe("Entities, tracks & AIS adapter", () => {
  it("samples recorded vessel track and updates VesselStore live lon/lat", () => {
    const track: [number, number][] = [
      [128.79, 35.01],
      [128.80, 35.03],
      [128.81, 35.05],
    ];
    const mid = sampleTrackAt(track, 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.lat).toBeGreaterThan(35.02);
    expect(mid!.lat).toBeLessThan(35.04);

    const vessels = normalizeGeoJsonVessels({
      features: [
        {
          id: "440123456",
          geometry: { coordinates: [128.805, 35.045] },
          properties: {
            mmsi: 440123456,
            name: "CORCOVADO",
            type: 70,
            length: 299,
            beam: 48,
            sog: 12.4,
            cog: 15,
            heading: 16,
          },
        },
      ],
    });
    expect(vessels).toHaveLength(1);

    const proj = new LocalProjection(BUSAN_NEW_PORT_SCENE.bbox);
    const store = new VesselStore(proj);
    const te = new TimeEngine();
    te.setMode("live");
    store.ingestLiveSnapshot(vessels);
    const rendered = store.update(0.1, te);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].name).toBe("CORCOVADO");
    expect(Math.abs(rendered[0].lon - 128.805)).toBeLessThan(0.01);
  });
});

describe("Multi-scene harbor zone classification", () => {
  it("classifies Busan North Port & Busan New Port zones accurately", () => {
    expect(classifyHarborZone(129.0642, 35.1056, BUSAN_NORTH_PORT_SCENE)).toBe("zoneBridge");
    expect(classifyHarborZone(129.0488, 35.1157, BUSAN_NORTH_PORT_SCENE)).toBe("zonePassenger");
    expect(classifyHarborZone(128.815, 35.0785, BUSAN_NEW_PORT_SCENE)).toBe(
      "zoneNewNorthTerminal"
    );
    expect(classifyHarborZone(128.796, 35.028, BUSAN_NEW_PORT_SCENE)).toBe(
      "zoneNewGadeokChannel"
    );
  });
});

describe("Label collision avoidance & Design System integrity", () => {
  it("prevents overlapping vessel labels while preserving higher-priority labels", () => {
    const placed = resolveNonOverlappingLabels([
      {
        id: "moored",
        text: "PEGASUS GRACE",
        px: 200,
        py: 200,
        width: 110,
        height: 18,
        priority: 120,
        isSelected: false,
      },
      {
        id: "moving",
        text: "JINDALLAE · 2.0kt",
        px: 210,
        py: 202,
        width: 116,
        height: 18,
        priority: 420,
        isSelected: false,
      },
      {
        id: "far",
        text: "SEASMILE · 11.4kt",
        px: 450,
        py: 200,
        width: 120,
        height: 18,
        priority: 500,
        isSelected: false,
      },
    ]);
    expect(placed.map((p) => p.id)).toEqual(["far", "moving"]);
  });

  it("enforces EN/KO i18n parity and zero emoji glyphs in UI copy & icon registry", () => {
    const enKeys = Object.keys(en).sort();
    const koKeys = Object.keys(ko).sort();
    expect(koKeys).toEqual(enKeys);

    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const val of [...Object.values(en), ...Object.values(ko)]) {
      expect(emojiRe.test(val)).toBe(false);
    }

    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(45);
    for (const name of ICON_NAMES) {
      const svg = iconSvg(name);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('stroke-width="1.5"');
    }
  });
});

describe("Berth schedule hybrid merger & multi-domain architecture", () => {
  it("merges official berth schedule without fake MMSI and deduplicates AIS vessels by name", () => {
    const proj = new LocalProjection(BUSAN_NEW_PORT_SCENE.bbox);
    const store = new VesselStore(proj);
    const te = new TimeEngine();
    te.setMode("live");

    const callA = {
      id: "berth-PNC-B6-CLIFFORD",
      terminal: "PNC",
      berth: "B6",
      side: "P" as const,
      name: "CLIFFORD MAERSK",
      carrier: "MAE",
      route: "AC3E",
      length: 295,
      beam: 44,
      lon: 128.8074,
      lat: 35.07712,
      heading: 90,
      atb: "2026-12-05T18:00:00+09:00",
      atd: "2026-12-07T00:01:00+09:00",
      berthStatus: "berthed" as const,
    };
    const callB = {
      ...callA,
      id: "berth-PNC-B5-CORCOVADO",
      berth: "B5",
      name: "CORCOVADO",
    };
    expect(berthCallToVessel(callA).mmsi).toBe(0);
    expect(berthCallToVessel(callA).source).toBe("berth_schedule");

    store.setBerthSchedule([callA, callB]);
    store.ingestLiveSnapshot([
      {
        id: "538009876",
        mmsi: 538009876,
        name: "CORCOVADO",
        flag: "MH",
        shipType: 70,
        length: 299,
        beam: 48,
        destination: "KRPUS",
        navStatus: 0,
        lon: 128.801,
        lat: 35.02,
        sog: 12.1,
        cog: 15,
        heading: 15,
        seen: "2026-12-06T12:00:00Z",
      },
    ]);

    const rendered = store.update(0.1, te);
    expect(rendered).toHaveLength(2);
    const corcovado = rendered.find((v) => v.name === "CORCOVADO");
    const clifford = rendered.find((v) => v.name === "CLIFFORD MAERSK");
    expect(corcovado?.source).toBe("ais");
    expect(clifford?.source).toBe("berth_schedule");
    expect(clifford?.mmsi).toBe(0);
  });

  it("supports Maritime, Rail, and Aviation entities and global atlas catalog", () => {
    const domains = new Set(GLOBAL_SCENE_CATALOG.map((s) => s.domain));
    expect(domains.has("maritime")).toBe(true);
    expect(domains.has("rail")).toBe(true);
    expect(domains.has("transit")).toBe(true);
    expect(domains.has("aviation")).toBe(true);
    expect(GLOBAL_SCENE_CATALOG.length).toBeGreaterThanOrEqual(15);

    expect(
      summarizeEntity({
        domain: "transit",
        id: "bus-101",
        name: "Gyeongbu Premium #101",
        lon: 127.0049,
        lat: 37.5049,
        heading: 180,
        speedMps: 12,
        altitudeM: 0,
        level: 0,
        source: "schedule",
        operator: "Kumho Express",
        routeName: "Seoul → Busan",
        busClass: "premium",
        bay: "Bay 12",
        destination: "Busan",
        status: "boarding",
      })
    ).toContain("Bay 12");

    expect(
      summarizeEntity({
        domain: "rail",
        id: "ktx-101",
        name: "KTX 101",
        lon: 126.97,
        lat: 37.55,
        heading: 180,
        speedMps: 30,
        altitudeM: 0,
        level: -2,
        source: "gtfs_rt",
        lineCode: "AREX",
        trainNumber: "2041",
        cars: 6,
        nextStation: "Seoul Station",
      })
    ).toContain("B2");

    expect(
      summarizeEntity({
        domain: "aviation",
        id: "kal001",
        name: "KAL001",
        lon: 126.44,
        lat: 37.46,
        heading: 330,
        speedMps: 78,
        altitudeM: 420,
        level: 1,
        source: "adsb",
        icao24: "71be01",
        callsign: "KAL001",
        aircraftType: "B748",
        onGround: false,
      })
    ).toContain("420m");
  });
});

describe("Diorama house camera (rotated, tilted orthographic view)", () => {
  const makeCamera = (): DioramaCamera => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 720);
    cam.setView({ headingDeg: 328, tiltDeg: 45 });
    cam.fitDefault(120, -340);
    return cam;
  };

  it("round-trips ground points through screen space", () => {
    const cam = makeCamera();
    const s = cam.worldToScreen(830, -1210);
    const w = cam.screenToWorld(s.sx, s.sy);
    expect(w.wx).toBeCloseTo(830, 6);
    expect(w.wy).toBeCloseTo(-1210, 6);
  });

  it("keeps the default flat view identical to the legacy top-down mapping", () => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1000, 600);
    cam.fitDefault(0, 0);
    const s = cam.worldToScreen(100, 50);
    expect(s.sx).toBeCloseTo(500 + 100 * cam.zoom, 8);
    expect(s.sy).toBeCloseTo(300 + 50 * cam.zoom, 8);
  });

  it("lifts height straight up the screen and matches the up vector", () => {
    const cam = makeCamera();
    const ground = cam.worldToScreen(400, 300);
    const raised = cam.worldToScreen(400, 300, 40);
    expect(raised.sx).toBeCloseTo(ground.sx, 8);
    expect(ground.sy - raised.sy).toBeCloseTo(40 * Math.SQRT1_2 * cam.zoom, 6);

    const up = cam.upVector();
    const viaGround = cam.worldToScreen(400 + up.ux * 40, 300 + up.uy * 40);
    expect(viaGround.sx).toBeCloseTo(raised.sx, 6);
    expect(viaGround.sy).toBeCloseTo(raised.sy, 6);
  });

  it("keeps the point under the cursor fixed while zooming and follows drags", () => {
    const cam = makeCamera();
    const anchor = cam.screenToWorld(900, 200);
    cam.zoomAtScreen(1.6, 900, 200);
    cam.update(0.1, true);
    const after = cam.worldToScreen(anchor.wx, anchor.wy);
    expect(after.sx).toBeCloseTo(900, 4);
    expect(after.sy).toBeCloseTo(200, 4);

    const grabbed = cam.screenToWorld(300, 300);
    cam.panByScreen(40, -25);
    const moved = cam.worldToScreen(grabbed.wx, grabbed.wy);
    expect(moved.sx).toBeCloseTo(340, 4);
    expect(moved.sy).toBeCloseTo(275, 4);
  });

  it("orders depth so points lower on screen are nearer", () => {
    const cam = makeCamera();
    const a = cam.screenToWorld(640, 100);
    const b = cam.screenToWorld(640, 600);
    expect(cam.depthOf(b.wx, b.wy)).toBeGreaterThan(cam.depthOf(a.wx, a.wy));
  });
});

describe("Static layer cache planning", () => {
  const setup = () => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 720);
    cam.setView({ headingDeg: 328, tiltDeg: 45 });
    cam.fitDefault(0, 0);
    const baked = {
      x: cam.x,
      y: cam.y,
      zoom: cam.zoom,
      viewportW: 1280,
      viewportH: 720,
      margin: 224,
    };
    return { cam, baked };
  };
  const idle = { settled: true, sinceBakeMs: 5000, keyChanged: false };

  it("bakes when nothing is cached or lighting changed", () => {
    const { cam, baked } = setup();
    expect(planStaticLayer(null, cam, idle)).toBe("bake");
    expect(planStaticLayer(baked, cam, { ...idle, keyChanged: true })).toBe("bake");
  });

  it("reuses the bake while panning inside the margin and re-bakes past it", () => {
    const { cam, baked } = setup();
    expect(planStaticLayer(baked, cam, idle)).toBe("reuse");
    cam.panByScreen(-150, 90);
    expect(planStaticLayer(baked, cam, idle)).toBe("reuse");
    cam.panByScreen(-200, 0);
    expect(planStaticLayer(baked, cam, idle)).toBe("bake");
  });

  it("stretches the bake during a zoom animation and re-bakes once settled", () => {
    const { cam, baked } = setup();
    cam.zoom *= 1.1;
    expect(planStaticLayer(baked, cam, { settled: false, sinceBakeMs: 50, keyChanged: false })).toBe("reuse");
    expect(planStaticLayer(baked, cam, idle)).toBe("bake");
  });
});

describe("Diorama geometry helpers", () => {
  it("prefers surveyed heights and gives stable estimates otherwise", () => {
    expect(estimateBuildingHeight({ height: 120 }, 900, 1, 2)).toBe(120);
    expect(estimateBuildingHeight({ levels: 10 }, 900, 1, 2)).toBeCloseTo(35, 5);
    const a = estimateBuildingHeight({ kind: "yes" }, 500, 310.2, -88.4);
    const b = estimateBuildingHeight({ kind: "yes" }, 500, 310.2, -88.4);
    expect(a).toBe(b);
    expect(a).toBeGreaterThan(3);
    expect(a).toBeLessThan(80);
  });

  it("computes winding, containment and shading", () => {
    const ring: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(signedArea(ring)).toBeCloseTo(100, 8);
    expect(pointInPolygon(5, 5, ring)).toBe(true);
    expect(pointInPolygon(15, 5, ring)).toBe(false);
    expect(shade("#808080", 0.5)).toBe("rgb(64,64,64)");
    expect(shade("rgb(100,100,100)", 2)).toBe("rgb(255,255,255)");
  });
});

describe("Atlantic-centered World Atlas", () => {
  it("centers the World Atlas on the Atlantic and supports deep zoom up to 140 px/deg", () => {
    const atlas = new WorldAtlasRenderer();
    atlas.setViewport(1280, 800);
    atlas.resetView();
    expect(atlas.centerLon).toBeLessThan(0);
    atlas.focusOn(127.8, 36.3, 120);
    atlas.update(10);
    expect(atlas.targetZoom).toBe(120);
    atlas.focusRegion("korea");
    expect(atlas.targetZoom).toBeGreaterThan(30);
  });
});

describe("Multi-domain live scenes & CorridorEntityStore", () => {
  it("registers implemented global live scenes across Asia, Oceania, Middle East, Europe, and Americas", () => {
    expect(SCENE_LIST.map((s) => s.id)).toEqual([
      "busan-north-port",
      "busan-new-port",
      "seoul-station",
      "seoul-express-bus",
      "incheon-airport",
      "rotterdam-port",
      "tokyo-station",
      "san-francisco-airport",
      "london-heathrow",
      "dubai-airport",
      "singapore-changi",
      "sao-paulo-gru",
      "singapore-strait",
      "port-of-los-angeles",
      "panama-canal",
      "zurich-hb",
      "new-york-gct",
      "shinjuku-busta",
      "tokyo-haneda",
      "paris-cdg",
      "frankfurt-airport",
      "new-york-jfk",
      "hamburg-port",
      "sydney-harbour",
      "hong-kong-port",
      "london-st-pancras",
      "shanghai-yangshan",
      "istanbul-airport",
    ]);
    expect(SEOUL_STATION_SCENE.domain).toBe("rail");
    expect(SEOUL_EXPRESS_BUS_SCENE.domain).toBe("transit");
    expect(INCHEON_AIRPORT_SCENE.domain).toBe("aviation");
    expect(INCHEON_AIRPORT_SCENE.region).toBe("kr-seoul");
    expect(ROTTERDAM_PORT_SCENE.region).toBe("nl-rotterdam");
    expect(TOKYO_STATION_SCENE.region).toBe("jp-tokyo");
    expect(SAN_FRANCISCO_AIRPORT_SCENE.domain).toBe("aviation");
    expect(SAN_FRANCISCO_AIRPORT_SCENE.region).toBe("us-ca");
    expect(TOKYO_STATION_SCENE.stationLevels?.levels.length).toBeGreaterThanOrEqual(4);
    expect(SCENE_LIST.every((s) => Boolean(s.region))).toBe(true);
  });

  it("drives snow/rain/fog strictly from live METAR weather codes", () => {
    expect(parseWeatherPhenomena({ station: "RKSI", tempC: -2, windDir: 310, windKt: 8, visib: 10, wx: "", raw: "" }).snow).toBe("none");
    expect(parseWeatherPhenomena({ station: "RKSI", tempC: -2, windDir: 310, windKt: 8, visib: 3, wx: "-SN", raw: "" }).snow).toBe("light");
    expect(parseWeatherPhenomena({ station: "RKSI", tempC: -1, windDir: 310, windKt: 12, visib: 1, wx: "+SN BR", raw: "" })).toMatchObject({
      snow: "heavy",
      fog: true,
      tag: "snow",
    });
    expect(parseWeatherPhenomena({ station: "RKPK", tempC: 11, windDir: 180, windKt: 14, visib: 5, wx: "RA", raw: "" }).tag).toBe("rain");
  });

  it("ingests live ADS-B aircraft and Runway 15/33 sample flights at Incheon Airport", () => {
    const proj = new LocalProjection(INCHEON_AIRPORT_SCENE.bbox);
    const store = new AviationEntityStore(proj);
    const te = new TimeEngine();
    te.setMode("live");

    store.ingestLiveAircraft([
      {
        id: "71be01",
        icao24: "71be01",
        callsign: "KAL081",
        aircraftType: "B77W",
        lon: 126.445,
        lat: 37.458,
        altitudeM: 320,
        speedKt: 155,
        speedMps: 79.7,
        heading: 332,
        verticalRateFpm: -750,
        onGround: false,
        source: "adsb",
      },
    ]);

    const list = store.update(te);
    expect(list).toHaveLength(1);
    expect(list[0].callsign).toBe("KAL081");
    expect(list[0].airline).toBe("Korean Air");
    expect(list[0].phase).toBe("approach");
  });

  it("never labels a live aircraft with the ADS-B six-bit '@' padding (Incheon '@@@@@@@' label)", () => {
    const proj = new LocalProjection(INCHEON_AIRPORT_SCENE.bbox);
    const store = new AviationEntityStore(proj);
    const te = new TimeEngine();
    te.setMode("live");
    const base = {
      aircraftType: "B77W", lon: 126.445, lat: 37.458, altitudeM: 0, speedKt: 0, speedMps: 0,
      heading: 0, verticalRateFpm: 0, onGround: true, source: "adsb" as const,
    };
    store.ingestLiveAircraft([
      { ...base, id: "71be02", icao24: "71be02", callsign: "@@@@@@@@", registration: "HL8001" },
      { ...base, id: "71be03", icao24: "71be03", callsign: "@@@@@@@" },
      { ...base, id: "71be04", icao24: "71be04", callsign: "KAL123@@" },
    ]);
    const byId = new Map(store.update(te).map((a) => [a.id, a.callsign]));
    expect(byId.get("71be02")).toBe("HL8001");
    expect(byId.get("71be03")).toBe("71BE03");
    expect(byId.get("71be04")).toBe("KAL123");
    expect(cleanCallsign(" ksa 7 ")).toBe("KSA7");
  });

  it("enforces deterministic ATC runway separation so flights with different speeds never collide", () => {
    const proj = new LocalProjection(INCHEON_AIRPORT_SCENE.bbox);
    const store = new AviationEntityStore(proj);
    const te = new TimeEngine();
    te.setMode("replay");
    const wps: [number, number, number][] = [
      [126.46, 37.43, 400],
      [126.44, 37.46, 0],
      [126.42, 37.49, 0],
    ];
    store.setSampleFlights([
      { id: "a1", aircraftType: "A359", runway: "34R", mode: "arrival", phaseOffset: 0.1, speedKt: 148, waypoints: wps },
      { id: "a2", aircraftType: "A333", runway: "34R", mode: "arrival", phaseOffset: 0.12, speedKt: 136, waypoints: wps },
    ]);
    for (const prog of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      te.setProgress(prog);
      const list = store.update(te);
      expect(list).toHaveLength(2);
      const dist = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
      expect(dist).toBeGreaterThan(1500);
    }
  });

  it("resolves authentic local timezones for global hubs and drives local Auto Day/Night", () => {
    expect(getSceneTimezone(INCHEON_AIRPORT_SCENE)).toEqual({ offsetMin: 540, label: "KST" });
    expect(getSceneTimezone(LONDON_HEATHROW_SCENE)).toEqual({ offsetMin: 0, label: "GMT" });
    expect(getSceneTimezone(NEW_YORK_JFK_SCENE)).toEqual({ offsetMin: -300, label: "EST" });
    expect(getSceneTimezone(SAN_FRANCISCO_AIRPORT_SCENE)).toEqual({ offsetMin: -480, label: "PST" });

    const te = new TimeEngine();
    te.setMode("replay");
    te.setProgress(1);
    // 17:00 UTC = 12:00 EST (NYC midday = day) and 02:00 KST (Korea = night)
    te.setRecordedAt("2026-12-07T17:00:00Z");
    te.setTimezone(-300, "EST");
    expect(te.getLocalTimeString(false)).toBe("12:00");
    expect(te.getLightingState().phase).toBe("day");
    te.setTimezone(540, "KST");
    expect(te.getLocalTimeString(false)).toBe("02:00");
    expect(te.getLightingState().phase).toBe("night");
  });

  it("articulates multi-car KTX trains and animates express buses along corridors", () => {
    const proj = new LocalProjection(SEOUL_STATION_SCENE.bbox);
    const store = new CorridorEntityStore(proj);
    const te = new TimeEngine();
    te.setMode("replay");
    te.setProgress(0.35);

    store.setSeeds([
      {
        domain: "rail",
        id: "ktx-101",
        name: "KTX #101",
        lineCode: "KTX",
        cars: 10,
        level: 0,
        speedMps: 24,
        source: "schedule",
        stopRatio: 0.45,
        phaseOffset: 0.1,
        track: [
          [126.971, 37.543],
          [126.9708, 37.5547],
          [126.9704, 37.562],
        ],
      },
      {
        domain: "transit",
        id: "bus-101",
        name: "Kumho #101",
        operator: "Kumho Express",
        busClass: "premium",
        bay: "Central Bay 1",
        speedMps: 11,
        source: "schedule",
        stopRatio: 0.4,
        phaseOffset: 0.25,
        track: [
          [127.002, 37.504],
          [127.005, 37.506],
          [127.012, 37.508],
        ],
      },
    ]);

    const list = store.update(te);
    expect(list).toHaveLength(2);
    const ktx = list.find((v) => v.id === "ktx-101")!;
    const bus = list.find((v) => v.id === "bus-101")!;
    expect(ktx.carSegments.length).toBeGreaterThanOrEqual(4);
    expect(bus.carSegments.length).toBe(1);
  });
});

describe("Roads, lanes and ambient traffic", () => {
  it("interpolates position and direction along a polyline", () => {
    const pts: [number, number][] = [
      [0, 0],
      [100, 0],
      [100, 50],
    ];
    const cum = cumulativeLengths(pts);
    expect(cum).toEqual([0, 100, 150]);
    const mid = pointAlong(pts, cum, 50);
    expect(mid.x).toBeCloseTo(50, 8);
    expect(mid.dx).toBeCloseTo(1, 8);
    const turn = pointAlong(pts, cum, 125);
    expect(turn.x).toBeCloseTo(100, 8);
    expect(turn.y).toBeCloseTo(25, 8);
    expect(turn.dy).toBeCloseTo(1, 8);
  });

  it("stitches split ways into one road and raises bridge decks with ramps", () => {
    const lines = stitchPolylines([
      { pts: [[0, 0], [200, 0]], kind: "trunk", elevated: false },
      { pts: [[600, 0], [200, 0]], kind: "trunk", elevated: true },
      { pts: [[600, 0], [900, 0]], kind: "trunk", elevated: false },
      { pts: [[200, 0], [200, 300]], kind: "trunk", elevated: false },
    ]);
    expect(lines.length).toBe(2);
    const main = lines.find((l) => l.pts.length >= 4);
    expect(main).toBeDefined();
    const chain = buildChain(main!, 20);
    expect(chain.length).toBeCloseTo(900, 6);
    expect(chain.hasDeck).toBe(true);
    expect(Math.max(...chain.z)).toBeCloseTo(20, 6);
    expect(chain.z[0]).toBe(0);
    expect(chain.z[chain.z.length - 1]).toBe(0);
    const side = offsetPolyline([[0, 0], [10, 0]], 2);
    expect(side[0][1]).toBeCloseTo(2, 8);
  });

  it("keeps a vehicle's slot identity as time advances", () => {
    const a = laneSlots(1000, 10, 100, 0, 0);
    const b = laneSlots(1000, 10, 100, 0, 1);
    expect(a.length).toBe(11);
    const s3a = a.find((s) => s.slot === 3);
    const s3b = b.find((s) => s.slot === 3);
    expect(s3b!.along - s3a!.along).toBeCloseTo(10, 8);
  });

  it("builds lanes only for drivable chains", () => {
    const mk = (len: number, kind: string) =>
      buildChain({ pts: [[0, 0], [len, 0]], kind, edgeElevated: [false] }, 0);
    const t = new AmbientTraffic([mk(60, "primary"), mk(900, "motorway")], [mk(1200, "rail")]);
    expect(t.laneCount).toBe(5);
    expect(vehicleModel("truck", "#c84b3e").boxes.length).toBeGreaterThan(2);
  });
});

describe("Sun, shadows and user view control", () => {
  it("puts the Busan sun in the south at local noon and below the horizon at midnight", () => {
    const noon = sunPosition(Date.UTC(2026, 5, 21, 3, 25), 35.1, 129.07);
    expect(noon.elevationDeg).toBeGreaterThan(70);
    const night = sunPosition(Date.UTC(2026, 5, 21, 15, 25), 35.1, 129.07);
    expect(night.elevationDeg).toBeLessThan(-20);
    const morning = sunPosition(Date.UTC(2026, 11, 6, 0, 30), 35.1, 129.07);
    expect(morning.azimuthDeg).toBeGreaterThan(90);
    expect(morning.azimuthDeg).toBeLessThan(180);
    const cast = shadowCast(morning);
    // Morning sun in the south-east: shadows fall to the north-west (x west, y north = negative).
    expect(cast.dx).toBeLessThan(0);
    expect(cast.dy).toBeLessThan(0);
  });

  it("does not cast maritime noon sunlight in the manual night view", () => {
    const noon = shadowCast(sunPosition(Date.UTC(2026, 5, 21, 3, 25), 35.1, 129.07));
    expect(noon.strength).toBeGreaterThan(0);
    expect(maritimeSolarCast(noon, false)).toEqual(noon);
    expect(maritimeSolarCast(noon, true)).toEqual({ dx: 0, dy: 0, strength: 0 });
  });

  it("casts no ground shadow once the sun is below the horizon", () => {
    const night = sunPosition(Date.UTC(2026, 5, 21, 15, 25), 35.1, 129.07);
    expect(night.elevationDeg).toBeLessThan(0);
    const nightCast = shadowCast(night);
    expect(nightCast.strength).toBe(0);
    // Direction stays quantized and finite so the static bake key does not jump at dusk.
    expect(Number.isFinite(nightCast.dx)).toBe(true);
    expect(Number.isFinite(nightCast.dy)).toBe(true);
    const dusk = sunPosition(Date.UTC(2026, 5, 21, 10, 0), 35.1, 129.07);
    expect(dusk.elevationDeg).toBeGreaterThan(0);
    expect(shadowCast(dusk).strength).toBeGreaterThan(0);
  });

  it("turns a sprite's baked cast shadow with the sun instead of a fixed south-east offset", async () => {
    const { spriteCastFor } = await import("../src/renderer/models/sprites");
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1600, 1000);
    cam.setView({ headingDeg: 0, tiltDeg: 45 });
    cam.fitDefault(0, 0);
    const at = (h: number) => {
      const cast = shadowCast(sunPosition(Date.UTC(2026, 11, 7, h, 0), 35.056, 128.811));
      return spriteCastFor(cast, (dx, dy) => cam.toScreenGround(dx, dy));
    };
    // 09:00 KST: the sun is in the south-east, so a model's shadow falls north-west.
    const morning = at(0);
    // 15:00 KST: the sun is in the south-west, so the shadow falls north-east: the other way in x.
    const afternoon = at(6);
    expect(morning && afternoon).toBeTruthy();
    expect(morning!.dx).toBeLessThan(0);
    expect(afternoon!.dx).toBeGreaterThan(0);
    // Both throw the shadow north (screen-ground y is toward the viewer, i.e. south is positive).
    expect(morning!.dy).toBeLessThan(0);
    expect(afternoon!.dy).toBeLessThan(0);
    // A scene with no sun (night) keeps the bake on its default key rather than a stale direction.
    expect(spriteCastFor({ dx: 0, dy: 0 }, (dx, dy) => cam.toScreenGround(dx, dy))).toBeUndefined();
  });

  it("rotates and tilts toward a target and returns to the house view", () => {
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 720);
    cam.setView({ headingDeg: 328, tiltDeg: 45 });
    cam.fitDefault(0, 0);
    cam.rotateBy(90);
    cam.tiltBy(100);
    expect(cam.isViewModified()).toBe(true);
    expect(cam.isSettled()).toBe(false);
    cam.update(0.1, true);
    expect(cam.headingDeg).toBeCloseTo(418, 6);
    expect(cam.tiltDeg).toBe(60);
    const s = cam.worldToScreen(500, -300);
    const w = cam.screenToWorld(s.sx, s.sy);
    expect(w.wx).toBeCloseTo(500, 6);
    expect(w.wy).toBeCloseTo(-300, 6);
    cam.resetView();
    cam.update(0.1, true);
    expect(cam.isViewModified()).toBe(false);
    expect(cam.tiltDeg).toBe(45);
  });

  it("flashes lamps for the configured part of the period", () => {
    expect(flashOn(0.1, 1, 0.3)).toBe(true);
    expect(flashOn(0.5, 1, 0.3)).toBe(false);
    expect(flashOn(0.5, 1, 0.3, 0.6)).toBe(true);
  });
});

describe("Regional style packs", () => {
  it("resolves packs by id and falls back to the generic pack", async () => {
    const { getRegionStyle, KR_SEOUL, GENERIC_REGION } = await import("../src/regions");
    expect(getRegionStyle("kr-seoul")).toBe(KR_SEOUL);
    expect(getRegionStyle(undefined)).toBe(GENERIC_REGION);
    expect(getRegionStyle("nowhere")).toBe(GENERIC_REGION);
  });

  it("picks vehicle variants by share and stays stable for a stable seed", async () => {
    const { pickVariant, KR_SEOUL, KR_BUSAN } = await import("../src/regions");
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) seen.add(pickVariant(KR_SEOUL.streetMix, i / 400).label[0]);
    expect(seen.size).toBe(new Set(KR_SEOUL.streetMix.map((v) => v.label[0])).size);
    expect(pickVariant(KR_SEOUL.streetMix, 0.42)).toBe(pickVariant(KR_SEOUL.streetMix, 0.42));
    expect(pickVariant(KR_BUSAN.heavyMix, 2)).toBe(KR_BUSAN.heavyMix[KR_BUSAN.heavyMix.length - 1]);
    expect(KR_SEOUL.streetMix.some((v) => v.kind === "bus")).toBe(true);
  });

  it("gives every scene with a region a known pack", async () => {
    const { REGION_STYLES } = await import("../src/regions");
    for (const scene of SCENE_LIST) {
      if (scene.region) expect(REGION_STYLES[scene.region]).toBeDefined();
    }
  });
});

describe("Crosswalks", () => {
  it("puts one crossing on each approach of a junction and none on a plain bend", () => {
    const arms: Array<{ pts: [number, number][]; width: number }> = [
      { pts: [[0, 0], [100, 0]], width: 12 },
      { pts: [[0, 0], [-100, 0]], width: 12 },
      { pts: [[0, 0], [0, 100]], width: 8 },
    ];
    const found = findCrosswalks(arms);
    expect(found).toHaveLength(3);
    for (const c of found) expect(Math.hypot(c.x, c.y)).toBeGreaterThan(12);
    expect(findCrosswalks(arms.slice(0, 2))).toHaveLength(0);
  });
});

describe("Station levels", () => {
  it("clips a line to the station circle and boxes points along an axis", async () => {
    const { clipToCircle, orientedBox } = await import("../src/renderer/diorama/levels");
    const line: [number, number][] = [];
    for (let x = -300; x <= 300; x += 20) line.push([x, 0]);
    const runs = clipToCircle(line, 0, 0, 100);
    expect(runs).toHaveLength(1);
    expect(runs[0][0][0]).toBe(-100);
    expect(runs[0][runs[0].length - 1][0]).toBe(100);
    const box = orientedBox(runs[0], 1, 0, 10, 20);
    expect(box).toHaveLength(4);
    const xs = box.map((p) => p[0]);
    const ys = box.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(-110, 5);
    expect(Math.max(...xs)).toBeCloseTo(110, 5);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(40, 5);
  });

  it("maps lines to levels and lifts underground trains onto their slab only when pulled out", async () => {
    const { StationLevels } = await import("../src/renderer/diorama/levels");
    const scene = SCENE_LIST.find((s) => s.id === "seoul-station");
    expect(scene?.stationLevels).toBeDefined();
    const cfg = scene!.stationLevels!;
    const projection = new LocalProjection(scene!.bbox);
    const hub = projection.lonLatToWorld(cfg.hub.lon, cfg.hub.lat);
    const track: [number, number][] = [];
    for (let d = -400; d <= 400; d += 20) track.push([hub.x + d * 0.2, hub.y + d]);
    const levels = new StationLevels(
      cfg,
      projection,
      [{ pts: track, name: "Seoul Subway Line 4" }],
      [{ lineCode: "Line 4", pts: track, stopRatio: 0.5 }]
    );
    expect(levels.levelFor("Line 4")?.id).toBe("line4");
    expect(levels.levelFor("Line 1")?.kind).toBe("underground");
    expect(levels.levelFor("GTX-A")?.z).toBeLessThan(levels.levelFor("Line 1")!.z);
    expect(levels.levelFor("KTX")?.kind ?? "ground").not.toBe("underground");

    const camera = new DioramaCamera(projection.worldBounds);
    camera.setViewport(1200, 800);
    expect(levels.active).toBe(false);
    expect(levels.trainPlacement(camera, "Line 4", hub.x, hub.y)).toBeNull();
    levels.toggle();
    levels.update(1, true);
    expect(levels.active).toBe(true);
    const placed = levels.trainPlacement(camera, "Line 4", hub.x, hub.y);
    expect(placed).not.toBeNull();
    expect(Math.hypot(placed!.dx, placed!.dy)).toBeGreaterThan(5);
    expect(levels.step(1)).not.toBeNull();
    levels.toggle();
    levels.update(1, true);
    expect(levels.active).toBe(false);
    expect(levels.selectedId).toBeNull();
  });

  it("orders every configured station stack from deck to deepest line", () => {
    for (const scene of SCENE_LIST) {
      const cfg = scene.stationLevels;
      if (!cfg) continue;
      expect(cfg.levels.some((l) => l.kind === "ground")).toBe(true);
      for (const l of cfg.levels) {
        if (l.kind === "underground") expect(l.z).toBeLessThan(0);
        if (l.kind === "deck" || l.kind === "concourse") expect(l.floor.length).toBeGreaterThan(0);
      }
      expect(new Set(cfg.levels.map((l) => l.id)).size).toBe(cfg.levels.length);
    }
  });
});

describe("Achievements", () => {
  it("unlocks once and queues a toast", async () => {
    const { Achievements } = await import("../src/core/achievements");
    const a = new Achievements();
    expect(a.unlock("turn")).toBe(true);
    expect(a.unlock("turn")).toBe(false);
    expect(a.unlock("no-such")).toBe(false);
    expect(a.current(1000)?.def.id).toBe("turn");
    expect(a.current(1000 + 10_000)).toBeNull();
    a.visit("a", ["a", "b"]);
    expect(a.has("grand-tour")).toBe(false);
    a.visit("b", ["a", "b"]);
    expect(a.has("grand-tour")).toBe(true);
  });
});

describe("3D vehicle models (LDM)", () => {
  it("parses every built model and keeps real-world dimensions", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { parseLdm, LDM_STRIDE } = await import("../src/renderer/models/ldm");
    const dir = path.resolve(__dirname, "../public/models");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ldm"));
    expect(files.length).toBeGreaterThanOrEqual(39);
    const byName = new Map<string, ReturnType<typeof parseLdm>>();
    for (const f of files) {
      const raw = fs.readFileSync(path.join(dir, f));
      const m = parseLdm(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      expect(m.vertexCount % 3).toBe(0);
      expect(m.vertices.byteLength).toBe(m.vertexCount * LDM_STRIDE);
      expect(m.slots.length).toBeLessThanOrEqual(24);
      for (let i = 9; i < m.vertices.length; i += LDM_STRIDE) expect(m.vertices[i]).toBeLessThan(m.slots.length);
      expect(m.min[2]).toBeGreaterThan(-1);
      byName.set(m.name, m);
    }
    expect(byName.get("aircraft-b77w")!.length).toBeCloseTo(73.9, 1);
    expect(byName.get("aircraft-a388")!.width).toBeCloseTo(79.75, 1);
    expect(byName.get("truck-container-40")!.height).toBeCloseTo(3.9, 1);
    expect(byName.get("train-ktx-power")!.length).toBeCloseTo(22.5, 1);
    expect(byName.get("ship-container-large")!.length).toBe(300);
    // Parses every baked .ldm (40+ models, growing with landmarks); CI runners need more than 5 s.
  }, 30_000);

  it("maps every vehicle, train, ship and aircraft type to a model that exists", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { trafficModel } = await import("../src/renderer/diorama/traffic");
    const { railModel } = await import("../src/renderer/corridor-sprites");
    const { shipModel } = await import("../src/renderer/vessel-sprites");
    const { aircraftModel } = await import("../src/renderer/aircraft-sprites");
    const { REGION_STYLES } = await import("../src/regions");
    const have = new Set(fs.readdirSync(path.resolve(__dirname, "../public/models")).map((f) => f.replace(".ldm", "")));
    const names = new Set<string>();
    for (const region of Object.values(REGION_STYLES)) {
      for (const v of [...region.streetMix, ...region.heavyMix]) names.add(trafficModel(v.kind, v.color, v.accent, v.label).name);
    }
    for (let i = 0; i < 8; i++) {
      names.add(trafficModel("ktx", "#fff", undefined, ["", ""], i, 8).name);
      names.add(trafficModel("freight", "#fff", undefined, ["", ""], i, 8).name);
      for (const code of ["KTX", "KTX-Eum", "Mugunghwa", "Line 4", "GTX-A", "Tokaido Shinkansen", "Yamanote Line", "Keiyo Line"]) {
        names.add(railModel(code, i, 8).name);
      }
    }
    for (const cat of ["cargo", "tanker", "passenger", "tug", "fishing", "pleasure", "other"] as const) {
      for (const len of [15, 50, 110, 180, 320]) for (let seed = 0; seed < 3; seed++) names.add(shipModel(cat, len, seed).name);
    }
    for (const t of ["B77W", "A388", "B748", "A359", "B789", "A333", "A321", "B738", "A20N", "E190", ""]) names.add(aircraftModel(t));
    for (const n of names) expect(have.has(n), n).toBe(true);
    expect(railModel("KTX", 0, 8)).toEqual({ name: "train-ktx-power", flip: false });
    expect(railModel("KTX", 7, 8)).toEqual({ name: "train-ktx-power", flip: true });
    expect(railModel("Tokaido Shinkansen", 3, 8).name).toBe("train-shinkansen-car");
    expect(railModel("Keiyo Line", 0, 8).name).toBe("train-metro-end");
    expect(aircraftModel("A388")).toBe("aircraft-a388");
  });

  it("sizes sprites to cover the model at any heading and shares zoom buckets", async () => {
    const { spriteRadius, quantisePpm } = await import("../src/renderer/models/sprites");
    const model = { min: [-10, -2, 0], max: [10, 2, 4] } as never;
    expect(spriteRadius(model)).toBeGreaterThan(Math.hypot(10, 2) + 4);
    expect(spriteRadius(model, [2, 1, 1])).toBeGreaterThan(spriteRadius(model));
    expect(quantisePpm(4.1)).toBe(quantisePpm(3.9));
    expect(quantisePpm(8)).toBe(8);
  });
});

describe("Time-of-day traffic demand", () => {
  it("is quiet in the small hours and busy at the weekday peaks", async () => {
    const { trafficDemand, localSolarTime } = await import("../src/core/traffic-demand");
    const lon = 126.97; // Seoul
    const at = (isoUtc: string) => trafficDemand(Date.parse(isoUtc), lon);
    // 2026-12-07 is a Monday. 03:00 local is 18:32 UTC the day before (solar time).
    const night = at("2026-12-07T18:30:00Z"); // ~03:00 Tuesday local
    const peak = at("2026-12-07T23:30:00Z"); // ~08:00 Tuesday local
    expect(localSolarTime(Date.parse("2026-12-07T23:30:00Z"), lon).hour).toBeCloseTo(7.97, 1);
    expect(night.cars).toBeLessThan(0.12);
    expect(peak.cars).toBeGreaterThan(0.9);
    expect(night.freight).toBeGreaterThan(night.cars * 2);
    const sunday = at("2026-12-05T23:30:00Z"); // ~08:00 Sunday local
    expect(sunday.weekend).toBe(true);
    expect(sunday.cars).toBeLessThan(peak.cars * 0.6);
  });

  it("stops regular buses at night except the region's night routes", async () => {
    const { trafficDemand } = await import("../src/core/traffic-demand");
    const { KR_SEOUL, GENERIC_REGION } = await import("../src/regions");
    const t = Date.parse("2026-12-07T18:30:00Z"); // ~03:00 local in Seoul
    expect(trafficDemand(t, 126.97, GENERIC_REGION.demand).buses).toBe(0);
    const seoul = trafficDemand(t, 126.97, KR_SEOUL.demand).buses;
    expect(seoul).toBeGreaterThan(0);
    expect(seoul).toBeLessThan(0.15);
    expect(trafficDemand(Date.parse("2026-12-08T03:30:00Z"), 126.97, KR_SEOUL.demand).buses).toBeGreaterThan(0.8);
  });
});

describe("Scene tokens and lighting", () => {
  it("switches lamps on smoothly with darkness", async () => {
    const { lampLevel } = await import("../src/renderer/diorama/lights");
    expect(lampLevel(0)).toBe(0);
    expect(lampLevel(0.9)).toBe(1);
    expect(lampLevel(0.36)).toBeGreaterThan(0);
    expect(lampLevel(0.36)).toBeLessThan(1);
  });

  it("resolves canvas overlay colors from the HUD theme tokens", async () => {
    const { sceneOverlay, SCENE_LIGHTS } = await import("../src/design-system/scene-tokens");
    const { THEME_TOKENS } = await import("../src/design-system/tokens");
    expect(sceneOverlay(0).accent).toBe(THEME_TOKENS.day.accent);
    expect(sceneOverlay(0.9).textPrimary).toBe(THEME_TOKENS.night.textPrimary);
    expect(sceneOverlay(0.4, 0.8).theme).toBe("dusk");
    for (const c of Object.values(SCENE_LIGHTS)) expect(c).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("Train consist spacing", () => {
  it("couples cars at their real lengths", async () => {
    const { trainOffset } = await import("../src/renderer/diorama/traffic");
    expect(trainOffset("ktx", 0, 8)).toBe(0);
    expect(trainOffset("ktx", 2, 8) - trainOffset("ktx", 1, 8)).toBeCloseTo(18.7, 5);
    expect(trainOffset("ktx", 7, 8) - trainOffset("ktx", 6, 8)).toBeCloseTo(20.6, 5);
    expect(trainOffset("freight", 3, 8) - trainOffset("freight", 2, 8)).toBeCloseTo(15.2, 5);
  });
});

describe("Live official rail feed fusion", () => {
  it("fuses SBB/TfL/MTA live records onto OSM corridor tracks without dropping motion", async () => {
    const { CorridorEntityStore } = await import("../src/core/corridor-entities");
    const { TimeEngine } = await import("../src/core/time-engine");
    const proj = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
    const store = new CorridorEntityStore(proj);
    store.setLiveCoverage(["IC"]);
    store.setSeeds([
      {
        domain: "rail",
        id: "seed-1",
        name: "IC 812",
        lineCode: "IC",
        cars: 8,
        speedMps: 24,
        source: "schedule",
        stopRatio: 0.45,
        phaseOffset: 0.1,
        track: [
          [129.04, 35.10],
          [129.05, 35.105],
          [129.06, 35.11],
        ],
      },
    ]);
    const matched = store.ingestLiveTrains(
      [
        {
          id: "sbb-ic-720",
          lineCode: "IC",
          name: "SBB IC 720 (Basel SBB)",
          destination: "Basel SBB",
          platform: "Gleis 11",
          etaSec: 30,
          delayMin: 0,
          source: "gtfs_rt",
        },
      ],
      "Swiss Open Transport Data (SBB)"
    );
    expect(matched).toBe(1);
    expect(store.liveCount).toBe(1);
    const te = new TimeEngine();
    te.setMode("live");
    const list = store.update(te);
    expect(list[0].id).toBe("sbb-ic-720");
    expect(list[0].source).toBe("gtfs_rt");
    expect(list[0].platform).toBe("Gleis 11");
    expect(list[0].nextStation).toBe("Basel SBB");
  });
});

describe("Airfield stand planning", () => {
  it("parks aircraft nose-in at the bridge end, clear of the terminal", async () => {
    const { planStands, planRoofCells, AIRFRAME } = await import("../src/renderer/diorama/airfield");
    type P = [number, number];
    const terminal: P[] = [[0, 0], [400, 0], [400, 60], [0, 60]];
    const bridge: P[] = [[100, 60], [104, 90]];
    const stands = planStands({ bridges: [bridge], gates: [[300, 60]], terminals: [terminal], obstacles: [terminal] });
    expect(stands.length).toBe(1);
    const s = stands[0];
    // Nose points at the wall (toward -y) and stays outside the building
    expect(Math.sin(s.headingRad)).toBeCloseTo(-1, 5);
    const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
    expect(s.y - f.halfLen).toBeGreaterThan(60);
    // The mapped bridge ends at the left front door
    expect(Math.hypot(s.doorX - 104, s.doorY - 90)).toBeLessThan(1e-6);
    // A gate node alone must not invent a physical boarding bridge.
    expect(s.bridges).toEqual([bridge]);
    const cells = planRoofCells(terminal, 0.3);
    expect(cells.length).toBeGreaterThan(5);
    for (const c of cells) {
      expect(c.x).toBeGreaterThan(6);
      expect(c.x).toBeLessThan(394);
      expect(c.y).toBeGreaterThan(6);
      expect(c.y).toBeLessThan(54);
    }
  });
});
