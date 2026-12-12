import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import { hullObb } from "../src/renderer/berth-solver";
import { vesselSpriteHeadingBuckets } from "../src/renderer/vessel-sprites";

describe("vessel sprite heading near the quay", () => {
  it("keeps an OOCL BERLIN-sized hull clear of the BNCT B2 edge at the house view", () => {
    const scene = getSceneManifest("busan-new-port");
    const projection = new LocalProjection(scene.bbox);
    const map = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8"));
    const layer = new HarborMapLayer(map, projection, scene);
    // BNCT's Dec 12–13 public schedule: B2, port-side berthing, LOA 366.47 m.
    // Coordinates, heading and rounded beam follow the adapter's B2 schedule fallback.
    const ship = { ...projection.lonLatToWorld(128.8124, 35.06841), id: "berth-BNCT-B2-ooclberlin", heading: 259, length: 366, beam: 55, navStatus: 5, sog: 0 };
    const pose = layer.solveVesselPoses([ship]).get(ship.id)!;
    expect(pose.how).toBe("berthed");
    const camera = new DioramaCamera(projection.worldBounds);
    camera.setView(scene.view!);
    const headingRad = pose.heading * Math.PI / 180;
    const ground = camera.toScreenGround(Math.sin(headingRad), -Math.cos(headingRad));
    const angle = Math.atan2(ground.y, ground.x);
    const hit = (buckets: number) => {
      const step = 2 * Math.PI / buckets;
      const errorDeg = (Math.round(angle / step) * step - angle) * 180 / Math.PI;
      return layer.shoreIndex.hullHitsLand(hullObb(pose.x, pose.y, pose.heading + errorDeg, ship.length, pose.beam ?? ship.beam));
    };
    expect(hit(72)).toBe(true);
    expect(hit(vesselSpriteHeadingBuckets(ship.length, ship.sog, ship.navStatus))).toBe(false);
  });

  it("keeps coarse cache buckets for small ships and moving ships", () => {
    expect(vesselSpriteHeadingBuckets(80, 0, 5)).toBe(72);
    expect(vesselSpriteHeadingBuckets(366, 10, 0)).toBe(72);
  });
});
