import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { CorridorSpriteRenderer, corridorLabelLift, corridorLiveryStretch, dropLabelsOverRects, type LabelObstacle } from "../src/renderer/corridor-sprites";
import { TOKYO_STATION_SCENE } from "../src/scenes/registry";

type Chip = { text: string; px: number; py: number; width: number; height: number };
function context(chips: Chip[]): CanvasRenderingContext2D {
  let rect = { px: 0, py: 0, width: 0, height: 0 };
  const target: Record<string | symbol, unknown> = {
    measureText: (text: string) => ({ width: text.length * 5.6 }),
    roundRect: (x: number, y: number, width: number, height: number) => { rect = { px: x + width / 2, py: y + height / 2, width, height }; },
    fillText: (text: string) => chips.push({ text, ...rect }),
  };
  return new Proxy(target, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
}
const map = JSON.parse(fs.readFileSync("public/scenes/tokyo-station/data/map-osm.json", "utf8")) as UrbanMapData;
const palette = resolvePalette({ night: 0, dusk: 0 });
const hud: LabelObstacle[] = [
  { left: 0, top: 0, right: 310, bottom: 800 },
  { left: 450, top: 935, right: 1150, bottom: 1000 },
];
function setup() {
  const proj = new LocalProjection(map.bbox);
  const camera = new DioramaCamera(proj.worldBounds);
  camera.setViewport(1600, 1000); camera.setView(TOKYO_STATION_SCENE.view!);
  const p = proj.lonLatToWorld(139.7671, 35.6812);
  camera.fitDefault(p.x, p.y, 0.88, 1.48);
  return { camera, layer: new UrbanMapLayer(map, proj) };
}
function pairs(chips: Chip[]) {
  let n = 0;
  for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) {
    if (dropLabelsOverRects([chips[i]], [{ x1: chips[j].px-chips[j].width/2, x2: chips[j].px+chips[j].width/2,
      y1: chips[j].py-chips[j].height/2, y2: chips[j].py+chips[j].height/2 }]).length === 0) n++;
  }
  return n;
}
describe("Tokyo platform-end review regressions", () => {
  it("records real platform badge collisions at the reviewed 1600x1000 camera", () => {
    const { camera, layer } = setup();
    const chips: Chip[] = [];
    layer.drawOverhead(context(chips), camera, palette, hud);
    const badges = chips.filter((c) => /^\d+(·\d+)*$/.test(c.text));
    console.log(layer.labelPlacementStats);
    console.log(`Tokyo renderer: zoom=${camera.zoom}, badges=${badges.length}, badge pairs=${pairs(badges)}, all chip pairs=${pairs(chips)}`);
    expect(badges.length).toBeGreaterThan(0);
    expect(layer.labelPlacementStats.roofIntersections).toBe(0);
    expect(pairs(badges)).toBe(0);
    expect(pairs(chips)).toBe(0);
    for (const c of chips) {
      expect(c.px-c.width/2).toBeGreaterThanOrEqual(0);
      expect(c.py-c.height/2).toBeGreaterThanOrEqual(0);
      expect(c.px+c.width/2).toBeLessThanOrEqual(1600);
      expect(c.py+c.height/2).toBeLessThanOrEqual(1000);
      for (const o of hud) expect(dropLabelsOverRects([c], [{ x1:o.left,x2:o.right,y1:o.top,y2:o.bottom }])).toHaveLength(1);
    }
    // Existing train-label pipeline must see every badge, not only landmark names.
    for (const badge of badges) expect(dropLabelsOverRects([badge], layer.lastLandmarkLabelRects)).toHaveLength(0);
  });

  it("a Tokaido Shinkansen chip cannot obscure the badge it is anchored over", () => {
    const { camera } = setup();
    // Isolate the reviewed train/badge conflict from unrelated wide landmark chips.
    const layer = new UrbanMapLayer({ ...map, landmarks: [] }, new LocalProjection(map.bbox));
    const chips: Chip[] = [];
    layer.drawOverhead(context(chips), camera, palette, hud);
    const badges = chips.filter((c) => /^\d/.test(c.text));
    const badge = badges.find((c) => dropLabelsOverRects([c], layer.lastLandmarkLabelRects).length > 0) ?? badges[0];
    expect(badge).toBeDefined();
    // A moving train at this exact point is the reviewed Tokaido overlap. Use
    // the real draw pipeline and its existing avoid plumbing, not pixel inspection.
    const fakeCamera = Object.create(camera) as DioramaCamera;
    fakeCamera.worldToScreen = () => ({ sx: badge.px, sy: badge.py + corridorLabelLift(camera, "rail", corridorLiveryStretch(camera.zoom)) });
    const trainChips: Chip[] = [];
    new CorridorSpriteRenderer().draw(context(trainChips), fakeCamera, [{
      id: "nozomi", domain: "rail", name: "Tokaido Shinkansen Nozomi (Shin-Osaka)",
      lineCode: "shinkansen", x: 0, y: 0, headingDeg: 0, speedKmh: 0,
      status: "boarding", carSegments: [], level: 0,
    } as unknown as Parameters<CorridorSpriteRenderer["draw"]>[2][number]], palette, {
      selectedId: null, hoveredId: null, nowSec: 0, labelsOnly: true,
      avoid: layer.lastLandmarkLabelRects,
    });
    expect(trainChips).toHaveLength(0);
  });

  it("Yurakucho at the bottom HUD is moved fully clear or dropped", () => {
    const { camera, layer } = setup();
    // Keep real station landmarks, but reproduce the reviewed bottom-bar point.
    const original = camera.worldToScreen.bind(camera);
    camera.worldToScreen = (x, y, z) => {
      const p = original(x, y, z);
      return { sx: p.sx, sy: 943 };
    };
    const chips: Chip[] = [];
    layer.drawOverhead(context(chips), camera, palette, hud);
    const stationChips = chips.filter((c) => !/^\d/.test(c.text));
    expect(stationChips.length).toBeGreaterThan(0);
    for (const c of stationChips) for (const o of hud)
      expect(dropLabelsOverRects([c], [{x1:o.left,x2:o.right,y1:o.top,y2:o.bottom}])).toHaveLength(1);
  });

  it("only computes placement once per unchanged static bake", () => {
    const { camera, layer } = setup();
    for (let i=0;i<10;i++) layer.drawOverhead(context([]), camera, palette, hud, "bake");
    expect(layer.labelPlacementStats.bakes).toBe(1);
    camera.x += 10;
    layer.drawOverhead(context([]), camera, palette, hud, "bake");
    expect(layer.labelPlacementStats.bakes).toBe(2);
  });
});
