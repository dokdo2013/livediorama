import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import {
  CorridorSpriteRenderer,
  corridorLabelLift,
  corridorLiveryStretch,
} from "../src/renderer/corridor-sprites";
import { SEOUL_STATION_SCENE } from "../src/scenes/registry";
import type { RenderedCorridorVehicle } from "../src/core/corridor-entities";
import type { ResolvedMapPalette } from "../src/renderer/palette";

/**
 * Drives the real corridor renderer against a recording 2D context. This is the label
 * pipeline the GPU review asked about: which chips are emitted, where they land, and
 * whether they are inside the canvas. Sprite bodies fall back to the flat drawing here
 * because WebGL is unavailable in Node, so this verifies the label overlay, not the paint.
 */

interface DrawnChip {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function recordingContext(chips: DrawnChip[]): CanvasRenderingContext2D {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "center",
    textBaseline: "middle",
    globalAlpha: 1,
    canvas: { width: 1280, height: 800 },
    save() {},
    restore() {},
    beginPath() {},
    fill() {},
    stroke() {},
    arc() {},
    roundRect() {},
    fillRect() {},
    translate() {},
    rotate() {},
    clip() {},
    drawImage() {},
    measureText(text: string) {
      return { width: text.length * 5.6 } as TextMetrics;
    },
    createLinearGradient() {
      return { addColorStop() {} } as unknown as CanvasGradient;
    },
    // A chip is measured, then its rounded rect and text are drawn at the same point.
    fillText(text: string, x: number, y: number) {
      chips.push({ text, x, y, width: text.length * 5.6 + 12, height: 17 });
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

const PALETTE = { night: 0 } as unknown as ResolvedMapPalette;

function vehicle(over: Partial<RenderedCorridorVehicle> & { id: string }): RenderedCorridorVehicle {
  const base = {
    domain: "rail" as const,
    name: over.id,
    lineCode: "Tokaido Shinkansen",
    speedMps: 20,
    source: "schedule",
    stopRatio: 0.8,
    phaseOffset: 0,
    track: [],
    x: 0,
    y: 0,
    lon: 0,
    lat: 0,
    heading: 0,
    speedKmh: 72,
    status: "running" as const,
    level: 0,
    carSegments: [
      { x: 0, y: 0, headingDeg: 0 },
      { x: 0, y: -25, headingDeg: 0 },
    ],
  };
  return { ...base, ...over } as RenderedCorridorVehicle;
}

function camera(zoom: number): DioramaCamera {
  const proj = new LocalProjection(SEOUL_STATION_SCENE.bbox);
  const cam = new DioramaCamera(proj.worldBounds);
  cam.setViewport(1280, 800);
  cam.setView({ headingDeg: 328, tiltDeg: 45 });
  cam.zoom = zoom;
  return cam;
}

describe("corridor label overlay", () => {
  it("emits chips only in the labelsOnly pass, never with the bodies", () => {
    const bodies: DrawnChip[] = [];
    const labels: DrawnChip[] = [];
    const cam = camera(2.6);
    const v = vehicle({ id: "Nozomi 4" });

    new CorridorSpriteRenderer().draw(recordingContext(bodies), cam, [v], PALETTE, {
      selectedId: null,
      hoveredId: null,
      nowSec: 0,
      skipLabels: true,
    });
    new CorridorSpriteRenderer().draw(recordingContext(labels), cam, [v], PALETTE, {
      selectedId: null,
      hoveredId: null,
      nowSec: 0,
      append: true,
      labelsOnly: true,
    });

    // The body pass draws no text: labels are a single separate overlay.
    expect(bodies).toHaveLength(0);
    expect(labels).toHaveLength(1);
    expect(labels[0].text).toContain("Nozomi 4");
  });

  it("keeps every chip inside the canvas, and would have clipped without the clamp", () => {
    // The Zurich/London finding: chips were cut by the canvas edge. Sweep vehicles across
    // the whole visible area, then assert that (a) some raw chip position really did fall
    // outside the canvas, so this is not a vacuous check, and (b) every emitted chip is
    // inside it.
    const cam = camera(2.6);
    const grid: RenderedCorridorVehicle[] = [];
    for (let x = -1200; x <= 1200; x += 200) {
      for (let y = -1400; y <= 1400; y += 200) {
        grid.push(vehicle({ id: `S${x}_${y}`, x, y }));
      }
    }

    // Raw chip centres, i.e. what the old code drew without clamping or dropping.
    let rawOutside = 0;
    for (const v of grid) {
      const head = cam.worldToScreen(v.x, v.y, 3.5);
      const culled =
        head.sx < -90 || head.sx > cam.viewportW + 90 || head.sy < -90 || head.sy > cam.viewportH + 90;
      if (culled) continue;
      const py = head.sy - corridorLabelLift(cam, "rail", corridorLiveryStretch(cam.zoom));
      const halfW = (v.id.length * 5.6 + 12) / 2;
      if (head.sx - halfW < 0 || head.sx + halfW > cam.viewportW || py - 8.5 < 0 || py + 8.5 > cam.viewportH) {
        rawOutside++;
      }
    }
    expect(rawOutside, "the sweep must include chips that would have been clipped").toBeGreaterThan(0);

    const chips: DrawnChip[] = [];
    new CorridorSpriteRenderer().draw(recordingContext(chips), cam, grid, PALETTE, {
      selectedId: null,
      hoveredId: null,
      nowSec: 0,
      labelsOnly: true,
    });
    expect(chips.length).toBeGreaterThan(0);
    for (const c of chips) {
      expect(c.x - c.width / 2).toBeGreaterThanOrEqual(-0.001);
      expect(c.x + c.width / 2).toBeLessThanOrEqual(cam.viewportW + 0.001);
      expect(c.y - c.height / 2).toBeGreaterThanOrEqual(-0.001);
      expect(c.y + c.height / 2).toBeLessThanOrEqual(cam.viewportH + 0.001);
    }
  });

  it("does not place a train chip on a landmark chip", () => {
    const chips: DrawnChip[] = [];
    const cam = camera(2.6);
    const v = vehicle({ id: "Effretikon", x: 0, y: 0 });
    const head = cam.worldToScreen(0, 0, 3.5);
    // Claim exactly where this vehicle's chip would sit.
    const avoid = [{ x1: head.sx - 60, y1: head.sy - 40, x2: head.sx + 60, y2: head.sy + 10 }];
    new CorridorSpriteRenderer().draw(recordingContext(chips), cam, [v], PALETTE, {
      selectedId: null,
      hoveredId: null,
      nowSec: 0,
      labelsOnly: true,
      avoid,
    });
    expect(chips).toHaveLength(0);
  });
});
