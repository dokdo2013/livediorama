import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const DATA_DIR = path.resolve("public/scenes/busan-north-port/data");

test("map-osm.json exists and has valid Busan North Port layers", () => {
  const map = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "map-osm.json"), "utf8"));
  assert.equal(map.scene, "busan-north-port");
  assert.ok(map.layers.landPolygons.length >= 3);
  assert.ok(map.layers.piers.length >= 10);
  assert.ok(map.layers.bridges.length >= 10);
  assert.ok(map.layers.seamarks.length >= 10);
  assert.ok(map.landmarks.length >= 8);
  for (const lm of map.landmarks) {
    assert.ok(lm.en && lm.ko, `Landmark ${lm.id} must have both en and ko labels`);
  }
});

test("sample-replay.json exists and contains real vessels with 6h tracks", () => {
  const sample = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "sample-replay.json"), "utf8"));
  assert.equal(sample.scene, "busan-north-port");
  assert.ok(Array.isArray(sample.vessels) && sample.vessels.length >= 20);
  const withTracks = sample.vessels.filter((v) => Array.isArray(v.track) && v.track.length >= 2);
  assert.ok(withTracks.length >= 10, `Expected >=10 vessels with real tracks, got ${withTracks.length}`);
});
