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
} from "../src/scenes/registry";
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

    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(42);
    for (const name of ICON_NAMES) {
      const svg = iconSvg(name);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('stroke-width="1.5"');
    }
  });
});
