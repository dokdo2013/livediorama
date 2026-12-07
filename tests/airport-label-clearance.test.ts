import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { keepTagsClear, TAG_MAX_SHIFT_PX } from "../src/renderer/aircraft-sprites";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import type { LiveSceneId } from "../src/types/diorama";

/**
 * Production review (2026-12-07) confirmed flight tags drawn over runway and tower names
 * (Haneda "Runway A (16R / 34L)" over "JAL110" read "34L)110"; JFK "JBU2486" over 04R/22L) and
 * place names half under the left HUD panel (Changi "unway 02L/20R", GRU "al 2").
 */
type Box = { left: number; top: number; right: number; bottom: number };
const tag = (id: string, px: number, py: number, priority = 680) => ({ id, text: id, px, py, width: 60, height: 17, priority, isSelected: false });
const boxOf = (t: { px: number; py: number; width: number; height: number }): Box => ({
  left: t.px - t.width / 2,
  top: t.py - t.height / 2,
  right: t.px + t.width / 2,
  bottom: t.py + t.height / 2,
});
const hit = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe("flight tags keep off place names and HUD panels", () => {
  it("nudges a tag off a runway name, a little", () => {
    const runway: Box = { left: 640, top: 395, right: 800, bottom: 414 };
    const [t] = keepTagsClear([tag("JAL110", 720, 404)], [runway], 1600, 1000);
    expect(t).toBeDefined();
    expect(hit(boxOf(t), runway)).toBe(false);
    expect(Math.hypot(t.px - 720, t.py - 404)).toBeLessThanOrEqual(TAG_MAX_SHIFT_PX);
  });

  it("drops a tag that cannot clear within reach rather than drawing it over a name", () => {
    const wide: Box = { left: 0, top: 300, right: 1600, bottom: 520 };
    expect(keepTagsClear([tag("JBU2486", 800, 410)], [wide], 1600, 1000)).toHaveLength(0);
  });

  it("does not stack two nudged tags on each other", () => {
    const name: Box = { left: 700, top: 400, right: 900, bottom: 420 };
    const out = keepTagsClear([tag("A1", 800, 410), tag("A2", 805, 412, 600)], [name], 1600, 1000);
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(hit(boxOf(out[i]), boxOf(out[j]))).toBe(false);
    for (const t of out) expect(hit(boxOf(t), name)).toBe(false);
  });

  it("keeps a selected or hovered tag where it is", () => {
    const name: Box = { left: 700, top: 400, right: 900, bottom: 420 };
    const sel = { ...tag("SEL", 800, 410, 1000), isSelected: true };
    expect(keepTagsClear([sel], [name], 1600, 1000)[0]).toEqual(sel);
  });

  it("changes nothing when there is nothing to avoid", () => {
    const tags = [tag("A", 100, 100), tag("B", 300, 300)];
    expect(keepTagsClear(tags, [], 1600, 1000)).toEqual(tags);
  });
});

function fakeCtx(): CanvasRenderingContext2D {
  const noop = () => {};
  return new Proxy(
    { measureText: (t: string) => ({ width: t.length * 7 }) } as Record<string, unknown>,
    { get: (o, k) => (k in o ? o[k as string] : noop), set: () => true }
  ) as unknown as CanvasRenderingContext2D;
}

describe("airport place names stay whole on screen in a close view", () => {
  it("GRU tower close-up: Terminal 2 name is not cut at the left edge", () => {
    const scene = getSceneManifest("sao-paulo-gru");
    const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
    const proj = new LocalProjection(scene.bbox);
    const layer = new AirportMapLayer(map, proj);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1600, 1000);
    cam.fitDefault(0, 0);
    const t = proj.lonLatToWorld(-46.4777344, -23.425565);
    cam.focusOn(t.x, t.y, 1.8);
    cam.update(5, true);
    for (const l of layer.planOverheadLabels(fakeCtx(), cam)) {
      expect(l.px - l.width / 2, l.text).toBeGreaterThanOrEqual(0);
      expect(l.px + l.width / 2, l.text).toBeLessThanOrEqual(1600);
    }
  });
});

describe("airport place names keep off the HUD panels", () => {
  const scenes: LiveSceneId[] = ["singapore-changi", "sao-paulo-gru", "tokyo-haneda", "new-york-jfk", "london-heathrow"];
  it.each(scenes)("%s: no runway, terminal or tower name overlaps a HUD panel", (id) => {
    const scene = getSceneManifest(id);
    const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
    const proj = new LocalProjection(scene.bbox);
    const layer = new AirportMapLayer(map, proj);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1600, 1000);
    cam.fitDefault(0, 0);
    cam.update(0.1, true);
    // Left scene panel and bottom bar as laid out on a 1600x1000 window.
    const hud: Box[] = [
      { left: 16, top: 16, right: 340, bottom: 620 },
      { left: 500, top: 930, right: 1100, bottom: 990 },
    ];
    const free = layer.planOverheadLabels(fakeCtx(), cam);
    const placed = layer.planOverheadLabels(fakeCtx(), cam, hud);
    expect(free.length).toBeGreaterThan(0);
    for (const l of placed) for (const h of hud) expect(hit(boxOf(l), h), `${l.text} under a panel`).toBe(false);
    // No name is cut by the screen edge (GRU "…al 2 (GOL / LATAM domestic)" at the left edge).
    for (const l of placed) {
      const b = boxOf(l);
      expect(b.left, l.text).toBeGreaterThanOrEqual(0);
      expect(b.right, l.text).toBeLessThanOrEqual(1600);
      expect(b.top, l.text).toBeGreaterThanOrEqual(0);
      expect(b.bottom, l.text).toBeLessThanOrEqual(1000);
    }
    // Names that were already clear of the panels keep their spot.
    for (const l of free) {
      if (hud.some((h) => hit(boxOf(l), { left: h.left - 8, top: h.top - 8, right: h.right + 8, bottom: h.bottom + 8 }))) continue;
      const same = placed.find((p) => p.id === l.id);
      if (same) expect([same.px, same.py]).toEqual([l.px, l.py]);
    }
  });
});
