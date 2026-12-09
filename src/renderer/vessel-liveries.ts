/**
 * Ship type and operator paint, from what AIS gives us: ship type, name and dimensions.
 *
 * Hull classes pick a baked Blender model (tools/models/ships.py). Operator liveries come from
 * Wikimedia Commons photographs; sources and the readings behind every colour are listed in
 * docs/fidelity/vessel-liveries.md. A colour the photographs did not show is left out, and the
 * ship keeps the generic paint for that part.
 */
import type { ShipCategory } from "../types/diorama";

export type HullClass =
  | "container-large"
  | "container-feeder"
  | "bulk"
  | "general-cargo"
  | "tanker"
  | "roro"
  | "pctc"
  | "ferry"
  | "cruise"
  | "tug"
  | "barge"
  | "fishing"
  | "small";

/** Baked model per hull class (`public/models/<name>.ldm`). */
export const HULL_MODEL: Record<HullClass, string> = {
  "container-large": "ship-container-large",
  "container-feeder": "ship-container-feeder",
  bulk: "ship-bulk",
  "general-cargo": "ship-general-cargo",
  tanker: "ship-tanker",
  roro: "ship-roro",
  pctc: "ship-pctc",
  ferry: "ship-ferry",
  cruise: "ship-cruise",
  tug: "ship-tug",
  barge: "ship-barge",
  fishing: "ship-fishing",
  small: "ship-small",
};

export interface Livery {
  id: string;
  /** Hull above the boot top. */
  hull?: string;
  /** Boot top / antifouling band at the waterline. */
  boot?: string;
  /** Accommodation and bridge. */
  house?: string;
  funnel?: string;
  funnelTop?: string;
  /** Funnel marks baked into the models: seven-pointed star, logo disc, band near the top. */
  star?: string;
  disc?: string;
  band?: string;
  /** Operator's own box colours (a ship also carries other lines' boxes). */
  containers?: readonly string[];
  /** Hull classes this livery belongs to. */
  classes: readonly HullClass[];
  /** Baked model to use instead of the hull class's own (a fleet with its own ship type). */
  model?: string;
}

const BOX_SHIPS: readonly HullClass[] = ["container-large", "container-feeder", "general-cargo", "bulk"];

/** Operators by name pattern, most specific first. Colours: docs/fidelity/vessel-liveries.md. */
export const OPERATOR_LIVERIES: ReadonlyArray<{ match: RegExp; livery: Livery }> = [
  {
    match: /M(?:AE|Æ)RSK\b/,
    livery: {
      id: "maersk",
      hull: "#4db0dd",
      boot: "#b4483a",
      house: "#ded3ac",
      funnel: "#3fa6da",
      star: "#ffffff",
      containers: ["#e6e8ea", "#d9dcdf"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^MSC\b/,
    livery: {
      id: "msc",
      hull: "#1b2236",
      boot: "#a8432e",
      house: "#e6cc6a",
      funnel: "#e6cc6a",
      disc: "#1a1a1a",
      containers: ["#d2ae4c", "#c6a243"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^EVER\s/,
    livery: {
      id: "evergreen",
      hull: "#1f5045",
      boot: "#c8432f",
      house: "#f0f0f0",
      funnel: "#e8e8e4",
      funnelTop: "#1a1a1a",
      disc: "#2e8b57",
      containers: ["#2e9a4c", "#3f8f5f"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^(?:COSCO|CSCL)\b/,
    livery: {
      id: "cosco",
      hull: "#2456a8",
      boot: "#a03a2e",
      house: "#f2f2f2",
      funnel: "#2478be",
      funnelTop: "#2e3236",
      disc: "#ffffff",
      containers: ["#2f5da8", "#b4bac0"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^CMA CGM\b/,
    livery: {
      id: "cma-cgm",
      hull: "#1e3a8a",
      boot: "#c8322b",
      house: "#f0f0f0",
      funnel: "#e6e8ea",
      funnelTop: "#1f2a4a",
      disc: "#2b3466",
      containers: ["#2b4c8c"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^ONE\s/,
    livery: {
      id: "one",
      // ONE's magenta is deep, not near-neon: at #c81e7e the Kwai Tsing close review saw "quite a lot of
      // saturated magenta/purple... a real yard has more muted tones".
      hull: "#a32268",
      boot: "#5a2a2e",
      house: "#f0f0f0",
      funnel: "#a82663",
      funnelTop: "#1a1a1a",
      containers: ["#a53072", "#8d2a60"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^(?:HMM|HYUNDAI)\b/,
    livery: {
      id: "hmm",
      hull: "#1f3f7f",
      boot: "#8e4a45",
      house: "#d8cdb0",
      funnel: "#c8b38c",
      funnelTop: "#c8b38c",
      disc: "#2b5ba6",
      band: "#c8323c",
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^HAPAG/,
    livery: {
      id: "hapag-lloyd",
      hull: "#2b323c",
      boot: "#a3232e",
      house: "#f2f2f2",
      funnel: "#f08a1e",
      funnelTop: "#2a2a2a",
      disc: "#1f3c88",
      containers: ["#e8762b", "#e2732e"],
      classes: BOX_SHIPS,
    },
  },
  {
    // Hapag-Lloyd names its big ships "<city> Express" (Berlin Express in the Commons photos).
    match: /^[A-Z]+ EXPRESS$/,
    livery: {
      id: "hapag-lloyd",
      hull: "#2b323c",
      boot: "#a3232e",
      house: "#f2f2f2",
      funnel: "#f08a1e",
      funnelTop: "#2a2a2a",
      disc: "#1f3c88",
      containers: ["#e8762b", "#e2732e"],
      classes: ["container-large"],
    },
  },
  {
    match: /^(?:YM|YANG MING)\s/,
    livery: {
      id: "yang-ming",
      hull: "#1e2633",
      boot: "#7a3324",
      house: "#f0f0ee",
      containers: ["#9c9a92"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^ZIM\b/,
    livery: {
      id: "zim",
      hull: "#2b4fa6",
      boot: "#c55a3c",
      house: "#f2f2f2",
      funnel: "#f2f2f0",
      funnelTop: "#2b2b2b",
      band: "#1f2d5c",
      containers: ["#7a3b2e", "#8e3a34"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^SITC\b/,
    livery: {
      id: "sitc",
      hull: "#3e82b8",
      boot: "#8e2f2a",
      house: "#e8e8e6",
      funnel: "#3a78b0",
      containers: ["#3b7db4", "#7a2e2a", "#e6e6e2"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /^KMTC\b/,
    livery: { id: "kmtc", hull: "#1a1a1d", boot: "#a8433a", containers: ["#2a5aa8"], classes: BOX_SHIPS },
  },
  {
    match: /^OOCL\b/,
    livery: {
      id: "oocl",
      hull: "#d9dde0",
      boot: "#b83a32",
      house: "#f0f0f0",
      funnel: "#d8c27e",
      containers: ["#e2e1d3"],
      classes: BOX_SHIPS,
    },
  },
  {
    match: /SEAWAYS$/,
    livery: { id: "dfds", hull: "#1c2f5e", house: "#f4f5f6", funnel: "#1c2f5e", disc: "#ffffff", classes: ["roro", "ferry"] },
  },
  {
    match: /^CARNIVAL\b/,
    livery: { id: "carnival", hull: "#f4f5f7", house: "#f4f5f7", funnel: "#c8102e", disc: "#1e3a8a", classes: ["cruise", "ferry"] },
  },
  {
    // Star Ferry (Hong Kong): dark green hull, white two-deck superstructure, near-black boot top.
    // Fleet names from the zh.wikipedia 天星小輪 fleet list; photo reading in docs/fidelity/hong-kong-port.md.
    match: /^(?:MORNING|NIGHT|TWINKLING|GOLDEN|WORLD|MERIDIAN|SOLAR|SHINING|DAY|SILVER|NORTHERN|CELESTIAL) STAR$/,
    livery: { id: "star-ferry", hull: "#1f4a36", boot: "#111614", house: "#f2f2ee", funnel: "#f2f2ee", classes: ["ferry", "small"] },
  },
  {
    match: /^AIDA/,
    livery: { id: "aida", hull: "#f3f4f1", house: "#f5f5f3", funnel: "#f5f5f3", disc: "#2f6fc4", classes: ["cruise", "ferry"] },
  },
];

/**
 * Fleets matched by MMSI, where the ship names are too common to match by name. Sydney Ferries: the
 * Freshwater class (Manly ferries, MMSI from each ship's English Wikipedia infobox) and the First Fleet
 * class (MMSI table in English Wikipedia, First Fleet-class ferry). Green hull, cream superstructure and
 * funnel with a dark top, read from Commons photographs (docs/fidelity/vessel-liveries.md). Both classes
 * are double-ended, so they use the double-ended ferry model.
 */
export const FLEET_LIVERIES: ReadonlyArray<{ mmsi: readonly number[]; livery: Livery }> = [
  {
    mmsi: [
      503603000, 503605000, 503604000, 503607000, // Freshwater, Queenscliff, Narrabeen, Collaroy
      503344800, 503345700, 503344900, 503345100, 503345200, 503345300, 503345400, 503345500, 503345600, // First Fleet
    ],
    livery: {
      id: "sydney-ferries",
      hull: "#1e6b35",
      boot: "#1e6b35",
      house: "#ede3be",
      funnel: "#ede3be",
      funnelTop: "#1a1a1a",
      classes: ["ferry", "small", "cruise", "roro"],
      model: "ship-ferry-double",
    },
  },
];

const normName = (name: string | undefined): string => (name ?? "").toUpperCase().replace(/\s+/g, " ").trim();

/** Operator livery for a ship name and hull class, or null for generic paint. */
/**
 * Line codes in the terminals' official berth schedules, where the ship's name does not carry
 * the operator. Only codes confirmed by a ship in the schedule are listed: BPT and Hutchison
 * Busan list KMTC NAGOYA under KMD (tests/fixtures/berths-north).
 */
const CARRIER_CODES: Record<string, string> = { KMD: "kmtc" };

/** Operator livery for a ship name (or a berth-schedule line code, or its MMSI) and hull class, or null. */
export function operatorLivery(name: string | undefined, cls: HullClass, carrier?: string, mmsi?: number): Livery | null {
  if (mmsi) {
    const fleet = FLEET_LIVERIES.find((f) => f.mmsi.includes(mmsi) && f.livery.classes.includes(cls));
    if (fleet) return fleet.livery;
  }
  const n = normName(name);
  for (const { match, livery } of OPERATOR_LIVERIES) {
    if (n && match.test(n) && livery.classes.includes(cls)) return livery;
  }
  const code = CARRIER_CODES[(carrier ?? "").trim().toUpperCase()];
  if (code) {
    const hit = OPERATOR_LIVERIES.find((l) => l.livery.id === code && l.livery.classes.includes(cls));
    if (hit) return hit.livery;
  }
  return null;
}

/** Container lines whose ships carry boxes: a cargo ship of theirs is a container ship. */
const CONTAINER_LINE = /M(?:AE|Æ)RSK\b|^MSC\b|^EVER\s|^(?:COSCO|CSCL)\b|^CMA CGM\b|^ONE\s|^(?:HMM|HYUNDAI)\b|^HAPAG|^(?:YM|YANG MING)\s|^ZIM\b|^SITC\b|^KMTC\b|^OOCL\b|^APL\b|^WAN HAI\b|^TS\s|^PIL\b|^KOTA\s|^X-PRESS\b|^HEUNG-A\b|^PANCON\b|^SINOKOR\b|^CNC\b/;
const RORO = /SEAWAYS$|\bRO-?RO\b|^STENA\b|^FINN|^GRANDE\s|^EUROCARGO\b/;
const PCTC = /HIGHWAY\b|\bLEADER\b|\bACE$|^HOEGH\b|^HÖEGH\b|^GLOVIS\b|\bWALLENIUS\b|^MORNING\s|\bAUTO\b|^GRAND\s/;
const BULK = /BULK|\bORE\b|\bCOAL\b|\bGRAIN\b|CEMENT/;
const BARGE = /\bBARGE\b|\bBAK\b|\bDUWBAK\b/;
const CRUISE = /PRINCESS$|^CARNIVAL\b|^AIDA|^CELEBRITY\b|^COSTA\b|^NORWEGIAN\b|^QUEEN\s|OF THE SEAS$|^SEABOURN\b|^VIKING\b|^MEIN SCHIFF\b|^MSC\s/;

/**
 * Hull class from AIS category, name and size. Container lines and name patterns first, then
 * shape: long narrow low cargo hulls are inland barges, big passenger ships are cruise ships.
 * The last resort for a mid-size cargo ship is a stable per-ship choice between bulk carrier
 * and feeder (AIS does not say which).
 */
export function classifyHull(
  cat: ShipCategory,
  name: string | undefined,
  length: number,
  beam: number,
  seed: number,
  /** Known container ship (a call in a container terminal's berth schedule). */
  container = false
): HullClass {
  const n = normName(name);
  if (container && (cat === "cargo" || cat === "other") && length >= 60) {
    return length >= 230 ? "container-large" : length >= 90 ? "container-feeder" : "general-cargo";
  }
  const slender = beam > 0 ? length / beam : 6;
  switch (cat) {
    case "cargo":
    case "other": {
      if (cat === "other" && length < 60) return "small";
      if (BARGE.test(n) || (beam <= 12 && length >= 50 && slender >= 7.5)) return "barge";
      if (RORO.test(n)) return "roro";
      if (PCTC.test(n) && length >= 140) return "pctc";
      if (CONTAINER_LINE.test(n) || /^[A-Z]+ EXPRESS$/.test(n) && length >= 250) {
        return length >= 230 ? "container-large" : length >= 90 ? "container-feeder" : "general-cargo";
      }
      if (BULK.test(n)) return length >= 120 ? "bulk" : "general-cargo";
      if (length >= 230) return "container-large";
      if (length >= 120) return seed % 3 === 0 ? "bulk" : "container-feeder";
      return "general-cargo";
    }
    case "tanker":
      return beam <= 12 && length >= 50 && slender >= 7.5 ? "barge" : "tanker";
    case "passenger":
      if (RORO.test(n) && length >= 100) return "roro";
      if (length >= 200 || (CRUISE.test(n) && length >= 120)) return "cruise";
      return length >= 45 ? "ferry" : "small";
    case "tug":
      return length >= 60 ? "general-cargo" : "tug";
    case "fishing":
      return "fishing";
    default:
      return "small";
  }
}

/** Funnel marks default to the funnel colour, so a generic funnel shows no logo. */
export function withFunnelMarks(colors: Record<string, string>, livery?: Livery | null): Record<string, string> {
  const funnel = colors.funnel ?? "#1f3a6e";
  colors.star = livery?.star ?? funnel;
  colors.disc = livery?.disc ?? funnel;
  // A model may already use the band slot elsewhere (the ro-ro hull strake sets it first).
  colors.band = livery?.band ?? colors.band ?? funnel;
  return colors;
}

/** Paint an operator livery over generic colours; boxes keep a mix of other lines. */
export function applyLivery(colors: Record<string, string>, livery: Livery, seed: number, generic: readonly string[]): Record<string, string> {
  if (livery.hull) colors.hull = livery.hull;
  if (livery.boot) colors.boot = livery.boot;
  if (livery.house) colors.house = livery.house;
  if (livery.funnel) colors.funnel = livery.funnel;
  if (livery.funnelTop) colors.funnelTop = livery.funnelTop;
  const own = livery.containers ?? [];
  for (let i = 0; i < 6; i++) {
    // Four of six box colours are the line's own; the rest come from other lines.
    if (own.length && i < 4) colors[`c${i}`] = own[i % own.length];
    else colors[`c${i}`] = generic[(seed + i * 3) % generic.length];
  }
  return withFunnelMarks(colors, livery);
}
