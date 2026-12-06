import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import {
  BUS_LIVERIES,
  DEFAULT_BUS_LIVERY,
  DEFAULT_RAIL_LIVERY,
  RAIL_LIVERIES,
  busLivery,
  busLiveryId,
  railLivery,
  railLiveryId,
} from "../src/renderer/diorama/rail-liveries";
import {
  LIVERY_STRETCH_MAX,
  LIVERY_ZOOM_FLOOR,
  LIVERY_ZOOM_FULL,
  clampLabelToViewport,
  coachSpritePx,
  corridorBodyPx,
  corridorLabelLift,
  corridorLiveryStretch,
  dropLabelsOverRects,
} from "../src/renderer/corridor-sprites";
import { SEOUL_STATION_SCENE } from "../src/scenes/registry";

const HEX = /^#[0-9A-F]{6}$/;

/** Every livery value must be a concrete colour, not a CSS keyword or a short form. */
function expectSolid(livery: { body: string; roof: string; stripe: string; nose: string; belt?: string }): void {
  for (const key of ["body", "roof", "stripe", "nose"] as const) expect(livery[key], key).toMatch(HEX);
  if (livery.belt !== undefined) expect(livery.belt).toMatch(HEX);
}

/**
 * Services that actually appear in the shipped scene fixtures. A livery table is only
 * useful if the codes the scenes emit resolve to it, so these are the real lineCode values
 * from public/scenes/<scene>/data/sample-trains.json.
 */
const FIXTURE_CODES: ReadonlyArray<readonly [scene: string, scan: string, id: string | null]> = [
  ["seoul-station", "KTX", "ktx"],
  ["seoul-station", "KTX-Cheongryong", null],
  ["seoul-station", "KTX-Eum", null],
  ["seoul-station", "ITX-Saemaeul", "itx-saemaeul"],
  ["seoul-station", "ITX-Maeum", null],
  ["seoul-station", "Mugunghwa", "mugunghwa"],
  ["seoul-station", "Line 1", null],
  ["tokyo-station", "Tokaido Shinkansen", "n700s"],
  ["tokyo-station", "Tohoku Shinkansen", "e5"],
  ["tokyo-station", "Hokuriku Shinkansen", "e7"],
  ["tokyo-station", "Yamanote Line", "e235"],
  ["tokyo-station", "Marunouchi Line", "tokyoMetro"],
  ["tokyo-station", "Chuo Rapid", "chuo"],
  ["tokyo-station", "Keihin-Tohoku", "keihin"],
  ["tokyo-station", "Sobu Rapid", "sobu"],
  ["tokyo-station", "Keiyo Line", "keiyo"],
  ["tokyo-station", "Ueno-Tokyo Line", "ueno-tokyo"],
  ["zurich-hb", "IC", "sbb-ic2000"],
  ["zurich-hb", "SZU", "szu"],
  ["zurich-hb", "TGV", "tgv-lyria"],
  ["zurich-hb", "ICE", "ice"],
  ["london-st-pancras", "Eurostar", "eurostar"],
  ["london-st-pancras", "LNER", "lner"],
  ["london-st-pancras", "Thameslink", "thameslink"],
  ["new-york-gct", "MNR Upper", "mnr"],
  ["new-york-gct", "LIRR Madison", "lirr"],
  ["new-york-gct", "Lexington 456", "mta"],
  ["new-york-gct", "Line 7", "mta"],
];

const FIXTURE_BUSES: ReadonlyArray<readonly [operator: string, id: string | null]> = [
  ["Kumho Express", "kumho"],
  ["Jungang Express", null],
  ["Dongyang Express", "dongyang"],
  ["Dongbu Express", "dongbu"],
  ["Chunil Express", "chunil"],
  ["Hanil Express", "hanil"],
  ["Honam Express", "honam"],
  ["Samhwa Express", "samhwa"],
  ["Songnisan Express", "songnisan"],
  ["Airport Limousine", "airport-limousine"],
  ["JR Bus Kanto", "jr-bus-kanto"],
  ["Keio Bus", "keio"],
  ["Odakyu Bus", "odakyu"],
  ["Willer Express", "willer"],
  ["Alpico", "alpico"],
  ["Fujikyu", "fujikyu"],
];

describe("rail and coach liveries", () => {
  it("maps the shipped scene line codes to a photographed livery", () => {
    for (const [scene, code, expected] of FIXTURE_CODES) {
      const id = railLiveryId(code);
      expect(id, `${scene} / ${code}`).toBe(expected);
    }
  });

  it("maps the shipped coach operators to a photographed livery", () => {
    for (const [op, expected] of FIXTURE_BUSES) expect(busLiveryId(op), op).toBe(expected);
  });

  it("returns a solid colour set for every livery and for the neutral default", () => {
    for (const livery of Object.values(RAIL_LIVERIES)) expectSolid(livery);
    for (const livery of Object.values(BUS_LIVERIES)) expectSolid(livery);
    expectSolid(DEFAULT_RAIL_LIVERY);
    expectSolid(DEFAULT_BUS_LIVERY);
  });

  it("keeps the neutral default for services with no photographic evidence", () => {
    // Checked and deliberately left on the fallback rather than guessed.
    for (const code of ["KTX-Cheongryong", "KTX-Eum", "ITX-Maeum", "Line 1", "Line 4", "AREX Express", "GTX-A"]) {
      expect(railLiveryId(code), code).toBeNull();
      expect(railLivery(code)).toEqual(DEFAULT_RAIL_LIVERY);
    }
    // Jungang Express has no usable exterior photograph.
    expect(busLivery("Jungang Express", "premium")).toEqual({ body: "#2B3442", roof: "#3B4657", stripe: "#E2B659", nose: "#E2B659" });
    expect(busLivery("Unknown Operator")).toEqual(DEFAULT_BUS_LIVERY);
  });

  it("reproduces the colours that were wrong: N700S nose, E5 upper half, E7 belt, E235 line colour", () => {
    // N700S: white body and white nose. The bug was a blue #003D82 nose.
    const n700s = railLivery("Tokaido Shinkansen");
    expect(n700s.nose).toBe("#F2F4F2");
    expect(n700s.body).toBe("#F2F4F2");
    expect(n700s.nose).not.toBe("#003D82");

    // E5: tokki green covers the whole upper half, not just the roof; pink line at the boundary.
    const e5 = railLivery("Tohoku Shinkansen");
    expect(e5.belt).toBe("#489A83");
    expect(e5.roof).toBe("#489A83");
    expect(e5.body).toBe("#E9E9E4");
    expect(e5.stripe).toBe("#E4579F");

    // E7/W7: sky-blue belt, copper line. The bug was a navy #1A5296.
    const e7 = railLivery("Hokuriku Shinkansen");
    expect(e7.belt).toBe("#0158E5");
    expect(e7.belt).not.toBe("#1A5296");
    expect(e7.stripe).toBe("#C09584");

    // E235 Yamanote: 黄緑6号 #80C241. The bug was #9ACD32.
    const e235 = railLivery("Yamanote Line");
    expect(e235.stripe).toBe("#80C241");
    expect(e235.stripe).not.toBe("#9ACD32");
  });

  it("never lets a class override a photographed operator livery", () => {
    // `premium` must not repaint Kumho/Dongbu/Chunil into the generic dark coach.
    for (const op of ["Kumho Express", "Dongbu Express", "Chunil Express", "Willer Express", "JR Bus Kanto"]) {
      expect(busLivery(op, "premium"), op).not.toEqual(busLivery("Unlisted", "premium"));
    }
    expect(busLivery("Kumho Express", "premium").stripe).toBe("#C03A20");
  });

  it("distinguishes operators that used to share the same fallback", () => {
    // Before this table every Japanese coach drew as the same teal-striped white body.
    const japanese = ["Willer Express", "JR Bus Kanto", "Keio Bus", "Odakyu Bus", "Airport Limousine"].map(
      (op) => busLivery(op).stripe
    );
    expect(new Set(japanese).size).toBe(japanese.length);
    for (const s of japanese) expect(s).not.toBe(DEFAULT_BUS_LIVERY.stripe);
  });

  it("does not confuse New York Line 7 with a Tokyo service, or a bare ICE with a word containing it", () => {
    expect(railLiveryId("Line 7")).toBe("mta");
    expect(railLiveryId("Lexington 456")).toBe("mta");
    expect(railLiveryId("Marunouchi Line")).toBe("tokyoMetro");
    // `slice` contains no ICE token boundary and must not match DB ICE.
    expect(railLiveryId("Slice Line")).toBeNull();
    // Metro-North must not be swallowed by the Tokyo Metro rule.
    expect(railLiveryId("MNR Lower")).toBe("mnr");
    expect(railLiveryId("Metro-North Hudson")).toBe("mnr");
    // "Keihin-Tohoku" contains "Tohoku" but is a commuter line, not the E5 Shinkansen.
    expect(railLiveryId("Keihin-Tohoku")).toBe("keihin");
    expect(railLiveryId("Keihin-Tohoku Line")).toBe("keihin");
    expect(railLiveryId("Tohoku Shinkansen")).toBe("e5");
    // "Sobu Rapid" and "Yokosuka" share the blue-over-cream stock.
    expect(railLiveryId("Sobu Rapid")).toBe("sobu");
    expect(railLiveryId("Yokosuka Line")).toBe("sobu");
  });
});

describe("corridor sprite legibility", () => {
  it("stretches only above the zoom where vehicles are already enlarged", () => {
    // Below and at the floor the enlargement rule is untouched, so zoomed-out thinning keeps working.
    expect(corridorLiveryStretch(0.2)).toBe(1);
    expect(corridorLiveryStretch(LIVERY_ZOOM_FLOOR)).toBe(1);
    expect(corridorLiveryStretch(0.5)).toBe(1);
    expect(corridorLiveryStretch(LIVERY_ZOOM_FULL)).toBeCloseTo(LIVERY_STRETCH_MAX, 6);
    // Monotonic, and capped so a car never grows without bound.
    const samples = [0.9, 0.925, 0.95, 0.975, 1.0, 1.05, 2.6];
    for (let i = 1; i < samples.length; i++) {
      expect(corridorLiveryStretch(samples[i])).toBeGreaterThanOrEqual(corridorLiveryStretch(samples[i - 1]));
    }
    expect(corridorLiveryStretch(2.6)).toBeCloseTo(LIVERY_STRETCH_MAX, 6);
  });

  it("makes a 3.9 m train body readable at the rail max zoom", () => {
    // Rail scenes cap zoom at 2.6; a body must be several pixels tall for a stripe to show.
    const proj = new LocalProjection(SEOUL_STATION_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 800);
    cam.setView({ headingDeg: 328, tiltDeg: 45 });
    cam.zoom = 2.6;
    const before = 3.9 * cam.lift * cam.zoom;
    const after = corridorBodyPx(cam, "rail", corridorLiveryStretch(2.6));
    expect(after).toBeGreaterThan(before);
    expect(after).toBeGreaterThan(8);
    // Length is not stretched, so this is purely a cross-section gain.
    expect(corridorLiveryStretch(2.6)).toBe(LIVERY_STRETCH_MAX);
  });

  it("lifts labels clear of the stretched roof but keeps the original offset when flat", () => {
    const proj = new LocalProjection(SEOUL_STATION_SCENE.bbox);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1280, 800);
    cam.setView({ headingDeg: 328, tiltDeg: 45 });
    cam.zoom = 2.6;
    const stretch = corridorLiveryStretch(cam.zoom);
    const body = corridorBodyPx(cam, "rail", stretch);
    const lift = corridorLabelLift(cam, "rail", stretch);
    // The label sits above the roof, not on it.
    expect(lift).toBeGreaterThan(body);
    // ...and the pre-existing 17 px minimum still applies when there is room.
    expect(corridorLabelLift(cam, "rail", 1)).toBeGreaterThanOrEqual(17);
    cam.zoom = 0.5;
    expect(corridorLabelLift(cam, "rail", corridorLiveryStretch(0.5))).toBe(17);
    // Buses are shorter than trains, so they never need a larger lift than a train at the same zoom.
    expect(corridorLabelLift(cam, "transit", 1)).toBeLessThanOrEqual(17);
  });
});

describe("label overlay and coach sizing regressions", () => {
  it("does not double-apply the sprite stretch to a coach", () => {
    // The bug: size = radius * 2 * zoom * big * stretch while `radius` already carried the
    // stretch, making a close coach 1.7x oversized and crowding the neighbouring bay.
    const radius = 13.37; // bus-coach radius at 1.7x, from the baked ldm bounds
    const fixed = coachSpritePx(radius, 2.6, 1);
    const doubled = radius * 2 * 2.6 * 1 * 1.7;
    expect(fixed).toBeCloseTo(radius * 2 * 2.6, 6);
    expect(fixed).toBeLessThan(doubled);
    // A coach must stay narrower than the gap between two parked bays at close zoom.
    expect(fixed).toBeLessThan(80);
  });

  it("clamps a label chip inside the viewport instead of letting the edge cut it", () => {
    // Zurich/London review: chips were clipped by the canvas edge and by buildings.
    const out = clampLabelToViewport(
      [
        { id: "left", px: 2, py: 100, width: 80, height: 17 },
        { id: "bottom", px: 400, py: 798, width: 80, height: 17 },
        { id: "inside", px: 400, py: 300, width: 80, height: 17 },
      ],
      800,
      800,
      6
    );
    for (const c of out) {
      expect(c.px - c.width / 2).toBeGreaterThanOrEqual(0);
      expect(c.px + c.width / 2).toBeLessThanOrEqual(800);
      expect(c.py - c.height / 2).toBeGreaterThanOrEqual(0);
      expect(c.py + c.height / 2).toBeLessThanOrEqual(800);
    }
    // A chip already inside is untouched.
    expect(out[2]).toMatchObject({ px: 400, py: 300 });
  });

  it("drops vehicle labels that would land on a landmark label", () => {
    const rects = [{ x1: 300, y1: 280, x2: 420, y2: 310 }];
    const out = dropLabelsOverRects(
      [
        { id: "on-landmark", px: 360, py: 295, width: 90, height: 17 },
        { id: "clear", px: 120, py: 295, width: 90, height: 17 },
      ],
      rects
    );
    expect(out.map((c) => c.id)).toEqual(["clear"]);
    // With nothing drawn overhead nothing is dropped.
    expect(dropLabelsOverRects([{ id: "a", px: 10, py: 10, width: 20, height: 10 }], [])).toHaveLength(1);
  });
});
