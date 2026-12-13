import type { LiveSceneId } from "../types/diorama";
import type { CarrierShare, YardLayout, YardLayoutSpec } from "../renderer/diorama/yard-gen";
import { YARD_RINGS } from "./yard-rings";

/**
 * Container yards of the harbour scenes, generated at scene load by src/renderer/diorama/yard-gen.
 *
 * Each part is an OpenStreetMap terminal area (src/scenes/yard-rings.ts) cut, where needed, by a
 * box read from Esri World Imagery (~0.9 m/px crops, 2026-12-07). Layout and block bearing come
 * from the same imagery; see docs/fidelity/maritime-yards.md for each reading. Areas without
 * containers on the imagery (closed or redeveloped terminals, cruise and ro-ro quays, Sydney) have
 * no part. Shanghai Yangshan keeps its own imagery-traced seeds (src/scenes/yangshan-yards.ts).
 */

export type CarrierKey =
  | "maersk" | "msc" | "cma" | "cosco" | "hapag" | "one" | "evergreen" | "hmm" | "yangming"
  | "rust" | "maroon" | "grey" | "beige" | "reefer";

/**
 * Box colours. Line colours from the carriers' own box paint (Maersk light blue, MSC yellow,
 * CMA CGM navy, COSCO blue, Hapag-Lloyd orange, ONE magenta, Evergreen green, HMM red-orange,
 * Yang Ming light grey). The neutral colours stand for leased and unbranded boxes (rust, maroon,
 * grey, beige) and reefers (white).
 */
export const CARRIER_HEX: Record<CarrierKey, string> = {
  // Desaturated against the first cut. The review of the Hamburg yards measured the boxes as
  // "the most saturated thing on screen ... the yards stand out like confetti and pull the eye away
  // from the vessels, which are the live data", counted "roughly 6-8 fully saturated hues in one
  // small area, with no dominant colour", and asked to "drop saturation by about 40-50% and weight
  // the mix towards 1-2 colours so each block reads as one mass rather than a checkerboard".
  // Each hue keeps its carrier identity but loses ~45% of its chroma and a little lightness, so the
  // yard reads as stacked steel at diorama scale instead of as a colour chart. The weights below are
  // unchanged; the calm comes from the palette, not from removing carriers.
  maersk: "#7f9fb2",
  msc: "#bda169",
  cma: "#4e5c78",
  cosco: "#5c7699",
  hapag: "#b78f72",
  one: "#9b7385",
  evergreen: "#6d8471",
  hmm: "#a87a68",
  yangming: "#a5a49e",
  rust: "#8f6a5c",
  maroon: "#6f5450",
  grey: "#8b8e90",
  beige: "#b3a794",
  reefer: "#dedfd8",
};

/**
 * Default share of boxes (sums to 100). Carrier order follows the liner fleet ranking (MSC,
 * Maersk, CMA CGM, COSCO, Hapag-Lloyd, ONE, Evergreen, HMM, Yang Ming). The neutral share is set
 * so the overall split matches the imagery reads of 35 terminal crops: rust/red 30-40%,
 * white/grey 15-25%, blue 12-25%, green 5-12%, yellow/orange 8-20%.
 */
export const DEFAULT_CARRIER_WEIGHTS: Record<CarrierKey, number> = {
  msc: 10, maersk: 7, cma: 6, cosco: 7, hapag: 5, one: 5, evergreen: 5, hmm: 2, yangming: 2,
  rust: 21, maroon: 8, grey: 8, beige: 4, reefer: 10,
};

export interface YardPartDef {
  key: string;
  name: string;
  /** Key into YARD_RINGS (OSM element), or null when OSM has no terminal area. */
  osm: string | null;
  /** Imagery box [minLon, minLat, maxLon, maxLat]; the part is the OSM area inside it. */
  clip?: [number, number, number, number];
  layout: YardLayout;
  /**
   * Block long axis (deg, 0 = north, clockwise) read from imagery, or "quay" where the imagery
   * shows blocks parallel to the nearest quay with several quay directions in one terminal.
   */
  bearing: number | "quay";
  /** Bearing used where no quay is near in "quay" mode. */
  fallbackDeg?: number;
  /** "Quay" mode: the bearings read from imagery; each tile snaps to the nearest one. */
  snapDeg?: number[];
  spec?: Partial<YardLayoutSpec>;
  /** Paint of the yard gantries / straddle carriers where imagery shows it. */
  gantryColor?: string;
  /** Added weight for the terminal's home lines (operator or tenant). */
  carriers?: Partial<Record<CarrierKey, number>>;
  /** Imagery reading this part is built from. */
  source: string;
}

export interface SceneYards {
  parts: YardPartDef[];
  /** Scene-wide carrier weight additions (home lines of the port). */
  carriers?: Partial<Record<CarrierKey, number>>;
}

const BUSAN = { hmm: 6, msc: 2 };

export const MARITIME_YARDS: Partial<Record<LiveSceneId, SceneYards>> = {
  "busan-north-port": {
    carriers: BUSAN,
    parts: [
      { key: "gamman", name: "Gamman Pier", osm: "w112563302", layout: "rtg", bearing: 90,
        source: "crop 129.080,35.106: RTG, 6 rows, blocks E-W parallel to the south quay, 75-80% full" },
      { key: "singamman", name: "Sin-gamman Pier", osm: "w1138758188", layout: "rtg", bearing: 127,
        source: "crop 129.080,35.106 (west part): blocks and quay both 125-130 deg" },
      { key: "sinseondae-n", gantryColor: "#c8403a", name: "Sinseondae Terminal (north)", osm: "w380212262",
        clip: [129.0905, 35.0975, 129.1010, 35.1095], layout: "rtg", bearing: 176,
        spec: { rows: 10, stackW: 30, pitch: 42, blockLen: 260 },
        source: "crops 129.097,35.101 and 129.097,35.0955: wide rail gantries parallel to the 176 deg west quay, 80-85% full in the north" },
      { key: "sinseondae-s", gantryColor: "#c8403a", name: "Sinseondae Terminal (south)", osm: "w380212262",
        clip: [129.0905, 35.0930, 129.1010, 35.0975], layout: "rtg", bearing: 176,
        spec: { rows: 10, stackW: 30, pitch: 42, blockLen: 260, fill: 0.4 },
        source: "crop 129.097,35.0955: same blocks, south part and east lanes mostly empty slots (35-40%)" },
    ],
  },
  "busan-new-port": {
    carriers: BUSAN,
    parts: [
      { key: "north-quay", name: "PNIT, PNC, HJNC (North Container Terminal)", osm: "w415867508", layout: "rtg", bearing: 90,
        spec: { stackW: 17, pitch: 50, blockLen: 320, aisle: 26 },
        source: "crops 128.791/128.808/128.826,35.0805: RTG, 6 rows + truck lane, 50-52 m lane repeat, 300-330 m blocks, parallel to the E-W quay" },
      { key: "south-asc", gantryColor: "#d0607a", name: "South Container Terminal (west, automated)", osm: "w415867529",
        clip: [128.8083, 35.0600, 128.8193, 35.0760], layout: "asc", bearing: 169,
        spec: { stackW: 26, pitch: 37.5, blockLen: 320 },
        source: "Esri export (2400×995, actual extent in docs/fidelity/busan-new-port.md): approx. 169 deg axis and 37.5 m repeating block pitch in two interior sample windows; exact row ends not surveyed" },
      // Esri export 128.7978-128.8022 x 35.0626-35.0654 (2026-12-13): orange rail-mounted stacking
      // cranes spanning each block, perpendicular to the quay, striped transfer zones at the quay ends.
      // Not the pink of BNCT next door; same orange as DGT.
      { key: "bct", name: "BCT (Terminal 6)", osm: null, gantryColor: "#e07a30",
        clip: [128.7966, 35.0612, 128.8050, 35.0662], layout: "asc", bearing: 170,
        spec: { stackW: 26, pitch: 32, blockLen: 300, fill: 0.6 },
        source: "crops 128.7985,35.0648 and 128.8025,35.0663 (2026-12-07): blocks at right angles to the 79 deg quay from 128.797 east, about 55% full; OSM has no terminal area west of w415867529" },
      { key: "south-depot", name: "South Container Terminal (west depot)", osm: "w415867529",
        clip: [128.8050, 35.0600, 128.8083, 35.0760], layout: "stacker", bearing: 170, spec: { fill: 0.45 },
        source: "crop 128.808,35.0665: sparse stacks on open paving between the two yards (35-40%)" },
      { key: "south-rtg", name: "South Container Terminal (east)", osm: "w415867529",
        clip: [128.8203, 35.0600, 128.8345, 35.0760], layout: "rtg", bearing: 79,
        spec: { pitch: 42, blockLen: 340 },
        source: "crops 128.818,35.0685 and 128.830,35.0705: RTG, 6 rows, 40-45 m lanes, parallel to the 78 deg quay" },
      { key: "dgt", gantryColor: "#e07a30", name: "Dongwon Global Terminal", osm: "w864163962",
        clip: [128.7694, 35.0716, 128.7745, 35.0799], layout: "asc", bearing: 90,
        spec: { stackW: 30, pitch: 42, blockLen: 300 },
        source: "crops 128.774,35.075 and 128.772,35.0835: 9-10 row blocks E-W at right angles to the N-S quay, end transfer zones; the rest of the OSM area is reclamation" },
      // The south end of the terminal: paved and stacked in the imagery, but outside the clip above,
      // which ends at 35.0716. Esri World Imagery z16 (128.7655-128.7805, 35.0695-35.0835, 2026-12-12
      // read) puts the apron and stacks down to 35.0704: the stacks box runs lon 128.76963-128.77355,
      // lat 35.07182-35.08170 and the paved area below it lon 128.76840-128.77494, lat
      // 35.07042-35.07169, all of it inside the OSM terminal ring w864163962. Same layout and bearing
      // as the row above, so the blocks continue the same grid.
      // The north apron of the same terminal: between the gate road at 35.0799 and the dense stacks at
      // 35.0830 the imagery (Esri z16, 128.7605-128.7755 x 35.0745-35.0925, 2026-12-12) shows short,
      // sparse container rows and a few small buildings, not bare ground. Keeping it in one carefully
      // filled part with the yard above would overstate the density, so it is its own part at a lower
      // fill, same grid.
      { key: "dgt-north", gantryColor: "#e07a30", name: "Dongwon Global Terminal (north apron)", osm: "w864163962",
        clip: [128.7694, 35.0799, 128.7745, 35.0816], layout: "asc", bearing: 90,
        spec: { stackW: 30, pitch: 42, blockLen: 300, fill: 0.35 },
        source: "crop 128.7605-128.7755,35.0745-35.0925 (Esri z16, 2026-12-12): short sparse rows between the gate road and the dense stacks" },
      { key: "dgt-south", gantryColor: "#e07a30", name: "Dongwon Global Terminal (south apron)", osm: "w864163962",
        clip: [128.7694, 35.0703, 128.7745, 35.0716], layout: "asc", bearing: 90,
        spec: { stackW: 30, pitch: 42, blockLen: 300, fill: 0.85 },
        source: "crop 128.7655-128.7805,35.0695-35.0835 (Esri z16, 2026-12-12): apron and stacks continue to 35.0704; 45 % of the paved area is stacked. The operating capture after #731 showed the rows filling only the north half at 0.55, so the fill is 0.85" },
    ],
  },
  "singapore-strait": {
    // Esri crops 103.776,1.2735 and 103.8355,1.2645 read mostly rust, pink-maroon, white and grey boxes.
    carriers: { rust: 14, maroon: 8, grey: 8, reefer: 6 },
    parts: [
      { key: "ppt", gantryColor: "#6e9b72", name: "Pasir Panjang Container Terminal", osm: "r15401088", layout: "rtg", bearing: "quay", fallbackDeg: 120, snapDeg: [120, 28],
        source: "crops 103.762,1.281 / 103.775,1.276 / 103.784,1.267: RTG blocks parallel to the nearest quay (120 deg along the coast, 25-30 deg on the finger wharves and the peninsula)" },
      { key: "brani-w", gantryColor: "#6e9b72", name: "Brani Terminal (west yard)", osm: "w428878457", clip: [103.8240, 1.2550, 103.8300, 1.2650],
        layout: "rtg", bearing: 65, source: "crop 103.834,1.260: west yard blocks at 65 deg" },
      { key: "brani-e", gantryColor: "#6e9b72", name: "Brani Terminal (main yard)", osm: "w428878457", clip: [103.8300, 1.2550, 103.8430, 1.2650],
        layout: "rtg", bearing: 135, source: "crop 103.834,1.260: RTG, blocks 135 deg parallel to the east quay, 80-85% full" },
    ],
  },
  "rotterdam-port": {
    parts: [
      { key: "uct-depot", name: "United Container Terminals (Eemhaven north bank)", osm: "w152378349",
        clip: [4.4125, 51.8857, 4.4180, 51.8878], layout: "stacker", bearing: 175,
        source: "crops 4.415,51.886 and 4.414,51.8835: reach-stacker depot, 2-4 rows, near N-S bars; Waalhaven has no container yard left" },
    ],
  },
  "port-of-los-angeles": {
    parts: [
      { key: "pier400", name: "APM Terminals Pier 400", osm: "r9256990", layout: "straddle", bearing: 160, spec: { fill: 0.62 },
        carriers: { maersk: 25 },
        source: "crop -118.249,33.724: single rows ~4 m apart at 160 deg, chassis fields between" },
      { key: "pier300", name: "Fenix Marine Services Pier 300", osm: "w666016405", layout: "rtg", bearing: 77, spec: { fill: 0.62 },
        carriers: { cma: 15 }, source: "crop -118.254,33.737: RTG and top handlers, blocks parallel to the south quay" },
      { key: "yusen", name: "Yusen Terminals", osm: "r14285489", layout: "stacker", bearing: 44, spec: { rows: 4, stackW: 10, pitch: 22, fill: 0.55 },
        carriers: { one: 20 }, source: "crop -118.260,33.754: short 1-4 row blocks parallel to the 44 deg quay, top handlers" },
      { key: "china-shipping", name: "China Shipping (West Basin)", osm: "w667263478", clip: [-118.2825, 33.7490, -118.2720, 33.7570],
        layout: "rtg", bearing: 155, spec: { fill: 0.65 }, carriers: { cosco: 25 },
        source: "crop -118.282,33.753: RTG blocks 155-160 deg in the east half next to the quay" },
      { key: "yang-ming", name: "Yang Ming Terminal", osm: "w667288015", layout: "rtg", bearing: 65, spec: { fill: 0.35 },
        carriers: { yangming: 25 }, source: "overview crop: sparse container rows parallel to the south quay (about 35%)" },
      { key: "trapac-asc", gantryColor: "#ebe9e3", name: "TraPac (automated yard)", osm: "w667288516", clip: [-118.2810, 33.7550, -118.2640, 33.7637],
        layout: "asc", bearing: 17, carriers: { one: 15 },
        source: "crop -118.272,33.763: 9-10 row blocks with end transfer zones, gantries on the blocks, no truck lanes" },
      { key: "trapac-n", name: "TraPac (north yard)", osm: "w667288516", clip: [-118.2810, 33.7637, -118.2640, 33.7710],
        layout: "rtg", bearing: 102, spec: { fill: 0.6 }, carriers: { one: 15 },
        source: "crop -118.272,33.763: upper yard lanes at 100-105 deg" },
      { key: "pier-t", name: "Pier T (TTI)", osm: "r14285492", layout: "rtg", bearing: 70, spec: { rows: 8, stackW: 22, pitch: 38, blockLen: 320 },
        source: "crop -118.236,33.7565: blocks 20-28 m wide parallel to the 68 deg quay, 70-80% full" },
      { key: "lbct", gantryColor: "#ebe9e3", name: "Long Beach Container Terminal (Middle Harbor)", osm: null, clip: [-118.2140, 33.7586, -118.2090, 33.7654],
        layout: "asc", bearing: 90, source: "crop -118.212,33.7625 (OSM has no terminal area): automated blocks at right angles to the N-S slip, end transfer zones" },
      { key: "pier-g", name: "Pier G (ITS)", osm: null, clip: [-118.2037, 33.7450, -118.1975, 33.7520],
        layout: "rtg", bearing: 90, spec: { fill: 0.3 }, source: "crop -118.205,33.7485: E-W blocks, 25-30% full, chassis mixed" },
      { key: "pier-j", name: "Pier J", osm: null, clip: [-118.1946, 33.7337, -118.1862, 33.7361],
        layout: "straddle", bearing: 0, spec: { blockLen: 25, aisle: 25, bay: 12.4, fill: 0.4, minBays: 1, apron: 40 },
        source: "crop -118.193,33.7355: short N-S straddle rows, 1-2 boxes deep, about 35% full" },
    ],
  },
  "panama-canal": {
    parts: [
      { key: "balboa", gantryColor: "#e8e6df", name: "Port of Balboa", osm: "w330811048", clip: [-79.5710, 8.9540, -79.5551, 8.9640],
        layout: "rtg", bearing: "quay", fallbackDeg: 140, snapDeg: [140, 39],
        source: "crops -79.565,8.958 and -79.563,8.9525: RTG blocks parallel to the 140 deg main quay and to the 38-40 deg south quay; drydock, cruise pier and sheds south of 8.954 left out" },
    ],
  },
  "hamburg-port": {
    carriers: { hapag: 10, cosco: 2 },
    parts: [
      { key: "ctb", name: "Container Terminal Burchardkai (HHLA)", osm: "r15625871", layout: "asc", bearing: 35,
        spec: { stackW: 24, pitch: 37, aisle: 46 },
        source: "crop 9.920,53.533: long blocks at 35 deg, right angles to the 125 deg quay, end transfer zones; crane rail lane between blocks kept open (12 m)" },
      { key: "ctt", name: "Container Terminal Tollerort (HHLA)", osm: "w131265593", layout: "straddle", bearing: 75, carriers: { cosco: 15 },
        spec: { stackW: 20, pitch: 30, blockLen: 130, aisle: 26 },
        source: "crop 9.947,53.532: straddle-carrier fields, main fields at 75-80 deg, driving lanes between fields" },
      { key: "cta", name: "Container Terminal Altenwerder (HHLA)", osm: "r8448069", clip: [9.9305, 53.4970, 9.9362, 53.5110],
        layout: "asc", bearing: 89, spec: { stackW: 27, pitch: 36, blockLen: 270 }, carriers: { hapag: 10 },
        source: "crop 9.930,53.503: ~22 E-W ASC blocks, 9-10 rows, right angles to the N-S quay; rail yard west of 9.9305 left out" },
      { key: "eurogate", name: "Eurogate Container Terminal Hamburg", osm: "r9203441", layout: "straddle", bearing: 35,
        spec: { stackW: 20, pitch: 30, blockLen: 130, aisle: 26 },
        source: "crop 9.905,53.528: straddle-carrier fields at 35 deg, right angles to the 124 deg quay, driving lanes between fields" },
    ],
  },
  "hong-kong-port": {
    carriers: { cosco: 6, evergreen: 2 },
    parts: [
      { key: "kwai-chung-w", gantryColor: "#c4473a", name: "Kwai Chung terminals (west lanes)", osm: "r10507292#0", clip: [114.1100, 22.3150, 114.1320, 22.3400],
        layout: "rtg", bearing: 76, spec: { blockLen: 280 },
        source: "crops 114.128,22.335 and 114.127,22.3255: RTG, 6 rows, blocks 72-78 deg" },
      { key: "kwai-chung-e", gantryColor: "#c4473a", name: "Kwai Chung terminals (east lanes)", osm: "r10507292#0", clip: [114.1320, 22.3150, 114.1400, 22.3400],
        layout: "rtg", bearing: 167, spec: { blockLen: 160 },
        source: "crop 114.128,22.335: separate yard at the east edge, blocks 165-170 deg" },
      { key: "ct9", gantryColor: "#c4473a", name: "Container Terminal 9 (Tsing Yi)", osm: "r10507292#1", layout: "rtg", bearing: 165, spec: { blockLen: 170 },
        source: "crop 114.113,22.336: RTG, 6 rows + truck lane, parallel to the 164 deg quay, cross roads every 150-200 m" },
    ],
  },
};

/** The OSM ring of a part (lon, lat), or the clip box when OSM has none. */
export function yardPartRings(part: YardPartDef): [number, number][][] {
  const rings: [number, number][][] = [];
  if (part.osm) {
    const ring = YARD_RINGS[part.osm];
    if (!ring) throw new Error(`yard ring ${part.osm} missing`);
    rings.push(ring);
  }
  if (part.clip) {
    const [a, b, c, d] = part.clip;
    rings.push([[a, b], [c, b], [c, d], [a, d], [a, b]]);
  }
  return rings;
}

/** Weighted box colours of a part: defaults plus the scene and terminal home lines. */
export function yardPartMix(scene: SceneYards, part: YardPartDef): CarrierShare[] {
  const w: Record<string, number> = { ...DEFAULT_CARRIER_WEIGHTS };
  for (const add of [scene.carriers, part.carriers]) {
    for (const [k, v] of Object.entries(add ?? {})) w[k] = (w[k] ?? 0) + (v ?? 0);
  }
  return (Object.keys(CARRIER_HEX) as CarrierKey[]).map((k) => ({
    hex: CARRIER_HEX[k],
    weight: w[k] ?? 0,
    reefer: k === "reefer" || undefined,
  }));
}
