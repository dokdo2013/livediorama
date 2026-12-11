/**
 * Baked architectural landmarks that replace one mapped OSM building in an urban or rail scene.
 *
 * Each record names the OSM outline it replaces and the placement of the mesh built by a script in
 * tools/models/ (same local axes as the script's FOOTPRINT constant):
 *   origin = mean of the outline's unique vertices, +X = `axis` in the scene's ground axes
 *   (x east, y south), +Y = left of +X seen from above, z = 0 on the ground.
 * When the mesh replaces an outline, every other mapped building whose centre falls inside that
 * outline (its `building:part` volumes, shops mapped inside a concourse) is hidden as well, so the
 * part extrusions do not poke through the mesh. Evidence for every model is in docs/fidelity/.
 */
import { SEOUL284, SEOUL284_MODEL, isSeoul284Footprint, type LandmarkPlacement } from "./seoul284";

export interface UrbanLandmarkMesh extends LandmarkPlacement {
  /** Model file in public/models (without .ldm). */
  model: string;
  /** Scene id whose map carries the outline. */
  scene: string;
  /** True for the OSM building this mesh replaces. */
  matches: (building: { name?: string; nameKo?: string; relation?: string; part?: boolean }) => boolean;
  /** Inspector line under the building name. */
  detail: [en: string, ko: string];
  /**
   * The roof is glazed ("clear" slots): trains under it stay visible, so their chips are not
   * hidden as if a solid roof covered them.
   */
  seeThrough?: boolean;
  /** Glass glows at night (floodlit heritage building or lit offices). */
  lit?: boolean;
  /**
   * Slot colours to use at night (see `models/sprites` `req.colors`).
   *
   * A model's slots carry the daylight material, and at night only glass and the floodlight term
   * change. A pale material (One Vanderbilt's #e2ddd3 terracotta) therefore stayed dawn-bright and
   * became the brightest non-emissive thing on a night map. Listing the slots that should darken with
   * the city fixes that without touching the day render.
   */
  nightColors?: Readonly<Record<string, string>>;
  /**
   * Shipped mesh size limit in KB. A single tower stays small; a 300 m station building whose facade
   * is the point of the mesh (Zurich HB, Tokyo Marunouchi) needs a bigger file.
   */
  maxKb?: number;
  /** How far the mesh may stand proud of the outline (cornices, turrets, steps), metres. */
  slackM?: number;
  /**
   * Ground stretch of the mesh, as [east, south] multiples of its baked size.
   *
   * The Blender headhouse was built to a 120 x 105 m box while its OSM footprint is 154 x 149 m, so
   * it covered 54 % of the block: "the stone front is only about 140 px wide and reaches neither
   * road" and "the terminal appears as separate pieces stacked on top of each other" (operating
   * review of the Grand Central rescore). The building's height is the measured 45.8 m and correct,
   * so the mesh is stretched in plan only and never in elevation.
   */
  planScale?: readonly [number, number];
}

const byName =
  (...names: string[]) =>
  (b: { name?: string; nameKo?: string }): boolean => {
    const n = (b.name ?? "").trim();
    return names.includes(n);
  };

export const SEOUL284_MESH: UrbanLandmarkMesh = {
  ...SEOUL284,
  maxKb: 140,
  model: SEOUL284_MODEL,
  scene: "seoul-station",
  matches: isSeoul284Footprint,
  detail: [
    "red brick above a stone ground floor, central dome (approximate)",
    "1층 석조 위 붉은 벽돌, 중앙 돔 (근사)",
  ],
  lit: true,
};

/**
 * Placements below come from `python3 tools/models/footprint.py <scene> "<OSM name>"` on the
 * committed scene map; the model scripts use the same numbers (see their ANCHOR / AXIS constants).
 */
/** St Pancras: Barlow shed (1868) and the 2007 flat-roofed extension. tools/models/london_stp.py */
export const STP_SHED_MESH: UrbanLandmarkMesh = {
  model: "landmark-ldn-stp-shed",
  scene: "london-st-pancras",
  anchor: { lon: -0.1262844, lat: 51.5313033 },
  axis: { east: -0.4226182617406992, south: -0.90630778703665 },
  height: 35.9,
  matches: byName("St Pancras International Station"),
  detail: [
    "Barlow train shed: 73.2 m span, 30.5 m to the apex above the tracks, glazed roof",
    "발로 트레인 셰드: 경간 73.2 m, 선로 위 30.5 m, 유리 지붕",
  ],
  seeThrough: true,
  lit: true,
};

/** St Pancras Renaissance Hotel (Midland Grand Hotel, 1873). tools/models/london_stp.py */
export const MIDLAND_GRAND_MESH: UrbanLandmarkMesh = {
  model: "landmark-ldn-midland-grand",
  scene: "london-st-pancras",
  anchor: { lon: -0.1258608, lat: 51.5298196 },
  axis: { east: -0.4226182617406992, south: -0.90630778703665 },
  height: 76,
  matches: byName("St Pancras Renaissance London Hotel"),
  detail: [
    "red brick Gothic Revival, clock tower 76 m (eaves and roof heights approximate)",
    "붉은 벽돌 고딕 리바이벌, 시계탑 76 m (처마·지붕 높이 근사)",
  ],
  lit: true,
};

/** King's Cross: Cubitt's twin vaults (1852) and the 2012 western concourse. tools/models/london_stp.py */
export const KINGS_CROSS_MESH: UrbanLandmarkMesh = {
  model: "landmark-ldn-kings-cross",
  scene: "london-st-pancras",
  anchor: { lon: -0.1239308, lat: 51.5318336 },
  axis: { east: 0.03489949670250097, south: -0.9993908270190958 },
  height: 34,
  matches: byName("London King's Cross Railway Station"),
  detail: [
    "twin arched train sheds, 34 m clock tower, semicircular diagrid concourse (2012)",
    "쌍둥이 아치 셰드, 34 m 시계탑, 반원형 다이아그리드 콘코스(2012)",
  ],
  seeThrough: true,
  lit: true,
};

/** Grand Central Terminal headhouse (1913). tools/models/nyc_gct.py */
export const GCT_MESH: UrbanLandmarkMesh = {
  model: "landmark-nyc-gct",
  scene: "new-york-gct",
  anchor: { lon: -73.977334, lat: 40.752574 },
  axis: { east: 0.8746197071393959, south: 0.484809620246337 },
  height: 45.8,
  matches: byName("Grand Central Terminal"),
  detail: [
    "Beaux-Arts headhouse: three arched windows, clock and Glory of Commerce on 42nd Street, copper roof",
    "보자르 양식 본관: 42번가 정면 아치 창 3개·시계·조각상군, 구리 지붕",
  ],
  // The baked headhouse is 120 x 105 m; the OSM footprint is 154 x 149 m (22,977 m2 against the
  // mesh's 12,606 m2 - 55 % covered). Stretching it in plan to the outline is what makes the front
  // span from one viaduct road to the other instead of standing as a narrow strip with grey boxes
  // filling both gaps. Height stays 45.8 m: only the ground plan was under-built.
  // [east, south] is the AXIS pair, and the sprite's own X is the facade axis (the model's local X
  // spans -60..60 m and its Y is the depth), so the stretch that puts the front between the roads is
  // the FIRST value. Stretching the depth instead pushed the front back under the roof - the review
  // measured exactly that: "the arched stone face that touched the curved viaduct in prod is gone,
  // replaced by a strip of green roof".
  planScale: [1.28, 1.0],
  lit: true,
};

/** MetLife Building (former Pan Am Building, 1963). tools/models/nyc_gct.py */
export const METLIFE_MESH: UrbanLandmarkMesh = {
  model: "landmark-nyc-metlife",
  scene: "new-york-gct",
  anchor: { lon: -73.976775, lat: 40.7533475 },
  axis: { east: 0.48480962024633706, south: -0.8746197071393957 },
  height: 246,
  matches: byName("MetLife Building"),
  // The bake is a square sprite, so an elongated plan has to be stretched back on the way out.
  // MET_TOWER in tools/models/nyc_gct.py is 42.9 m wide by 91.1 m deep - a 2.12:1 slab, which is what
  // the real 1963 building is - but with no planScale the sprite drew it square and the 2026-12-11
  // review read the result as "a near-regular rounded octagon instead of a wide, thin, elongated
  // octagon with flat broad faces". The FIRST value is the facade axis (the model's local X), and
  // MetLife's long side IS its facade, so the stretch goes there: [1.45, 0.69] maps the square bake
  // onto a 2.10:1 plan at the same area.
  planScale: [1.45, 0.69],
  detail: ["elongated octagonal slab, 59 floors, 246 m", "길쭉한 팔각 판상 타워, 59층, 246 m"],
  lit: true,
};

/** Chrysler Building (1930). tools/models/nyc_gct.py */
export const CHRYSLER_MESH: UrbanLandmarkMesh = {
  model: "landmark-nyc-chrysler",
  scene: "new-york-gct",
  anchor: { lon: -73.975322, lat: 40.751576 },
  axis: { east: 0.8746197071393959, south: 0.484809620246337 },
  height: 319,
  matches: byName("Chrysler Building"),
  detail: ["Art Deco tower, stainless steel crown and spire, 319 m", "아르데코 타워, 스테인리스 크라운·첨탑, 319 m"],
  lit: true,
};

/** One Vanderbilt (2020). tools/models/nyc_gct.py */
export const ONE_VANDERBILT_MESH: UrbanLandmarkMesh = {
  model: "landmark-nyc-one-vanderbilt",
  scene: "new-york-gct",
  anchor: { lon: -73.9786088, lat: 40.7528838 },
  axis: { east: 0.48480962024633706, south: -0.8746197071393957 },
  height: 427,
  matches: byName("One Vanderbilt"),
  detail: ["four interlocking tapered volumes, roof 397 m, spire 427 m", "맞물린 테이퍼 볼륨 4개, 지붕 397 m, 첨탑 427 m"],
  lit: true,
  // Floodlit terracotta at night. The operating review measured this tower as the one thing that goes
  // DARK while "everything around it is lit": "It is a flat striped slab ... By day it is steel-blue;
  // at night it turns tan or olive and has no lit windows, while everything around it is lit. MetLife
  // is also unlit at night." The previous night values sat at luminance 83-132 against the Chrysler's
  // 117-169, i.e. below the neighbour it stands next to, so the shaft read as unlit. One Vanderbilt is
  // washed from below at night, and its terracotta spandrels are what carries the light; the glass
  // stays dark because curtain wall does not reflect a floodlight.
  nightColors: {
    glass: "#4e5a66",
    terracotta: "#b8a184",
    fin: "#c9b69c",
    crown: "#8fa0b0",
    spire: "#c2ccd6",
  },
};

const byRelation =
  (relation: string) =>
  (b: { relation?: string; part?: boolean }): boolean =>
    b.relation === relation && !b.part;

/** Zurich HB station building (OSM relation 5708936). tools/models/rail_landmarks_b.py */
export const ZURICH_HB_MESH: UrbanLandmarkMesh = {
  model: "landmark-zurich-hb",
  scene: "zurich-hb",
  anchor: { lon: 8.540239, lat: 47.3776745 },
  axis: { east: 0.964217, south: 0.265115 },
  height: 33.2,
  matches: byRelation("5708936"),
  maxKb: 300,
  slackM: 3,
  detail: [
    "Station building 1871 (Wanner) · sandstone · hall 131 x 43 m, 26 m high · heights approximate",
    "1871년 역사(바너) · 사암 · 대합실 131 x 43 m, 높이 26 m · 높이 근사",
  ],
};

/** Swiss National Museum (1898). tools/models/rail_landmarks_b.py */
export const LANDESMUSEUM_MESH: UrbanLandmarkMesh = {
  model: "landmark-landesmuseum",
  scene: "zurich-hb",
  anchor: { lon: 8.5399443, lat: 47.3791769 },
  axis: { east: 0.998241, south: -0.059287 },
  height: 44,
  matches: byRelation("4281153"),
  maxKb: 160,
  slackM: 3.5,
  detail: [
    "Landesmuseum 1898 (Gull) · tuff · 25 m (OSM) · tower approximate",
    "스위스 국립박물관 1898(굴) · 응회암 · 25 m(OSM) · 탑 높이 근사",
  ],
};

/** Tokyo Station Marunouchi building (1914). tools/models/rail_landmarks_b.py */
export const TOKYO_MARUNOUCHI_MESH: UrbanLandmarkMesh = {
  model: "landmark-tokyo-marunouchi",
  scene: "tokyo-station",
  anchor: { lon: 139.766029, lat: 35.6813252 },
  axis: { east: 0.244323, south: -0.969694 },
  height: 37.5,
  matches: byRelation("4856156"),
  maxKb: 340,
  slackM: 3,
  detail: [
    "Marunouchi building 1914 (Tatsuno), restored 2012 · red brick, domes 36 m (OSM building:part)",
    "마루노우치 역사 1914(다쓰노), 2012 복원 · 붉은 벽돌, 돔 36 m(OSM building:part)",
  ],
  lit: true,
};

/** International Commerce Centre, Hong Kong (484 m, 118 floors). tools/models/hong_kong_icc.py */
export const HK_ICC_MESH: UrbanLandmarkMesh = {
  model: "landmark-hk-icc",
  scene: "hong-kong-port",
  anchor: { lon: 114.160134, lat: 22.303458 },
  axis: { east: 0.927184, south: 0.374607 },
  height: 484,
  matches: (b) => (b.name ?? "") === "International Commerce Centre",
  maxKb: 120,
  slackM: 6,
  detail: [
    "ICC 484 m / 118 floors · tapering shaft on the mapped notch-vertex outline · taper estimate",
    "ICC 484 m / 118층 · OSM 오목 정점 외곽선 위 테이퍼 샤프트 · 테이퍼는 근사",
  ],
};

export const URBAN_LANDMARK_MESHES: readonly UrbanLandmarkMesh[] = [
  SEOUL284_MESH,
  GCT_MESH,
  METLIFE_MESH,
  CHRYSLER_MESH,
  ONE_VANDERBILT_MESH,
  STP_SHED_MESH,
  MIDLAND_GRAND_MESH,
  KINGS_CROSS_MESH,
  ZURICH_HB_MESH,
  LANDESMUSEUM_MESH,
  TOKYO_MARUNOUCHI_MESH,
  HK_ICC_MESH,
];

/** Meshes that can replace a building in this scene. */
export function landmarkMeshesFor(scene: string): UrbanLandmarkMesh[] {
  return URBAN_LANDMARK_MESHES.filter((m) => m.scene === scene);
}
