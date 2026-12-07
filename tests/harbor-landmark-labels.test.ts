import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { HARBOR_LANDMARKS } from "../src/renderer/diorama/harbor-landmarks";
import { getSceneManifest } from "../src/scenes/registry";

/**
 * Production review of PR #66 (2026-12-07) found the baked Opera House covering its own place
 * name ("Sydne… a House") and the Erasmus pylon covering "Bri|ge". A landmark that replaces a
 * mapped feature must therefore lift that feature's label above its own top, and the lifted name
 * has to be painted after the landmark blit.
 */
const landmarksOf = (id: string) => HARBOR_LANDMARKS[id] ?? [];
const mapOf = (id: string) => {
  const scene = getSceneManifest(id as Parameters<typeof getSceneManifest>[0]);
  return JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as { landmarks: Array<{ id: string; en: string }> };
};

describe("baked harbor landmarks lift their own place names", () => {
  it.each(["sydney-harbour", "rotterdam-port", "busan-north-port"])("%s: every landmark that covers a mapped name lifts it", (id) => {
    const names = new Set(mapOf(id).landmarks.map((l) => l.id));
    for (const lm of landmarksOf(id)) {
      if (lm.labelOver) {
        for (const labelId of lm.labelOver.ids) expect(names.has(labelId), `${lm.id} -> ${labelId}`).toBe(true);
        expect(lm.labelOver.topM).toBeGreaterThan(0);
      }
    }
  });

  it("lifts the names the review saw covered, high enough to clear the model", () => {
    const lifted = new Map<string, number>();
    for (const id of ["sydney-harbour", "rotterdam-port"]) {
      for (const lm of landmarksOf(id)) for (const n of lm.labelOver?.ids ?? []) lifted.set(n, lm.labelOver!.topM);
    }
    // Harbour Bridge summit 134 m, Opera House 67 m, Erasmus pylon 139 m: the name sits above each.
    expect(lifted.get("syd-bridge")).toBeGreaterThan(134);
    expect(lifted.get("syd-opera")).toBeGreaterThan(67);
    expect(lifted.get("rtm-erasmus")).toBeGreaterThan(139);
  });

  it("paints lifted names after the landmark overhead layer", () => {
    const src = fs.readFileSync("src/scenes/app-controller.ts", "utf8");
    const blit = src.indexOf('mapLayer.drawHarborLandmarksStatic(bakeCtx, bakeCamera, palette, "upper")');
    const painted = src.indexOf("mapLayer.drawLiftedLandmarkLabels");
    expect(blit).toBeGreaterThan(0);
    expect(painted).toBeGreaterThan(blit);
  });
});
