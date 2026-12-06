import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters, bearingDegrees, lerpAngleDeg } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { TimeEngine, resolveHudTheme } from "../src/core/time-engine";
import { sampleTrackAt, VesselStore } from "../src/core/entities";
import { normalizeGeoJsonVessels } from "../src/adapters/openwaters-ais";
import { resolveNonOverlappingLabels } from "../src/renderer/vessel-sprites";
import {
  BUSAN_NEW_PORT_SCENE,
  BUSAN_NORTH_PORT_SCENE,
  classifyHarborZone,
  GLOBAL_SCENE_CATALOG,
} from "../src/scenes/registry";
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
    expect(domains.has("aviation")).toBe(true);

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
