import { describe, expect, it } from "vitest";
import { clipApronSegment, planApronPaint, planStandSlab, TAXIWAY_ASPHALT_WIDTH } from "../src/renderer/diorama/apron-markings";
import { pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";

const rect = (x1: number, y1: number, x2: number, y2: number): Pt[] =>
  [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
const stand = { x: 0, y: 0, headingRad: 0, heavy: false };
const apron = rect(-90, -45, 35, 45);

describe("stylised apron paint geometry", () => {
  it("clips precisely at apron and narrow building boundaries", () => {
    expect(clipApronSegment([-20, 0], [20, 0], [rect(-10, -10, 10, 10)], [rect(1, -2, 1.1, 2)]))
      .toEqual([[[-10, 0], [1, 0]], [[1.1000000000000014, 0], [10, 0]]]);
  });

  it("respects concave footprints and unions without duplicate paint", () => {
    const concave: Pt[] = [[-10, -10], [10, -10], [10, 10], [4, 10], [4, -2], [-4, -2], [-4, 10], [-10, 10]];
    expect(clipApronSegment([-20, 0], [20, 0], [concave], []))
      .toEqual([[[-10, 0], [-4, 0]], [[4, 0], [10, 0]]]);
    expect(clipApronSegment([0, 0], [2, 0], [apron, apron], [])).toHaveLength(1);
  });

  it("starts at an actual taxiway segment projection and curves smoothly to the nose", () => {
    const paint = planApronPaint(stand, [[[-48, -35], [-48, 35]]], [apron], []);
    expect(paint.leadIn).toHaveLength(24);
    expect(paint.leadIn[0][0]).toEqual([-48, 0]);
    expect(paint.leadIn.at(-1)![1][0]).toBeCloseTo(17.3);
    const first = paint.leadIn[0];
    expect(Math.abs(first[1][1] - first[0][1])).toBeGreaterThan(Math.abs(first[1][0] - first[0][0]));
    const last = paint.leadIn.at(-1)!;
    expect(Math.abs(last[1][1] - last[0][1])).toBeLessThan(Math.abs(last[1][0] - last[0][0]));
  });

  it("rejects distant and nose-side taxiways", () => {
    for (const x of [-250, 30]) {
      const paint = planApronPaint(stand, [[[x, -40], [x, 40]]], [apron], []);
      expect(paint.leadIn).toHaveLength(1);
      expect(paint.leadIn[0][0][0]).toBeCloseTo(-22.3 * 0.25);
    }
  });

  it("never paints across buildings, including obstacles smaller than curve steps", () => {
    const building = rect(-10, -50, -9.95, 50);
    const paint = planApronPaint(stand, [[[-48, -35], [-48, 35]]], [apron], [building]);
    expect(paint.leadIn.length).toBeLessThan(24);
    for (const segments of Object.values(paint)) for (const [a, b] of segments) {
      expect(a[0] < -10 && b[0] > -9.95).toBe(false);
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(pointInPolygon(mid[0], mid[1], building)).toBe(false);
    }
  });

  it("keeps all stop, road and hatch paint within mapped apron footprints", () => {
    const small = rect(-26, -14, 24, 14);
    const paint = planApronPaint(stand, [], [small], []);
    expect(paint.stop).toHaveLength(1);
    expect(paint.service).toEqual([]);
    expect(paint.hatch.length).toBeGreaterThan(0);
    for (const segments of Object.values(paint)) for (const [a, b] of segments) {
      expect(pointInPolygon((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, small)).toBe(true);
    }
  });

  it("is deterministic, bounded and supports unmapped synthetic concrete without NaNs", () => {
    const input = { ...stand, heavy: true, headingRad: 1.2 };
    const paint = planApronPaint(input, [[[0, 0], [0, 0]]], [], []);
    expect(paint).toEqual(planApronPaint(input, [[[0, 0], [0, 0]]], [], []));
    expect(Object.values(paint).flat().length).toBeLessThan(50);
    expect(Object.values(paint).flat(3).every(Number.isFinite)).toBe(true);
    expect(clipApronSegment([0, 0], [0, 0], [apron], [])).toEqual([]);
  });

  it("extends stand concrete to the taxilane so lead-in paint never leaves pavement", () => {
    const taxi: Pt[][] = [[[-48, -35], [-48, 35]]];
    const slab = planStandSlab(stand, taxi);
    const back = Math.min(...slab.map((p) => p[0]));
    expect(back).toBeLessThan(-48 + TAXIWAY_ASPHALT_WIDTH / 2);
    expect(back).toBeGreaterThan(-48 - TAXIWAY_ASPHALT_WIDTH / 2 - 8);
    const paint = planApronPaint(stand, taxi, [apron], []);
    expect(paint.leadIn).toHaveLength(24);
    for (const [a, b] of paint.leadIn) {
      expect(pointInPolygon((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, slab)).toBe(true);
    }
    expect(planStandSlab(stand, [])).toEqual(planStandSlab(stand, []));
  });
});
