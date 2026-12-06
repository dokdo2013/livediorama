/**
 * Region packs: everything that makes a scene look like the place it models
 * rather than a generic city. A scene names its region; renderers ask the pack
 * for vehicle mixes, liveries, road paint and rooftop habits. Adding a new
 * country or city is a new pack, not new renderer code.
 *
 * Values are a stylization of what is typical on the street, not live data.
 */

import { URBAN_DEMAND, type DemandProfile } from "../core/traffic-demand";

export type Bilingual = [en: string, ko: string];

export type RoadVehicleKind = "sedan" | "suv" | "taxi" | "van" | "bus" | "truck" | "tanker";

export interface VehicleVariant {
  kind: RoadVehicleKind;
  color: string;
  label: Bilingual;
  /** Relative share within the mix. */
  share: number;
  /** Optional roof sign / stripe color (taxi lamp, bus roof unit). */
  accent?: string;
}

export interface RoofTint {
  color: string;
  share: number;
}

export interface RegionStyle {
  id: string;
  /** Daily traffic volume curve for the region's roads. */
  demand: DemandProfile;
  label: Bilingual;
  /** Side of the road traffic keeps to. */
  driveSide: "right" | "left";
  /** Vehicle mix on ordinary streets and on heavy (motorway / trunk / port) roads. */
  streetMix: VehicleVariant[];
  heavyMix: VehicleVariant[];
  road: {
    centerLine: string;
    laneLine: string;
    /** Median bus lanes: paved strip and guide line on these road classes. */
    busLane?: { classes: string[]; paving: string; line: string };
    crosswalks: boolean;
  };
  roofs: {
    /** Tinted flat roofs on low and mid-rise buildings (waterproofing paint, tiles). */
    tints: RoofTint[];
    /** Share of low buildings with a rooftop water tank, and its colors. */
    tankShare: number;
    tankColors: string[];
    /** Paint block numbers on the side of apartment slabs. */
    apartmentNumbers: boolean;
  };
}

const CAR_NEUTRALS: Array<[string, number]> = [
  ["#f1f1ed", 30],
  ["#adb4b8", 18],
  ["#30363d", 22],
  ["#6b7278", 10],
  ["#293f5a", 5],
  ["#a94337", 3],
];

const privateCars = (share: number): VehicleVariant[] =>
  CAR_NEUTRALS.flatMap(([color, w], i) => [
    { kind: "sedan" as const, color, label: ["Car", "승용차"] as Bilingual, share: (share * w * 0.58) / 88 },
    {
      kind: (i % 2 === 0 ? "suv" : "van") as RoadVehicleKind,
      color,
      label: (i % 2 === 0 ? ["SUV", "SUV"] : ["Van", "승합차"]) as Bilingual,
      share: (share * w * 0.42) / 88,
    },
  ]);

/** Container colors of carriers that call at Korean ports (box color only, no logos). */
const BOX_TRUCKS: VehicleVariant[] = [
  ["#1f3a6e", "Container truck · navy box", "컨테이너 트럭 · 남색 컨테이너"],
  ["#d6337f", "Container truck · magenta box", "컨테이너 트럭 · 자홍 컨테이너"],
  ["#6fb6dc", "Container truck · light blue box", "컨테이너 트럭 · 하늘색 컨테이너"],
  ["#2f7d4f", "Container truck · green box", "컨테이너 트럭 · 초록 컨테이너"],
  ["#d9822b", "Container truck · orange box", "컨테이너 트럭 · 주황 컨테이너"],
  ["#8c2f2a", "Container truck · red-brown box", "컨테이너 트럭 · 적갈색 컨테이너"],
].map(([color, en, ko]) => ({ kind: "truck" as const, color, label: [en, ko] as Bilingual, share: 1 }));

const KR_ROAD = {
  centerLine: "#e8c454",
  laneLine: "#ffffff",
  crosswalks: true,
};

export const KR_SEOUL: RegionStyle = {
  id: "kr-seoul",
  // Seoul runs night-owl bus routes after regular service ends.
  demand: { ...URBAN_DEMAND, nightBusShare: 0.12 },
  label: ["Seoul, Korea", "대한민국 서울"],
  driveSide: "right",
  streetMix: [
    ...privateCars(62),
    { kind: "taxi", color: "#d98a3d", accent: "#f5f1e6", label: ["Seoul taxi (orange)", "서울 택시 (꽃담황토색)"], share: 7 },
    { kind: "taxi", color: "#c9ced2", accent: "#2f6fd0", label: ["Taxi (silver)", "택시 (은색)"], share: 5 },
    { kind: "taxi", color: "#22262b", accent: "#e2b659", label: ["Deluxe taxi (black)", "모범택시 (검정)"], share: 1.5 },
    { kind: "bus", color: "#2f5fc4", accent: "#f4f6f8", label: ["Trunk bus (blue)", "간선버스 (파랑)"], share: 7 },
    { kind: "bus", color: "#4a9a3f", accent: "#f4f6f8", label: ["Branch bus (green)", "지선버스 (초록)"], share: 5 },
    { kind: "bus", color: "#c8372d", accent: "#f4f6f8", label: ["Express bus (red)", "광역버스 (빨강)"], share: 3 },
    { kind: "bus", color: "#e0b62a", accent: "#f4f6f8", label: ["Circular bus (yellow)", "순환버스 (노랑)"], share: 1 },
    { kind: "truck", color: "#f2f0ea", label: ["Delivery truck", "택배 트럭"], share: 5 },
  ],
  heavyMix: [
    ...privateCars(70),
    { kind: "bus", color: "#c8372d", accent: "#f4f6f8", label: ["Express bus (red)", "광역버스 (빨강)"], share: 8 },
    { kind: "bus", color: "#f4f6f8", accent: "#1e78c8", label: ["Intercity coach", "고속·시외버스"], share: 6 },
    { kind: "truck", color: "#f2f0ea", label: ["Delivery truck", "택배 트럭"], share: 9 },
    { kind: "tanker", color: "#b3402f", label: ["Tank truck", "탱크로리"], share: 2 },
  ],
  road: {
    ...KR_ROAD,
    busLane: { classes: ["primary", "trunk"], paving: "#a8604c", line: "#2f6fd0" },
  },
  roofs: {
    tints: [
      { color: "#5f9a72", share: 0.34 },
      { color: "#8a9199", share: 0.1 },
    ],
    tankShare: 0.3,
    tankColors: ["#e8c545", "#3f78c8"],
    apartmentNumbers: true,
  },
};

export const KR_BUSAN: RegionStyle = {
  id: "kr-busan",
  demand: { ...URBAN_DEMAND, nightBusShare: 0.04 },
  label: ["Busan, Korea", "대한민국 부산"],
  driveSide: "right",
  streetMix: [
    ...privateCars(64),
    { kind: "taxi", color: "#c9ced2", accent: "#2f6fd0", label: ["Busan taxi (silver)", "부산 택시 (은색)"], share: 8 },
    { kind: "taxi", color: "#f1f1ed", accent: "#2f6fd0", label: ["Busan taxi (white)", "부산 택시 (흰색)"], share: 4 },
    { kind: "bus", color: "#3f73c9", accent: "#f4f6f8", label: ["City bus (blue)", "시내버스 일반 (파랑)"], share: 8 },
    { kind: "bus", color: "#c8372d", accent: "#f4f6f8", label: ["Express city bus (red)", "급행·좌석버스 (빨강)"], share: 2.5 },
    { kind: "bus", color: "#4a9a3f", accent: "#f4f6f8", label: ["Village bus (green)", "마을버스 (초록)"], share: 3 },
    { kind: "truck", color: "#f2f0ea", label: ["Delivery truck", "택배 트럭"], share: 4 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 1 })),
  ],
  heavyMix: [
    ...privateCars(46),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 6 })),
    { kind: "truck", color: "#e2b93b", label: ["Yard tractor (terminal shuttle)", "야드 트랙터 (부두 내 이송)"], share: 5 },
    { kind: "tanker", color: "#b3402f", label: ["Tank truck", "탱크로리"], share: 4 },
    { kind: "bus", color: "#3f73c9", accent: "#f4f6f8", label: ["City bus (blue)", "시내버스 일반 (파랑)"], share: 4 },
  ],
  road: {
    ...KR_ROAD,
    busLane: { classes: ["primary"], paving: "#a8604c", line: "#2f6fd0" },
  },
  roofs: {
    // Hillside neighbourhoods: blue and orange tile roofs next to green waterproofed slabs.
    tints: [
      { color: "#5f9a72", share: 0.22 },
      { color: "#4f7fb8", share: 0.2 },
      { color: "#c9773f", share: 0.13 },
    ],
    tankShare: 0.38,
    tankColors: ["#3f78c8", "#e8c545"],
    apartmentNumbers: true,
  },
};

export const JP_TOKYO: RegionStyle = {
  demand: URBAN_DEMAND,
  id: "jp-tokyo",
  label: ["Tokyo, Japan", "일본 도쿄"],
  driveSide: "left",
  streetMix: [
    ...privateCars(62),
    { kind: "taxi", color: "#1F2630", accent: "#E8C545", label: ["Tokyo JPN Taxi (indigo)", "도쿄 택시 (남색)"], share: 10 },
    { kind: "taxi", color: "#E9C53E", accent: "#C8372D", label: ["Tokyo taxi (yellow)", "도쿄 택시 (노랑)"], share: 5 },
    { kind: "taxi", color: "#2F8A5B", accent: "#F5F5F0", label: ["Tokyo taxi (green)", "도쿄 택시 (초록)"], share: 3 },
    { kind: "bus", color: "#EFF4EE", accent: "#2F8A5B", label: ["Toei city bus", "도영 시내버스"], share: 9 },
    { kind: "truck", color: "#F2F0EA", label: ["Delivery van", "배달 트럭"], share: 6 },
  ],
  heavyMix: [
    ...privateCars(68),
    { kind: "bus", color: "#EFF4EE", accent: "#2F8A5B", label: ["Toei city bus", "도영 버스"], share: 10 },
    { kind: "bus", color: "#F5F7FA", accent: "#1D4E89", label: ["JR Highway bus", "JR 고속버스"], share: 6 },
    { kind: "truck", color: "#F2F0EA", label: ["Cargo truck", "화물 트럭"], share: 10 },
  ],
  road: {
    centerLine: "#F0B429",
    laneLine: "#FFFFFF",
    crosswalks: true,
  },
  roofs: {
    tints: [
      { color: "#7E8791", share: 0.25 },
      { color: "#9C5B4A", share: 0.12 },
    ],
    tankShare: 0.14,
    tankColors: ["#D8DDE3"],
    apartmentNumbers: false,
  },
};

export const NL_ROTTERDAM: RegionStyle = {
  demand: URBAN_DEMAND,
  id: "nl-rotterdam",
  label: ["Rotterdam, Netherlands", "네덜란드 로테르담"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#222831", accent: "#3BA3EC", label: ["Rotterdam taxi", "로테르담 택시"], share: 5 },
    { kind: "bus", color: "#F4F6F8", accent: "#008542", label: ["RET city bus", "RET 시내버스"], share: 10 },
    { kind: "truck", color: "#F2F0EA", label: ["Logistics truck", "물류 트럭"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 1.8 })),
  ],
  heavyMix: [
    ...privateCars(42),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 7 })),
    { kind: "truck", color: "#E88B2E", label: ["Port drayage truck", "항만 컨테이너 트럭"], share: 7 },
    { kind: "tanker", color: "#B3402F", label: ["Tanker truck", "탱크로리"], share: 5 },
    { kind: "bus", color: "#F4F6F8", accent: "#008542", label: ["RET bus", "RET 버스"], share: 4 },
  ],
  road: {
    centerLine: "#FFFFFF",
    laneLine: "#FFFFFF",
    crosswalks: true,
  },
  roofs: {
    tints: [
      { color: "#A45B46", share: 0.28 },
      { color: "#58626E", share: 0.18 },
    ],
    tankShare: 0.04,
    tankColors: ["#8A94A0"],
    apartmentNumbers: false,
  },
};

export const US_CALIFORNIA: RegionStyle = {
  demand: URBAN_DEMAND,
  id: "us-ca",
  label: ["California, USA", "미국 캘리포니아"],
  driveSide: "right",
  streetMix: [
    ...privateCars(72),
    { kind: "taxi", color: "#F2C94C", accent: "#1F2937", label: ["Bay Area yellow cab", "샌프란시스코 옐로캡"], share: 5 },
    { kind: "bus", color: "#F5F7FA", accent: "#005DAA", label: ["Airport shuttle / SamTrans", "공항 셔틀 · 시내버스"], share: 9 },
    { kind: "van", color: "#F2F0EA", label: ["Delivery van", "배송 밴"], share: 7 },
    { kind: "truck", color: "#E9ECF0", label: ["Freight truck", "화물 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(64),
    { kind: "bus", color: "#F5F7FA", accent: "#005DAA", label: ["Express airport coach", "공항 리무진 버스"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3.5 })),
    { kind: "tanker", color: "#B3402F", label: ["Jet fuel tanker", "항공유 탱크로리"], share: 4 },
  ],
  road: {
    centerLine: "#F2C14E",
    laneLine: "#FFFFFF",
    crosswalks: true,
  },
  roofs: {
    tints: [
      { color: "#9C8F82", share: 0.24 },
      { color: "#6F7D8C", share: 0.16 },
    ],
    tankShare: 0.02,
    tankColors: ["#B8C0C8"],
    apartmentNumbers: false,
  },
};

export const GENERIC_REGION: RegionStyle = {
  id: "generic",
  demand: URBAN_DEMAND,
  label: ["Generic", "기본"],
  driveSide: "right",
  streetMix: [
    ...privateCars(80),
    { kind: "taxi", color: "#e0b62a", label: ["Taxi", "택시"], share: 6 },
    { kind: "bus", color: "#2f6fb3", label: ["City bus", "시내버스"], share: 7 },
    { kind: "truck", color: "#f2f0ea", label: ["Truck", "트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(70),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3 })),
    { kind: "tanker", color: "#b3402f", label: ["Tank truck", "탱크로리"], share: 3 },
    { kind: "bus", color: "#2f6fb3", label: ["Coach", "버스"], share: 6 },
  ],
  road: { centerLine: "#ffffff", laneLine: "#ffffff", crosswalks: true },
  roofs: { tints: [], tankShare: 0, tankColors: [], apartmentNumbers: false },
};

export const REGION_STYLES: Record<string, RegionStyle> = {
  [KR_SEOUL.id]: KR_SEOUL,
  [KR_BUSAN.id]: KR_BUSAN,
  [JP_TOKYO.id]: JP_TOKYO,
  [NL_ROTTERDAM.id]: NL_ROTTERDAM,
  [US_CALIFORNIA.id]: US_CALIFORNIA,
  [GENERIC_REGION.id]: GENERIC_REGION,
};

export function getRegionStyle(id: string | undefined): RegionStyle {
  return (id && REGION_STYLES[id]) || GENERIC_REGION;
}

/** Weighted pick from a mix with a 0..1 random value (stable for a stable r). */
export function pickVariant(mix: readonly VehicleVariant[], r: number): VehicleVariant {
  let total = 0;
  for (const v of mix) total += v.share;
  let at = Math.max(0, Math.min(0.999999, r)) * total;
  for (const v of mix) {
    at -= v.share;
    if (at < 0) return v;
  }
  return mix[mix.length - 1];
}

/** Roof tint for a building from its stable seed, or null to keep the palette roof. */
export function pickRoofTint(style: RegionStyle, seed: number): string | null {
  let at = seed;
  for (const t of style.roofs.tints) {
    if (at < t.share) return t.color;
    at -= t.share;
  }
  return null;
}
