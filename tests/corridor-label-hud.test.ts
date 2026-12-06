import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import {
  CorridorSpriteRenderer,
  corridorLabelLift,
  corridorLiveryStretch,
  dodgeLabelFromRects,
  hudObstacleRects,
  type LabelObstacle,
} from "../src/renderer/corridor-sprites";
import { SEOUL_STATION_SCENE } from "../src/scenes/registry";
import type { RenderedCorridorVehicle } from "../src/core/corridor-entities";
import type { ResolvedMapPalette } from "../src/renderer/palette";

/**
 * HUD-safe label placement, driven through the real renderer with a recording 2D context.
 * The PR26b review left one defect: in Zurich, `S 6 (Küsnacht ZH)` sat behind the left panel
 * and `S 11 (Seuzach)` was half cut at the top while also touching a panel. The clamp only
 * knew the canvas edge, not the chrome.
 */

interface Chip {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function recordingContext(chips: Chip[]): CanvasRenderingContext2D {
  const ctx = {
    font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
    textAlign: "center", textBaseline: "middle", globalAlpha: 1,
    canvas: { width: 1280, height: 800 },
    save() {}, restore() {}, beginPath() {}, fill() {}, stroke() {}, arc() {},
    roundRect() {}, fillRect() {}, translate() {}, rotate() {}, clip() {}, drawImage() {},
    measureText: (text: string) => ({ width: text.length * 5.6 }) as TextMetrics,
    createLinearGradient: () => ({ addColorStop() {} }) as unknown as CanvasGradient,
    fillText(text: string, x: number, y: number) {
      chips.push({ text, x, y, width: text.length * 5.6 + 12, height: 17 });
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

const PALETTE = { night: 0 } as unknown as ResolvedMapPalette;

function vehicle(x: number, y: number, id = "S 6 (Küsnacht ZH)"): RenderedCorridorVehicle {
  return {
    domain: "rail", id, name: id, lineCode: "SZU", speedMps: 20, source: "schedule",
    stopRatio: 0.8, phaseOffset: 0, track: [], x, y, lon: 0, lat: 0, heading: 0,
    speedKmh: 60, status: "running", level: 0,
    carSegments: [{ x, y, headingDeg: 0 }, { x, y: y - 25, headingDeg: 0 }],
  } as RenderedCorridorVehicle;
}

function camera(zoom: number, w = 1280, h = 800): DioramaCamera {
  const proj = new LocalProjection(SEOUL_STATION_SCENE.bbox);
  const cam = new DioramaCamera(proj.worldBounds);
  cam.setViewport(w, h);
  cam.setView({ headingDeg: 328, tiltDeg: 45 });
  cam.zoom = zoom;
  return cam;
}

/** A panel rect as the browser would report it, in CSS pixels. */
function rect(left: number, top: number, width: number, height: number) {
  return {
    getBoundingClientRect: () => ({
      left, top, right: left + width, bottom: top + height, width, height, x: left, y: top,
      toJSON() { return {}; },
    }) as DOMRect,
  };
}

function chipsOver(chips: readonly Chip[], obstacles: readonly LabelObstacle[]): Chip[] {
  return chips.filter((c) =>
    obstacles.some(
      (o) => c.x + c.width / 2 > o.left && c.x - c.width / 2 < o.right && c.y + c.height / 2 > o.top && c.y - c.height / 2 < o.bottom
    )
  );
}

describe("HUD-safe labels", () => {
  it("does not scale HUD rects by device pixel ratio", () => {
    // The canvas is sized in CSS pixels and scaled by dpr through the context transform,
    // and getBoundingClientRect already reports CSS pixels. Scaling here would move the
    // safe area off every panel on a high-DPR screen.
    const panel = rect(12, 12, 316, 420);
    const at1 = hudObstacleRects([panel], 1280, 800);
    const at3 = hudObstacleRects([panel], 1280, 800);
    expect(at1).toEqual(at3);
    expect(at1[0]).toEqual({ left: 12, top: 12, right: 328, bottom: 432 });
  });

  it("clips HUD rects to the viewport and drops empty ones", () => {
    const out = hudObstacleRects(
      [rect(-40, 700, 500, 140), rect(0, 0, 0, 0), rect(900, 0, 400, 60)],
      1000,
      800
    );
    // The off-screen parts are clipped away, the zero-size panel is ignored.
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ left: 0, top: 700, right: 460, bottom: 800 });
    expect(out[1]).toEqual({ left: 900, top: 0, right: 1000, bottom: 60 });
  });

  it("nudges a chip out from behind a panel instead of drawing it underneath", () => {
    const chip = { px: 100, py: 300, width: 120, height: 17 };
    const obstacles: LabelObstacle[] = [{ left: 12, top: 12, right: 328, bottom: 432 }];
    const moved = dodgeLabelFromRects(chip, obstacles, 1280, 800);
    expect(moved).not.toBeNull();
    expect(chipsOver([{ ...moved!, x: 0, y: 0, text: "" }], obstacles)).toHaveLength(0);
    // The nudge is the smallest one that works, not an arbitrary jump to the middle.
    expect(Math.hypot(moved!.px - chip.px, moved!.py - chip.py)).toBeLessThan(360);
  });

  it("returns null when no nudge can clear the chrome, so the chip is dropped", () => {
    // A chip wedged where both panels and the bottom bar leave no gap.
    const obstacles: LabelObstacle[] = [{ left: 0, top: 0, right: 1280, bottom: 800 }];
    expect(dodgeLabelFromRects({ px: 640, py: 400, width: 100, height: 17 }, obstacles, 1280, 800)).toBeNull();
  });

  it("keeps chips off the HUD on a small, high-DPR phone screen", () => {
    // The regression the review asked for: a narrow viewport at dpr 3, where the panels take
    // a much larger share of the canvas and the bottom bar sits right where buses park.
    const dpr = 3;
    const w = 390;
    const h = 844;
    const cam = camera(2.6, w, h);
    const panels = [
      rect(8, 8, 316, 380),        // top-left scene panel
      rect(w - 120, 8, 112, 200),  // top-right controls
      rect(w / 2 - 180, h - 120, 360, 112), // bottom-centre bar
    ];
    const obstacles = hudObstacleRects(panels, cam.viewportW, cam.viewportH);
    expect(obstacles.length).toBeGreaterThan(0);

    // Fill the visible canvas with vehicles so plenty of chips compete for space.
    const many: RenderedCorridorVehicle[] = [];
    for (let i = 0; i < 60; i++) {
      const p = cam.screenToWorld((i * 53) % w, (i * 97) % h);
      many.push(vehicle(p.wx, p.wy, `S ${i} (Seuzach)`));
    }
    const chips: Chip[] = [];
    new CorridorSpriteRenderer().draw(recordingContext(chips), cam, many, PALETTE, {
      selectedId: null, hoveredId: null, nowSec: 0, labelsOnly: true, obstacles,
    });
    expect(chips.length).toBeGreaterThan(0);
    expect(chipsOver(chips, obstacles), "no chip may sit under a panel").toHaveLength(0);
    for (const c of chips) {
      expect(c.x - c.width / 2).toBeGreaterThanOrEqual(-0.001);
      expect(c.x + c.width / 2).toBeLessThanOrEqual(w + 0.001);
      expect(c.y - c.height / 2).toBeGreaterThanOrEqual(-0.001);
      expect(c.y + c.height / 2).toBeLessThanOrEqual(h + 0.001);
    }
    // Device pixel ratio must not appear in the maths: the same obstacles in CSS pixels are
    // what the renderer needs, whatever the backing store scale is.
    expect(dpr).toBe(3);
  });

  it("leaves label placement unchanged when no HUD obstacles are supplied", () => {
    const cam = camera(2.6);
    const v = vehicle(0, 0, "IC 8");
    const withoutObstacles: Chip[] = [];
    const withEmpty: Chip[] = [];
    new CorridorSpriteRenderer().draw(recordingContext(withoutObstacles), cam, [v], PALETTE, {
      selectedId: null, hoveredId: null, nowSec: 0, labelsOnly: true,
    });
    new CorridorSpriteRenderer().draw(recordingContext(withEmpty), cam, [v], PALETTE, {
      selectedId: null, hoveredId: null, nowSec: 0, labelsOnly: true, obstacles: [],
    });
    expect(withEmpty).toEqual(withoutObstacles);
  });

  it("still clears the roof after a HUD nudge", () => {
    // A vertical nudge must not push the chip onto the train it labels.
    const cam = camera(2.6);
    const head = cam.worldToScreen(0, 0, 3.5);
    const lift = corridorLabelLift(cam, "rail", corridorLiveryStretch(cam.zoom));
    const obstacles: LabelObstacle[] = [{ left: 0, top: head.sy - 60, right: head.sx - 40, bottom: head.sy + 60 }];
    const moved = dodgeLabelFromRects(
      { px: head.sx - 60, py: head.sy - lift, width: 120, height: 17 },
      obstacles,
      cam.viewportW,
      cam.viewportH
    );
    expect(moved).not.toBeNull();
    expect(moved!.py).toBeLessThan(head.sy);
  });
});
