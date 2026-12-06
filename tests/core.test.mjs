import assert from "node:assert/strict";
import test from "node:test";
import { LocalProjection, bearingDegrees, distanceMeters, lerpAngleDeg } from "../public/core/projection.js";
import { DioramaCamera } from "../public/core/camera.js";
import { TimeEngine } from "../public/core/time-engine.js";
import { sampleTrackAt, VesselStore } from "../public/core/entities.js";
import { normalizeGeoJsonVessels } from "../public/adapters/openwaters-ais.js";
import { getLang, setLang, t, shipCategoryKey } from "../public/i18n/index.js";
import { en } from "../public/i18n/en.js";
import { ko } from "../public/i18n/ko.js";
import { classifyHarborZone } from "../public/scenes/busan-north-port/scene.js";

test("LocalProjection round-trips Busan Harbor Bridge coordinates accurately", () => {
  const proj = new LocalProjection({ minLat: 35.068, minLon: 129.028, maxLat: 35.128, maxLon: 129.124 });
  const w = proj.lonLatToWorld(129.0642, 35.1056);
  const back = proj.worldToLonLat(w.x, w.y);
  assert.ok(Math.abs(back.lon - 129.0642) < 1e-6);
  assert.ok(Math.abs(back.lat - 35.1056) < 1e-6);
});

test("distanceMeters, bearingDegrees, and lerpAngleDeg behave as expected", () => {
  const d = distanceMeters(129.06, 35.1, 129.06, 35.109);
  assert.ok(d > 950 && d < 1050, `Expected ~1000m, got ${d}`);
  const bEast = bearingDegrees(129.06, 35.1, 129.07, 35.1);
  assert.ok(Math.abs(bEast - 90) < 1);
  assert.equal(Math.round(lerpAngleDeg(350, 10, 0.5)), 0);
});

test("DioramaCamera maps world <-> screen coordinates inversely", () => {
  const cam = new DioramaCamera({ minX: -4000, maxX: 4000, minY: -3000, maxY: 3000, width: 8000, height: 6000 });
  cam.setViewport(1200, 800);
  cam.fitDefault(100, -200);
  const screen = cam.worldToScreen(350, 420);
  const back = cam.screenToWorld(screen.sx, screen.sy);
  assert.ok(Math.abs(back.wx - 350) < 1e-6);
  assert.ok(Math.abs(back.wy - 420) < 1e-6);
});

test("sampleTrackAt interpolates endpoints and midpoint smoothly", () => {
  const track = [
    [129.05, 35.11],
    [129.07, 35.1],
    [129.09, 35.09],
  ];
  const p0 = sampleTrackAt(track, 0);
  const pMid = sampleTrackAt(track, 0.5);
  const p1 = sampleTrackAt(track, 1);
  assert.ok(Math.abs(p0.lon - 129.05) < 1e-5);
  assert.ok(Math.abs(pMid.lon - 129.07) < 1e-3);
  assert.ok(Math.abs(p1.lon - 129.09) < 1e-5);
  assert.ok(pMid.sog > 0);
});

test("normalizeGeoJsonVessels normalizes Open Waters GeoJSON safely", () => {
  const gj = {
    type: "FeatureCollection",
    features: [
      {
        id: 441163000,
        geometry: { type: "Point", coordinates: [129.093, 35.088] },
        properties: { mmsi: 441163000, name: "SEONG HEE ", type: 60, length: 152, beam: 25, sog: 12.5, heading: 124, flag: "KR" },
      },
    ],
  };
  const out = normalizeGeoJsonVessels(gj);
  assert.equal(out.length, 1);
  assert.equal(out[0].name, "SEONG HEE");
  assert.equal(out[0].length, 152);
  assert.equal(shipCategoryKey(out[0].shipType), "passenger");
});

test("TimeEngine & VesselStore replay step produces valid render coordinates", () => {
  const proj = new LocalProjection({ minLat: 35.068, minLon: 129.028, maxLat: 35.128, maxLon: 129.124 });
  const time = new TimeEngine();
  time.setMode("replay");
  const store = new VesselStore(proj);
  store.setReplayDataset([
    {
      id: "441163000",
      mmsi: 441163000,
      name: "SEONG HEE",
      shipType: 60,
      length: 152,
      beam: 25,
      lon: 129.08,
      lat: 35.095,
      sog: 12,
      heading: 120,
      track: [
        [129.05, 35.11],
        [129.09, 35.09],
      ],
    },
  ]);
  time.tick(1.0);
  const rendered = store.update(0.016, time);
  assert.equal(rendered.length, 1);
  assert.ok(Number.isFinite(rendered[0].x) && Number.isFinite(rendered[0].y));
});

test("i18n defaults to English, switches to Korean, and keeps full key parity", () => {
  assert.equal(getLang(), "en");
  assert.equal(t("sceneTitle"), "Busan North Port");
  setLang("ko");
  assert.equal(t("sceneTitle"), "부산항 북항");
  setLang("en");

  const enKeys = Object.keys(en).sort();
  const koKeys = Object.keys(ko).sort();
  assert.deepEqual(koKeys, enKeys, "en.js and ko.js must have identical i18n keys");
});

test("classifyHarborZone identifies Busan Harbor Bridge and Int'l Passenger Terminal", () => {
  assert.equal(classifyHarborZone(129.0642, 35.1056), "zoneBridge");
  assert.equal(classifyHarborZone(129.0488, 35.1157), "zonePassenger");
});
