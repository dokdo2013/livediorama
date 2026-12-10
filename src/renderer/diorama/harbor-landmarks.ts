/**
 * Baked Blender landmarks of the harbour scenes, placed on their OpenStreetMap sites.
 *
 * A landmark is one or more model pieces laid along an axis (a long bridge is cut into pieces so every
 * sprite stays under the shared baker's size cap). Split pieces ship as `-lower` (below the road deck,
 * painted before the deck) and `-upper` (painted after the deck and its traffic, on the static overhead
 * layer). Stay cables, shadows and night lights come from the same table.
 *
 * Everything here is computed once when a scene loads; per frame the renderer only blits cached sprites
 * and a few glow gradients. Evidence for every value: docs/fidelity/sydney-harbour.md and
 * docs/fidelity/rotterdam-port.md. Other scenes add their own rows to HARBOR_LANDMARKS.
 */
import type { LocalProjection } from "../../core/projection";

/** Model point in the landmark's own axes: +X along `bearingDeg`, +Y to the left, +Z up (metres). */
export type ModelPt = readonly [number, number, number];

export interface LandmarkPiece {
  /** Base model name in public/models. Split pieces load `${model}-lower` and `${model}-upper`. */
  model: string;
  split: boolean;
  /** Anchor of the piece along the landmark axis (metres from the origin). */
  u: number;
}

export interface HarborLandmark {
  id: string;
  /** Origin of the model axes (lon, lat). */
  origin: readonly [number, number];
  /** Compass bearing of the model's +X axis. */
  bearingDeg: number;
  pieces: readonly LandmarkPiece[];
  /** Height of the road deck the pieces are cut at (metres), when the landmark carries a road. */
  deckM?: number;
  /** Road chains between these axis stations (within `corridorM` of the axis) are lifted to `deckM`. */
  deck?: { from: number; to: number; corridorM: number };
  /** Rail lines on the water under the deck between these stations are dropped (the model carries them). */
  railUnderDeck?: { from: number; to: number; corridorM: number };
  /** Names of mapped buildings this model replaces (their extruded blocks are not drawn). */
  replaces?: readonly string[];
  /** Night colours for the floodlit model (slot -> hex), baked with the "floodlit" livery. */
  nightColors?: Readonly<Record<string, string>>;
  /** Stay cables in model axes: top anchor and deck anchor. */
  stays?: ReadonlyArray<{ top: ModelPt; deck: ModelPt; plane: 1 | -1 }>;
  /** Sun-shadow strokes on the ground layer: polylines in model axes with a width (metres). */
  shadows?: ReadonlyArray<{ pts: readonly ModelPt[]; w: number }>;
  /** Night glow pools (model axes): floodlights, colour as "r, g, b". */
  glows?: ReadonlyArray<{ at: ModelPt; r: number; rgb: string; alpha: number }>;
  /** Red obstruction lamps (model axes). */
  beacons?: readonly ModelPt[];
  /**
   * Mapped landmark ids (scene map data) whose place name this model covers: that name is drawn
   * at `topM` above the ground so it reads above the model instead of through it.
   */
  labelOver?: { readonly ids: readonly string[]; readonly topM: number };
  /** At night the model's glass glows from lit interiors (buildings), on top of `nightColors`. */
  lit?: boolean;
  /**
   * How strongly the port floodlights lift the whole model at night (0..1, default 0.8). A pale
   * building lit this much reads as a glowing slab against the dark surroundings, so a white-roofed
   * landmark such as the Busan passenger terminal uses a lower value.
   */
  nightLift?: number;
  /** Largest sprite edge in pixels for a long building (default: the shared baker's 1024). */
  maxPx?: number;
}

export interface LayoutPt {
  x: number;
  y: number;
}

/** A landmark projected into world metres (x east, y south). */
export interface PlacedLandmark {
  def: HarborLandmark;
  origin: LayoutPt;
  /** Unit vector of model +X on the ground, and of model +Y (left of it). */
  axis: LayoutPt;
  across: LayoutPt;
}

export function placeLandmark(def: HarborLandmark, projection: LocalProjection): PlacedLandmark {
  const o = projection.lonLatToWorld(def.origin[0], def.origin[1]);
  const b = (def.bearingDeg * Math.PI) / 180;
  const axis = { x: Math.sin(b), y: -Math.cos(b) };
  return { def, origin: { x: o.x, y: o.y }, axis, across: { x: axis.y, y: -axis.x } };
}

/** World ground point (and height) of a model point. */
export function landmarkPoint(p: PlacedLandmark, m: ModelPt): { x: number; y: number; z: number } {
  return {
    x: p.origin.x + p.axis.x * m[0] + p.across.x * m[1],
    y: p.origin.y + p.axis.y * m[0] + p.across.y * m[1],
    z: m[2],
  };
}

/** Station along the axis and offset across it of a world point. */
export function landmarkStation(p: PlacedLandmark, x: number, y: number): { s: number; t: number } {
  const dx = x - p.origin.x;
  const dy = y - p.origin.y;
  return { s: dx * p.axis.x + dy * p.axis.y, t: dx * p.across.x + dy * p.across.y };
}

/** Model files a landmark needs (both halves of every split piece). */
export function landmarkModelFiles(def: HarborLandmark): string[] {
  return def.pieces.flatMap((pc) => (pc.split ? [`${pc.model}-lower`, `${pc.model}-upper`] : [pc.model]));
}

// ---------------------------------------------------------------------------------------------
// Sydney Harbour Bridge. English Wikipedia: arch span 503 m, summit 134 m, two 28-panel trusses 18 m
// deep at the crown and 57 m at the ends, four 89 m granite-faced pylons, deck 48.8 m, 8 lanes and
// 2 tracks. OSM ways 142518160-142518163 (pylon tops, min_height 59 m): pylon pairs 565.4 m apart on
// bearing 27.5 deg, centred on 151.2106748, -33.8522869. tools/models/sydney_bridge.py.

const SYD_BRIDGE = "landmark-syd-harbour-bridge";
/** Piece name and axis range (m from mid-span); keep in step with PIECES in tools/models/sydney_bridge.py. */
export const SYDNEY_BRIDGE_PIECES: ReadonlyArray<readonly [string, number, number]> = [
  ["s-end", -309.5, -214],
  ["s-outer", -214, -140],
  ["s-inner", -140, -55],
  ["crown", -55, 55],
  ["n-inner", 55, 140],
  ["n-outer", 140, 214],
  ["n-end", 214, 309.5],
];
export const SYDNEY_BRIDGE = { spanM: 503, summitM: 134, deckM: 59, pylonM: 89, pylonU: 282.7, pylonY: 20.4, trussY: 15 };

const sydArch = (k: "top" | "bottom", u: number): number => {
  const half = SYDNEY_BRIDGE.spanM / 2;
  const f = 1 - (u / half) ** 2;
  return k === "top" ? 63 + (134 - 63) * f : 6 + (116 - 6) * f;
};

function sydBridgeShadows(): Array<{ pts: ModelPt[]; w: number }> {
  const out: Array<{ pts: ModelPt[]; w: number }> = [];
  const half = SYDNEY_BRIDGE.spanM / 2;
  for (const y of [SYDNEY_BRIDGE.trussY, -SYDNEY_BRIDGE.trussY]) {
    for (const k of ["top", "bottom"] as const) {
      const pts: ModelPt[] = [];
      for (let i = 0; i <= 28; i++) {
        const u = -half + (i * SYDNEY_BRIDGE.spanM) / 28;
        pts.push([u, y, sydArch(k, u)]);
      }
      out.push({ pts, w: 3.5 });
    }
  }
  for (const s of [1, -1]) {
    for (const y of [SYDNEY_BRIDGE.pylonY, -SYDNEY_BRIDGE.pylonY]) {
      out.push({ pts: [[s * SYDNEY_BRIDGE.pylonU, y, 0], [s * SYDNEY_BRIDGE.pylonU, y, 89]], w: 22 });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Sydney Opera House. OSM relation 9596872 (outline; minimum-area rectangle 170 x 114 m, long axis on
// bearing 13 deg, centre 151.2151246, -33.8571045). English Wikipedia: highest point 67 m. OSM node
// 11539300925 is a mast of "uplights for opera house shells" (white floodlight). tools/models/opera_house.py.

// ---------------------------------------------------------------------------------------------
// Erasmusbrug. Dutch Wikipedia: 139 m bent pylon, 284 m cable-stayed span, 89 m bascule span, lit white
// at night; English Wikipedia: 33.8 m wide, clearance 12.5 m, 16 pairs of front stays, 2 sets of back
// stays. OSM pier way 448910879 carries the pylon (4.487227, 51.908902); the bridge axis (outline way
// 315069701) is straight between the base pier (way 448910880) and the north pier (way 931083211) on bearing
// 302 deg; it curves only past the north pier. tools/models/erasmus_bridge.py.

export const ERASMUS = { heightM: 139, deckM: 15, mainSpanM: 284, baseEndU: -106, deckHalfM: 16.9 };

function erasmusStays(): Array<{ top: ModelPt; deck: ModelPt; plane: 1 | -1 }> {
  const out: Array<{ top: ModelPt; deck: ModelPt; plane: 1 | -1 }> = [];
  const [kx, kz, tx, tz] = [-28.4, 82, -31, 133];
  const shaftX = (z: number): number => kx + ((tx - kx) * (z - kz)) / (tz - kz);
  const face = (z: number): number => shaftX(z) + 4.4 - (1.2 * (z - kz)) / (tz - kz);
  // 16 front stays per plane, anchored on the main-span face over 55-93 % of the height and on the
  // deck edges about 15 m apart along the main span (photos); the outermost stay is the highest.
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const z = 0.55 * ERASMUS.heightM + (0.93 - 0.55) * ERASMUS.heightM * f;
    const u = 22 + (ERASMUS.mainSpanM - 26 - 22) * f;
    for (const plane of [1, -1] as const) {
      out.push({ top: [face(z) + 0.3, plane * 1.4, z], deck: [u, plane * ERASMUS.deckHalfM, ERASMUS.deckM], plane });
    }
  }
  // Two sets of back stays from just below the top to the pier at the end of the horizontal base.
  for (const plane of [1, -1] as const) {
    for (let i = 0; i < 3; i++) {
      const z = 0.88 * ERASMUS.heightM + i * 2.2;
      out.push({
        top: [shaftX(z) - 3.6, plane * 1.2, z],
        deck: [ERASMUS.baseEndU + 1.5 - i * 1.5, plane * (ERASMUS.deckHalfM - 1.5), ERASMUS.deckM],
        plane,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Busan Port International Passenger Terminal (부산항 국제여객터미널, 2015). OSM way 368597686 (footprint,
// 284 x 80 m on bearing 37 deg, level=-1,5); press at completion: 1 basement + 5 storeys, 93,000 m2,
// "a whale swimming and the dynamism of waves". Silver wave roof with a 46 m louvred prow at the
// north-east end, about 29-30 m over the middle and the south-west end (heights scaled from Commons
// photographs). tools/models/busan_passenger_terminal.py, docs/fidelity/busan-north-port.md.

export const BUSAN_PASSENGER_TERMINAL = {
  osm: "w368597686",
  /** Mapped building name the model replaces (scene map data). */
  name: "Busan Port International Passenger Terminal",
  prowM: 46,
  lengthM: 283,
  /** OSM way 368597686 (lon, lat), way order, closing node dropped. */
  footprint: [
    [129.0496174, 35.1186912], [129.0496464, 35.1187042], [129.0496837, 35.1186926],
    [129.0499272, 35.1184592], [129.0501212, 35.1182886], [129.0501755, 35.118202],
    [129.0497811, 35.1177602], [129.0496921, 35.1176604], [129.0485049, 35.1163302],
    [129.0484411, 35.1162951], [129.0483687, 35.1163091], [129.0481685, 35.1164933],
    [129.0479065, 35.1167295], [129.0478823, 35.1167673], [129.0478577, 35.1168233],
    [129.0482172, 35.1172176], [129.0491528, 35.1181928],
  ] as ReadonlyArray<readonly [number, number]>,
} as const;

/** Sun-shadow strokes: the roof line (model +X toward the north-east end) at full and half height, both halves of the width. */
function bptShadows(): Array<{ pts: ModelPt[]; w: number }> {
  const roof: Array<[number, number]> = [
    [133, 27.6], [113, 45], [100, 43], [80, 38], [50, 33], [20, 30], [-20, 29], [-80, 29.2], [-130, 29.5],
  ];
  const out: Array<{ pts: ModelPt[]; w: number }> = [];
  for (const y of [20, -20]) {
    for (const k of [1, 0.5]) out.push({ pts: roof.map(([x, z]) => [x, y, z * k] as ModelPt), w: 40 });
  }
  return out;
}

export const HARBOR_LANDMARKS: Readonly<Record<string, readonly HarborLandmark[]>> = {
  "panama-canal": [
    {
      // Bridge of the Americas (1962). OSM ways 27209370 and neighbours carry only the approach
      // ramps (about 43 m of mapped centre line), so the span itself is the model: total 1,654 m,
      // main arch 344 m, clearance 61.3 m. The operating review scored bridges 1/10 - "There is no
      // Bridge of the Americas" - because the `bridges` layer only feeds road chains for vehicles
      // and a landmark model is what draws a bridge body (2026-12-10).
      id: "pan-bridge-americas",
      origin: [-79.564053, 8.971276],
      bearingDeg: 142,
      pieces: [{ model: "landmark-panama-bridge", split: false, u: 0 }],
      deckM: 2.4,
      // The deck carries the mapped road: lift the chains that cross it so vehicles use the bridge.
      deck: { from: -412, to: 412, corridorM: 26 },
      lit: true,
      maxPx: 2048,
      // Sodium road lighting: the deck lamps and the arch edge read warm at night, and the steel
      // stays a neutral grey rather than picking up the quay floodlight tone.
      nightColors: { deck: "#5c6167", steel: "#4e5359", rib: "#6a7076", hanger: "#4a4f55", pier: "#5f5a52", road: "#33363a" },
      beacons: [[-172, 0, 63.7], [172, 0, 63.7]],
    },
  ],
  "busan-north-port": [
    {
      id: "bpt-intl-passenger-terminal",
      origin: [129.049029, 35.1174991],
      bearingDeg: 37,
      pieces: [{ model: "landmark-busan-passenger-terminal", split: false, u: 0 }],
      replaces: [BUSAN_PASSENGER_TERMINAL.name],
      labelOver: { ids: ["intl-passenger-terminal"], topM: BUSAN_PASSENGER_TERMINAL.prowM + 8 },
      // White skin and silver roof stay pale under the quay floodlights; the glass glows from the
      // lit halls (no night photograph was found, so the lighting is an assumption).
      lit: true,
      maxPx: 2048,
      // Review of the first model: at night the roof sampled 146-156 luminance against about 59 for
      // the ground, so the terminal read as a glowing slab. The floodlight lift is halved and the
      // pale skin and silver roof are toned down; the glass keeps its warm interior glow.
      nightLift: 0.35,
      nightColors: { skin: "#8d949b", roof: "#6f767d", fin: "#a3aab1", louvre: "#7b828a" },
      shadows: bptShadows(),
      glows: [
        { at: [10, 40, 14], r: 110, rgb: "255, 214, 160", alpha: 0.12 },
        { at: [-40, -40, 18], r: 110, rgb: "255, 214, 160", alpha: 0.1 },
      ],
    },
  ],
  "sydney-harbour": [
    {
      id: "syd-harbour-bridge",
      origin: [151.2106748, -33.8522869],
      bearingDeg: 27.5,
      pieces: SYDNEY_BRIDGE_PIECES.map(([k, a, b]) => ({ model: `${SYD_BRIDGE}-${k}`, split: true, u: (a + b) / 2 })),
      deckM: SYDNEY_BRIDGE.deckM,
      deck: { from: -309, to: 309, corridorM: 32 },
      railUnderDeck: { from: -330, to: 330, corridorM: 34 },
      replaces: ["Sydney Harbour Bridge - South Pylons", "Sydney Harbour Bridge - North Pylons"],
      // The arch is floodlit at night and is the harbour's landmark, but at overview zoom its steel
      // rendered (46, 65, 90) against harbour water at (34, 55, 79): the two tones are four levels
      // apart, so the bridge disappeared and only the traffic dots remained (2026-12-07 Sydney review:
      // 'the arch vanishes and the label floats over nothing'). Floodlight colour is still not verified
      // from a source, so this stays neutral steel: it is simply lifted clear of the water tone.
      nightColors: {
        steel: "#b4bfcb",
        steelLight: "#ccd6e2",
        granite: "#d8d2c4",
        graniteDark: "#b0a99b",
        deck: "#8d939b",
      },
      shadows: sydBridgeShadows(),
      labelOver: { ids: ["syd-bridge"], topM: SYDNEY_BRIDGE.summitM + 8 },
      // The bridge is floodlit at night (arch and pylons); colour programme not verified, kept neutral.
      glows: [
        { at: [0, 0, 110], r: 150, rgb: "214, 226, 255", alpha: 0.1 },
        { at: [-282.7, 0, 70], r: 60, rgb: "255, 226, 180", alpha: 0.16 },
        { at: [282.7, 0, 70], r: 60, rgb: "255, 226, 180", alpha: 0.16 },
      ],
    },
    {
      id: "syd-opera-house",
      origin: [151.2151246, -33.8571045],
      bearingDeg: 13,
      pieces: [{ model: "landmark-syd-opera-house", split: false, u: 0 }],
      labelOver: { ids: ["syd-opera"], topM: 67 + 8 },
      // Shells floodlit cool white from the podium (photographs, OSM uplight mast); glass lit warm inside.
      nightColors: { tile: "#e9edf3", tileShade: "#d6dce6", granite: "#a79279", graniteDark: "#8f7a65", rib: "#dfe3ea" },
      shadows: [
        { pts: [[78, 24, 15], [40, 24, 67], [-15, 24, 30]], w: 40 },
        { pts: [[70, -36, 15], [32, -36, 60], [-15, -36, 28]], w: 34 },
      ],
      glows: [
        { at: [35, 24, 40], r: 78, rgb: "226, 236, 255", alpha: 0.13 },
        { at: [28, -36, 36], r: 70, rgb: "226, 236, 255", alpha: 0.12 },
        { at: [60, 0, 12], r: 70, rgb: "255, 196, 120", alpha: 0.14 },
      ],
    },
  ],
  "rotterdam-port": [
    {
      id: "rtm-erasmusbrug",
      origin: [4.487227, 51.908902],
      bearingDeg: 302,
      pieces: [{ model: "landmark-rtm-erasmus-pylon", split: true, u: 0 }],
      deckM: ERASMUS.deckM,
      deck: { from: -250, to: 465, corridorM: 24 },
      labelOver: { ids: ["rtm-erasmus"], topM: ERASMUS.heightM + 8 },
      nightColors: { steel: "#e8eef5", steelShade: "#d3dce6", anchor: "#c9d3de", concrete: "#6f716e" },
      stays: erasmusStays(),
      shadows: [
        { pts: [[0, 23.5, 5], [-28, 2.6, 78]], w: 9 },
        { pts: [[0, -23.5, 5], [-28, -2.6, 78]], w: 9 },
        { pts: [[-28, 0, 78], [-31, 0, 139]], w: 7 },
      ],
      // "In het donker wordt de brug wit aangelicht" (Dutch Wikipedia).
      glows: [
        { at: [-30, 0, 100], r: 90, rgb: "232, 240, 255", alpha: 0.2 },
        { at: [120, 0, 40], r: 110, rgb: "232, 240, 255", alpha: 0.08 },
      ],
      beacons: [[-29, 0, 139.8]],
    },
  ],
};
