import type { LiveSceneId } from "../types/diorama";

/**
 * Container terminals and quay-crane paint schemes per maritime scene.
 *
 * Terminal rings are simplified convex hulls of the OpenStreetMap terminal areas (ODbL) named in
 * `osm`, or small boxes around a terminal's quay when OSM has no terminal area (marked
 * `osm: null`, see docs/fidelity/maritime-cranes.md). A crane inside a ring takes its size and
 * livery; untagged or portal-tagged OSM cranes only become ship-to-shore cranes inside a ring.
 *
 * Liveries are only set where a photo or operator source backs them. Everything else keeps the
 * theme's default crane colour.
 */

export type StsSize = "large" | "medium";

export interface CraneLivery {
  key: string;
  legs: string;
  boom: string;
  frame: string;
  /** Warning band on the upper A-frame. */
  stripe: string;
  house: string;
  source: string;
}

export interface CraneTerminal {
  key: string;
  name: string;
  /** OSM element of the terminal area, or null for a hand-drawn quay box. */
  osm: string | null;
  ring: readonly [number, number][];
  size: StsSize;
  livery?: CraneLivery;
}

/** A quay whose container cranes are no longer working (and mostly gone), with the evidence. */
export interface RetiredQuay {
  name: string;
  /** Mapped cranes inside this ring are not drawn. Imagery-confirmed survivors go in extraCranes. */
  ring: readonly [number, number][];
  source: string;
}

export interface SceneCranePolicy {
  /** False where the scene has no working container quay: no ship-to-shore cranes at all. */
  sts: boolean;
  /** Size of ship-to-shore cranes outside every listed terminal. */
  defaultSize: StsSize;
  terminals: readonly CraneTerminal[];
  /** Paint of heritage (museum, monument) cranes, when a photo shows it. */
  heritageLivery?: CraneLivery;
  retiredQuays?: readonly RetiredQuay[];
}

const BUSAN_RED_WHITE: CraneLivery = {
  key: "bpt-red",
  legs: "#c63b33",
  boom: "#c63b33",
  frame: "#c63b33",
  stripe: "#f1efe9",
  house: "#f1efe9",
  source: "Sinseondae photo 2018 (red frame, white details), Busan Port Authority terminal pages",
};

const BUSAN_BLUE_RED: CraneLivery = {
  key: "bpt-blue",
  legs: "#2f5d9e",
  boom: "#2f5d9e",
  frame: "#c8403a",
  stripe: "#f1efe9",
  house: "#f1efe9",
  source: "Busan Harbor Bridge terminal photo 2018 (blue legs, red-white striped top)",
};

const PNIT: CraneLivery = {
  key: "pnit",
  legs: "#eeede8",
  boom: "#eeede8",
  frame: "#c8372f",
  stripe: "#eeede8",
  house: "#c8372f",
  source: "PNIT terminal photos (white structure, red top)",
};

const PNC: CraneLivery = {
  key: "pnc",
  legs: "#eeede8",
  boom: "#eeede8",
  frame: "#8ec3e6",
  stripe: "#eeede8",
  house: "#8ec3e6",
  source: "PNC terminal photos (white structure, light blue top)",
};

const HPNT: CraneLivery = {
  key: "hpnt",
  legs: "#e07a2e",
  boom: "#e07a2e",
  frame: "#e07a2e",
  stripe: "#f1efe9",
  house: "#f1efe9",
  source: "Esri World Imagery 128.8197-128.8345, 35.069: orange quay cranes east of the BNCT boundary (2026-12-07 crops)",
};

const BNCT: CraneLivery = {
  key: "bnct",
  legs: "#2f64a8",
  boom: "#2f64a8",
  frame: "#2f64a8",
  stripe: "#f1efe9",
  house: "#f1efe9",
  source: "Esri World Imagery 128.8066-128.8197, 35.068: ten blue quay cranes with white machinery houses (2026-12-07 crops)",
};

const HJNC: CraneLivery = {
  key: "hjnc",
  legs: "#7d97ad",
  boom: "#7d97ad",
  frame: "#7d97ad",
  stripe: "#f1f3f3",
  house: "#f1f3f3",
  // The sunlit girders read #A0B8C8 (east crop) and #7890A5 (west crop); the darker reading keeps
  // HJNC's steel blue apart from PNC's white legs on screen.
  source: "Esri World Imagery 128.8195-128.8290, 35.0765-35.0800 (0.3 m/px, 2026-12-07): eleven steel-blue quay cranes with white machinery houses",
};

const DGT: CraneLivery = {
  key: "dgt",
  legs: "#405d97",
  boom: "#405d97",
  frame: "#405d97",
  stripe: "#f5f7f7",
  house: "#f5f7f7",
  source: "Esri World Imagery 128.7725-128.7770, 35.0700-35.0740 (0.3 m/px, 2026-12-07): royal-blue quay cranes with white machinery houses",
};

const BCT: CraneLivery = {
  key: "bct",
  legs: "#e4e3da",
  boom: "#e4e3da",
  frame: "#9a4a3e",
  stripe: "#9a4a3e",
  house: "#f6f6f2",
  source: "Esri World Imagery 128.7930-128.7995, 35.0630-35.0670 (0.3 m/px, hazy, 2026-12-07): seven off-white quay cranes with white houses and rust-red upper members (medium confidence)",
};

// The boom orange is knocked back ~20% in saturation. After the yard palette was desaturated (#363),
// the review of Hamburg measured the cranes as the loudest thing left: "the orange crane booms are
// now the most saturated thing in the left half and draw the eye first... knock crane orange back by
// about 15-25% saturation or darken it". The hue and the blue-vs-orange split from the reference
// photos are unchanged; only the chroma comes down so the cranes stop out-ranking the vessels.
const HHLA: CraneLivery = {
  key: "hhla",
  legs: "#345d93",
  boom: "#c57a45",
  frame: "#345d93",
  stripe: "#c57a45",
  house: "#e9e9e4",
  source: "Wikimedia Commons Port_of_Hamburg (Burchardkai: blue legs, orange boom), chroma reduced ~20% per #365 review",
};

const EUROGATE: CraneLivery = {
  key: "eurogate",
  legs: "#c07b48",
  boom: "#c07b48",
  frame: "#c07b48",
  stripe: "#f2f0ea",
  house: "#f2f0ea",
  source: "Wikimedia Commons Port_of_Hamburg (Eurogate cranes, orange), chroma reduced ~20% per #365 review",
};

const PSA: CraneLivery = {
  key: "psa",
  legs: "#4f7e5c",
  boom: "#5a8862",
  frame: "#4f7e5c",
  stripe: "#e6e6e2",
  house: "#e6e6e2",
  source:
    "Wikimedia Commons Keppel_Container_Terminal.jpg (2023-01-16), Singapore_Keppel_Terminal.jpg (2025-05-17), " +
    "Pasir_Panjang_Container_Terminal_20251015_145513.jpg (2025-10-15): green legs and boom, white machinery house",
};

const HAMBURG_HERITAGE: CraneLivery = {
  key: "hh-heritage",
  legs: "#e8e6df",
  boom: "#e8e6df",
  frame: "#e8e6df",
  stripe: "#e8e6df",
  house: "#e8e6df",
  source: "Wikimedia Commons Elbphilharmonie (white historic cranes on Kaiserhöft/Sandtorkai)",
};

const YANGSHAN_P4: CraneLivery = {
  key: "ys-p4",
  legs: "#c23d33",
  boom: "#c23d33",
  frame: "#c23d33",
  stripe: "#efeee9",
  house: "#efeee9",
  source: "Esri World Imagery, Yangshan Phase IV quay (red frames, white machinery houses)",
};

// Kwai Tsing (Hong Kong). OSM maps no quay crane here; the crane rows and their colours were read
// from Esri World Imagery strips along each quay (2026-12-07): docs/fidelity/hong-kong-port.md.
// Imagery is darker than paint, so the red group takes the photo hex (imagery median #8a5453
// against #c23a4e in the Commons aerial photo); the blue group is its imagery median #364850
// brightened by the same ratio.
const HK_RED: CraneLivery = {
  key: "hk-red",
  legs: "#c23a4e",
  boom: "#c23a4e",
  frame: "#c23a4e",
  stripe: "#efeee9",
  house: "#efeee9",
  source: "Commons Kwai Tsing aerial photo (crimson frames, white houses); Esri imagery, CT9 quay",
};

const HK_DARK: CraneLivery = {
  key: "hk-dark",
  legs: "#3a4046",
  boom: "#3a4046",
  frame: "#3a4046",
  stripe: "#e9e9e4",
  house: "#e9e9e4",
  source: "Commons Kwai Tsing aerial photo (charcoal frames, white trolley and cabin); Esri imagery median #3d3f42",
};

const HK_LIGHT: CraneLivery = {
  key: "hk-light",
  legs: "#e2ddd3",
  boom: "#e2ddd3",
  frame: "#e2ddd3",
  stripe: "#e2ddd3",
  house: "#e2ddd3",
  source: "Esri imagery median #e2ddd3 (light grey/white cranes, Kwai Chung west quay and basin head)",
};

const HK_BLUE: CraneLivery = {
  key: "hk-blue",
  legs: "#4c6570",
  boom: "#4c6570",
  frame: "#4c6570",
  stripe: "#e9e9e4",
  house: "#e9e9e4",
  source: "Esri imagery median #364850 (blue-grey cranes, Kwai Chung west quay north), brightened as above",
};

export const CRANE_POLICIES: Partial<Record<LiveSceneId, SceneCranePolicy>> = {
  "shanghai-yangshan": {
    sts: true,
    defaultSize: "large",
    terminals: [
      {
        key: "yangshan-p4",
        name: "Yangshan Phase IV automated terminal",
        // Quay box around the imagery-read quay edge (122.0100,30.6559)-(122.0336,30.6502).
        osm: null,
        ring: [[122.0085, 30.6548], [122.0340, 30.6487], [122.0352, 30.6522], [122.0097, 30.6582]],
        size: "large",
        livery: YANGSHAN_P4,
      },
      {
        key: "yangshan-p123",
        name: "Yangshan Phase I-III quay",
        // The scene's crane survey holds 217 crane nodes and NONE of them falls inside the Phase IV
        // ring above; every one sits in lon 122.0432-122.0888, lat 30.6052-30.6386 with code c. Only
        // Phase IV had a policy entry, so all 217 fell through to the small-harbour default and the
        // review measured "1~3단계 크레인 스케일이 Phase IV보다 작음" (Phase I-III cranes smaller
        // than Phase IV). These are ship-to-shore cranes, so they get the same class as Phase IV.
        // The ring is the measured node extent, padded slightly.
        osm: null,
        ring: [[122.0420, 30.6040], [122.0900, 30.6040], [122.0900, 30.6395], [122.0420, 30.6395]],
        size: "large",
        livery: YANGSHAN_P4,
      },
    ],
  },
  "busan-north-port": {
    sts: true,
    defaultSize: "medium",
    terminals: [
      {
        key: "sinseondae",
        name: "Sinseondae Terminal (BPT)",
        osm: null,
        ring: [[129.0915, 35.0930], [129.0985, 35.0930], [129.0985, 35.1090], [129.0915, 35.1090]],
        size: "medium",
        livery: BUSAN_RED_WHITE,
      },
      {
        key: "gamman",
        name: "Gamman and Sin-Gamman Terminals",
        osm: null,
        ring: [[129.0660, 35.1010], [129.0915, 35.1010], [129.0915, 35.1100], [129.0660, 35.1100]],
        size: "medium",
        livery: BUSAN_BLUE_RED,
      },
    ],
  },
  "busan-new-port": {
    sts: true,
    defaultSize: "large",
    terminals: [
      {
        key: "pnit",
        name: "PNIT (Terminal 1)",
        osm: null,
        ring: [[128.7835, 35.0740], [128.7975, 35.0740], [128.7975, 35.0830], [128.7835, 35.0830]],
        size: "large",
        livery: PNIT,
      },
      {
        key: "pnc",
        name: "PNC (Terminal 2)",
        osm: null,
        ring: [[128.7975, 35.0740], [128.8195, 35.0740], [128.8195, 35.0830], [128.7975, 35.0830]],
        size: "large",
        livery: PNC,
      },
      {
        key: "hjnc",
        name: "HJNC (Terminal 3)",
        // Quay box from the imagery: pale blue cranes east of PNC's last crane (128.8173) on the north quay.
        osm: null,
        ring: [[128.8195, 35.0745], [128.8350, 35.0745], [128.8350, 35.0830], [128.8195, 35.0830]],
        size: "large",
        livery: HJNC,
      },
      {
        key: "bct",
        name: "BCT (Terminal 6)",
        // Quay box from the imagery: off-white cranes on the 78.6 deg rail west of BNCT (128.7925-128.8050).
        osm: null,
        ring: [[128.7925, 35.0620], [128.8050, 35.0640], [128.8050, 35.0700], [128.7925, 35.0680]],
        size: "large",
        livery: BCT,
      },
      {
        key: "bnct",
        name: "BNCT (Terminal 5)",
        // Quay box from the imagery: blue cranes from 128.8050 to the colour change at 128.8197.
        osm: null,
        ring: [[128.8050, 35.0640], [128.8197, 35.0665], [128.8197, 35.0715], [128.8050, 35.0700]],
        size: "large",
        livery: BNCT,
      },
      {
        key: "hpnt",
        name: "HPNT (Terminal 4)",
        // Quay box from the imagery: orange cranes east of 128.8197 along the 78.6 deg rail.
        osm: null,
        ring: [[128.8197, 35.0665], [128.8345, 35.0690], [128.8345, 35.0740], [128.8197, 35.0715]],
        size: "large",
        livery: HPNT,
      },
      {
        key: "dgt",
        name: "Dongwon Global Terminal",
        osm: "w864163962",
        ring: [[128.75158, 35.08223], [128.76663, 35.06684], [128.76921, 35.06522], [128.77062, 35.06442], [128.77288, 35.065], [128.77914, 35.0822], [128.77911, 35.08297], [128.76475, 35.0953], [128.75561, 35.09422]],
        size: "large",
        livery: DGT,
      },
    ],
  },
  "hamburg-port": {
    sts: true,
    defaultSize: "large",
    heritageLivery: HAMBURG_HERITAGE,
    terminals: [
      {
        key: "ctb",
        name: "Container Terminal Burchardkai (HHLA)",
        osm: "r15625871",
        ring: [[9.90545, 53.53908], [9.90901, 53.53477], [9.92913, 53.52589], [9.9294, 53.52581], [9.93078, 53.52698], [9.93137, 53.52801], [9.93158, 53.5298], [9.93128, 53.53164], [9.93098, 53.53268], [9.9298, 53.53506], [9.92919, 53.53597], [9.92843, 53.53657], [9.92112, 53.53955], [9.90546, 53.53961]],
        size: "large",
        livery: HHLA,
      },
      {
        key: "ctt",
        name: "Container Terminal Tollerort (HHLA)",
        osm: "w131265593",
        ring: [[9.94094, 53.53898], [9.9419, 53.52758], [9.94327, 53.5266], [9.94506, 53.52617], [9.95295, 53.52823], [9.95356, 53.5284], [9.95038, 53.53493], [9.94722, 53.53885], [9.94635, 53.53888], [9.94392, 53.53897]],
        size: "large",
        livery: HHLA,
      },
      {
        key: "cta",
        name: "Container Terminal Altenwerder (HHLA)",
        osm: "r8448069",
        ring: [[9.92397, 53.50338], [9.924, 53.503], [9.92441, 53.49779], [9.92447, 53.49759], [9.92752, 53.49748], [9.93429, 53.49724], [9.93503, 53.49722], [9.93547, 53.49723], [9.9379, 53.49747], [9.9379, 53.49768], [9.93677, 53.5115], [9.93487, 53.51145], [9.9274, 53.50945], [9.92679, 53.50883]],
        size: "large",
        livery: HHLA,
      },
      {
        key: "eurogate",
        name: "Eurogate Container Terminal Hamburg",
        osm: "r9203441",
        ring: [[9.88817, 53.53428], [9.90646, 53.52699], [9.92152, 53.521], [9.92202, 53.5209], [9.9225, 53.52094], [9.92306, 53.52105], [9.92346, 53.52123], [9.92417, 53.52173], [9.92682, 53.52473], [9.91517, 53.52963], [9.90074, 53.53521], [9.89175, 53.53537], [9.89025, 53.53527], [9.88843, 53.53446]],
        size: "large",
        livery: EUROGATE,
      },
    ],
  },
  "singapore-strait": {
    sts: true,
    defaultSize: "large",
    retiredQuays: [
      {
        name: "Keppel Terminal, mainland west and north quays",
        // South of the mainland Keppel quay line, north of Brani's north and west quays.
        ring: [[103.8250, 1.2641], [103.8300, 1.2652], [103.8390, 1.2660], [103.8392, 1.2700], [103.8250, 1.2700]],
        source:
          "Commons Singapore_Keppel_Terminal.jpg (2025-05-17): grass in the empty yard slots, RTGs parked in a row, " +
          "the remaining quay cranes idle with booms raised; Keppel_Container_Terminal.jpg (2023-01-16) still shows a dense " +
          "crane row. Esri imagery (undated) 103.825-103.839: no ship-to-shore crane on the west quay, one on the north " +
          "quay beside a bulk carrier. docs/fidelity/singapore-strait.md",
      },
    ],
    terminals: [
      {
        key: "ppt",
        name: "Pasir Panjang Container Terminal (PSA)",
        osm: "r15401088",
        ring: [[103.75015, 1.28048], [103.77853, 1.25918], [103.78547, 1.255], [103.79534, 1.27164], [103.79311, 1.27408], [103.77326, 1.28679], [103.76355, 1.29266], [103.76025, 1.2914], [103.75302, 1.28532]],
        size: "large",
        livery: PSA,
      },
      {
        key: "keppel",
        name: "Keppel Terminal (PSA)",
        osm: "w75483216",
        ring: [[103.82391, 1.26306], [103.84593, 1.26157], [103.84674, 1.26236], [103.84612, 1.26722], [103.84255, 1.27085], [103.84105, 1.27222], [103.83988, 1.27233], [103.83908, 1.2723], [103.83285, 1.27145], [103.83209, 1.2713], [103.82891, 1.26907], [103.82856, 1.26871], [103.82428, 1.26389], [103.82407, 1.26364]],
        size: "medium",
        livery: PSA,
      },
      {
        key: "brani",
        name: "Brani Terminal (PSA)",
        osm: "w428878457",
        ring: [[103.82419, 1.2601], [103.82438, 1.25965], [103.82474, 1.25912], [103.82527, 1.2586], [103.82594, 1.2581], [103.8264, 1.25783], [103.82671, 1.2577], [103.82874, 1.25709], [103.83691, 1.25609], [103.84052, 1.25685], [103.84243, 1.25775], [103.84249, 1.2579], [103.83613, 1.26384], [103.83047, 1.26364]],
        size: "medium",
        livery: PSA,
      },
      {
        key: "tanjong-pagar",
        name: "Tanjong Pagar Terminal (PSA)",
        osm: "r18007975",
        ring: [[103.84255, 1.27085], [103.84571, 1.26684], [103.8512, 1.26074], [103.85127, 1.26075], [103.85209, 1.26148], [103.85159, 1.27327], [103.8509, 1.27341], [103.84408, 1.27243], [103.84384, 1.27226]],
        size: "medium",
        livery: PSA,
      },
    ],
  },
  "port-of-los-angeles": {
    sts: true,
    defaultSize: "large",
    terminals: [
      {
        // Long Beach, split by quay row. The scene covers San Pedro Bay and 37 of its 58 mapped
        // cranes are on the Long Beach side, but only the Los Angeles terminals were listed, so
        // `policy.sts` discarded every one as "untagged-outside-terminal" and the review saw "no
        // cranes along Pier T, the Fenix and Everport yards, or TraPac". Each row gets its own tight
        // box rather than one large one: with a single box the cranes are pulled to the nearest edge,
        // which merges rows onto one quay and pushed some out over the water.
        key: "lb-a",
        name: "Long Beach outer quay (Pier T east)",
        osm: null,
        // Tight box on the crane row itself: every sample inside it is land (0/64 wet). A wider box
        // mixed in water, and `planCranes` pulls a crane to the nearest edge, which then pushed it
        // out over the channel.
        ring: [
          [-118.19450, 33.73634],
          [-118.18707, 33.73634],
          [-118.18707, 33.73646],
          [-118.19450, 33.73646],
        ],
        size: "large",
      },
      {
        key: "lb-b",
        name: "Long Beach middle quay (ITS / TTI)",
        osm: null,
        ring: [
          [-118.20219, 33.74041],
          [-118.19691, 33.74041],
          [-118.19691, 33.74053],
          [-118.20219, 33.74053],
        ],
        size: "large",
      },
      {
        key: "pier400",
        name: "APM Terminals Pier 400",
        osm: "r9256990",
        ring: [[-118.26046, 33.7241], [-118.25777, 33.717], [-118.25773, 33.71691], [-118.25765, 33.71686], [-118.25754, 33.71683], [-118.25396, 33.71632], [-118.24751, 33.71842], [-118.23724, 33.72776], [-118.23818, 33.7299], [-118.24027, 33.73324], [-118.2408, 33.73363], [-118.24173, 33.73372], [-118.25822, 33.72892]],
        size: "large",
      },
      {
        key: "pier300",
        name: "Pier 300",
        osm: "w666016405",
        ring: [[-118.2639, 33.74205], [-118.26354, 33.73155], [-118.26044, 33.73121], [-118.24795, 33.73484], [-118.24421, 33.7362], [-118.24412, 33.73643], [-118.2452, 33.73884], [-118.25313, 33.74214], [-118.25562, 33.74307], [-118.26017, 33.7435]],
        size: "large",
      },
      {
        key: "evergreen",
        name: "Evergreen Container Terminal",
        osm: "r14285488",
        ring: [[-118.27475, 33.74068], [-118.27447, 33.73596], [-118.27369, 33.73598], [-118.27179, 33.73711], [-118.26585, 33.74183], [-118.26568, 33.74906], [-118.26579, 33.74919], [-118.26644, 33.74978], [-118.26859, 33.74964], [-118.26999, 33.7486]],
        size: "large",
      },
      {
        key: "yusen",
        name: "Yusen Container Terminal",
        osm: "r14285489",
        ring: [[-118.26859, 33.74964], [-118.26782, 33.74892], [-118.26555, 33.74896], [-118.2653, 33.74897], [-118.25197, 33.7559], [-118.25452, 33.76071], [-118.2578, 33.75954]],
        size: "large",
      },
      {
        key: "china-shipping",
        name: "China Shipping Container Terminal",
        osm: "w667263478",
        ring: [[-118.28984, 33.75475], [-118.28953, 33.75388], [-118.28805, 33.7525], [-118.28749, 33.75221], [-118.28036, 33.74984], [-118.27391, 33.74995], [-118.27319, 33.75044], [-118.27726, 33.75639], [-118.28984, 33.75489]],
        size: "large",
      },
      {
        key: "yang-ming",
        name: "Yang Ming Container Terminal",
        osm: "w667288015",
        ring: [[-118.28953, 33.75556], [-118.28854, 33.75521], [-118.28777, 33.75517], [-118.2838, 33.75615], [-118.27749, 33.7587], [-118.27559, 33.7608], [-118.28003, 33.76921], [-118.28919, 33.75642]],
        size: "large",
      },
      {
        key: "trapac",
        name: "TraPac Container Terminal",
        osm: "w667288516",
        ring: [[-118.27997, 33.76839], [-118.27401, 33.75743], [-118.27215, 33.757], [-118.27175, 33.75719], [-118.26428, 33.76585], [-118.26439, 33.76646], [-118.26504, 33.76754], [-118.26549, 33.76799], [-118.26926, 33.7703], [-118.27047, 33.77054], [-118.27681, 33.77023], [-118.27852, 33.77012], [-118.27915, 33.76997], [-118.28003, 33.76921]],
        size: "large",
      },
      {
        // Three rows of cranes sat OUTSIDE every terminal ring, so `policy.sts` discarded them as
        // "untagged-outside-terminal" and they never drew. Measured from the scene's own crane list:
        // a north band of 10 (lon -118.23680..-118.21788, lat 33.76788..33.76981) and a north-west
        // band of 4 (lon -118.27821..-118.27681, lat 33.76251..33.76493). The terminal's third loose
        // cluster at -118.2695, 33.7299 is a SHIPYARD berth, not a container row - the existing test
        // 'drops the scattered shipyard cranes' pins that it must stay empty, so it gets no ring.
        // Each gets its own tight box on the row, as the Long Beach rows above do, so planCranes does
        // not pull the cranes to a shared edge.
        key: "north-band",
        name: "San Pedro north quay row",
        osm: null,
        ring: [
          [-118.2380, 33.7672],
          [-118.2172, 33.7672],
          [-118.2172, 33.7705],
          [-118.2380, 33.7705],
        ],
        size: "large",
      },
      {
        key: "northwest-band",
        name: "Terminal Island north-west quay row",
        osm: null,
        ring: [
          [-118.2790, 33.7620],
          [-118.2761, 33.7620],
          [-118.2761, 33.7656],
          [-118.2790, 33.7656],
        ],
        size: "large",
      },
    ],
  },
  "panama-canal": {
    sts: true,
    defaultSize: "large",
    terminals: [
      {
        key: "balboa",
        name: "Port of Balboa",
        osm: "w330811048",
        ring: [[-79.57078, 8.9645], [-79.56702, 8.9478], [-79.56677, 8.94783], [-79.56575, 8.94843], [-79.56547, 8.94877], [-79.55512, 8.96227], [-79.56279, 8.96673], [-79.5705, 8.96474]],
        size: "large",
      },
    ],
  },
  // Sydney Harbour's OSM cranes are building-site tower cranes, boat hoists and one portal
  // crane; Glebe Island and White Bay no longer work container ships.
  "sydney-harbour": { sts: false, defaultSize: "medium", terminals: [] },
  "rotterdam-port": { sts: true, defaultSize: "large", terminals: [] },
  // Quay boxes (osm: null) around each imagery-read crane row; the box order decides the corners.
  "hong-kong-port": {
    sts: true,
    defaultSize: "large",
    terminals: [
      {
        key: "kc-nw",
        name: "Kwai Chung west quay, north (blue cranes)",
        osm: null,
        ring: [[114.12176, 22.34085], [114.12263, 22.33828], [114.12383, 22.33863], [114.12296, 22.34121]],
        size: "large",
        livery: HK_BLUE,
      },
      {
        key: "kc-basin-head",
        name: "Kwai Chung basin head (light cranes)",
        osm: null,
        ring: [[114.12810, 22.33950], [114.12892, 22.33706], [114.13013, 22.33741], [114.12930, 22.33986]],
        size: "large",
        livery: HK_LIGHT,
      },
      {
        key: "kc-basin-n",
        name: "Kwai Chung basin, north side (dark cranes)",
        osm: null,
        ring: [[114.12473, 22.33787], [114.12895, 22.33912], [114.12856, 22.34024], [114.12435, 22.33899]],
        size: "large",
        livery: HK_DARK,
      },
      {
        key: "kc-basin-s",
        name: "Kwai Chung basin, south side (dark cranes)",
        osm: null,
        ring: [[114.12943, 22.33768], [114.12442, 22.33622], [114.12480, 22.33510], [114.12980, 22.33656]],
        size: "large",
        livery: HK_DARK,
      },
      {
        key: "kc-west",
        name: "Kwai Chung west quay (light cranes)",
        osm: null,
        ring: [[114.12367, 22.33528], [114.12582, 22.32887], [114.12703, 22.32922], [114.12487, 22.33563]],
        size: "large",
        livery: HK_LIGHT,
      },
      {
        key: "kc-mid",
        name: "Kwai Chung middle quay (dark cranes)",
        osm: null,
        ring: [[114.12773, 22.32801], [114.13387, 22.32980], [114.13349, 22.33092], [114.12735, 22.32913]],
        size: "large",
        livery: HK_DARK,
      },
      {
        key: "kc-south",
        name: "Kwai Chung south quay (dark cranes)",
        osm: null,
        ring: [[114.13519, 22.32821], [114.12363, 22.32482], [114.12401, 22.32370], [114.13557, 22.32709]],
        size: "large",
        livery: HK_DARK,
      },
      {
        key: "ct9-s",
        name: "Container Terminal 9, south face (red cranes)",
        osm: null,
        ring: [[114.11610, 22.32825], [114.11767, 22.33000], [114.11670, 22.33076], [114.11513, 22.32900]],
        size: "large",
        livery: HK_RED,
      },
      {
        key: "ct9",
        name: "Container Terminal 9, east quay (red cranes)",
        osm: null,
        ring: [[114.11808, 22.33188], [114.11528, 22.34014], [114.11408, 22.33979], [114.11688, 22.33153]],
        size: "large",
        livery: HK_RED,
      },
      {
        key: "ct9-n",
        name: "Container Terminal 9, east quay north end (dark crane)",
        osm: null,
        ring: [[114.11519, 22.34041], [114.11502, 22.34093], [114.11381, 22.34057], [114.11399, 22.34006]],
        size: "large",
        livery: HK_DARK,
      },
    ],
  },
};

export const DEFAULT_CRANE_POLICY: SceneCranePolicy = { sts: true, defaultSize: "large", terminals: [] };
