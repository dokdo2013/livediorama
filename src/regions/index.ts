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

export const GB_LONDON: RegionStyle = {
  id: "gb-london",
  demand: { ...URBAN_DEMAND, nightBusShare: 0.14 },
  label: ["London, UK", "영국 런던"],
  driveSide: "left",
  streetMix: [
    ...privateCars(64),
    { kind: "taxi", color: "#1C1F24", accent: "#F2C94C", label: ["London black cab", "런던 블랙캡"], share: 9 },
    { kind: "bus", color: "#DC241F", accent: "#F8F8F8", label: ["London red bus", "런던 빨간 버스"], share: 13 },
    { kind: "van", color: "#F2F0EA", label: ["Royal Mail / delivery van", "배송 밴"], share: 7 },
    { kind: "truck", color: "#E6E9EE", label: ["Logistics lorry", "물류 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(58),
    { kind: "bus", color: "#DC241F", accent: "#F8F8F8", label: ["London red bus", "런던 버스"], share: 10 },
    { kind: "bus", color: "#F4F6F8", accent: "#1D4E89", label: ["National Express coach", "고속 코치"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3.5 })),
    { kind: "tanker", color: "#B3402F", label: ["Aviation fuel tanker", "항공유 탱크로리"], share: 3 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#7D5245", share: 0.30 },
      { color: "#58606B", share: 0.24 },
    ],
    tankShare: 0.02,
    tankColors: ["#7A838E"],
    apartmentNumbers: false,
  },
};

export const AE_DUBAI: RegionStyle = {
  id: "ae-dubai",
  demand: URBAN_DEMAND,
  label: ["Dubai, UAE", "아랍에미리트 두바이"],
  driveSide: "right",
  streetMix: [
    ...privateCars(68),
    { kind: "taxi", color: "#EFE6D5", accent: "#D71921", label: ["Dubai RTA taxi", "두바이 RTA 택시"], share: 10 },
    { kind: "bus", color: "#F7F8FA", accent: "#D71921", label: ["RTA city bus", "RTA 시내버스"], share: 8 },
    { kind: "van", color: "#F4F2EC", label: ["Airport shuttle van", "공항 셔틀 밴"], share: 7 },
    { kind: "truck", color: "#E8E4DC", label: ["Cargo truck", "화물 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(62),
    { kind: "bus", color: "#F7F8FA", accent: "#D71921", label: ["RTA express bus", "RTA 급행버스"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 4 })),
    { kind: "tanker", color: "#C44536", label: ["Fuel tanker", "연료 탱크로리"], share: 6 },
  ],
  road: { centerLine: "#F0B429", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#C9B99F", share: 0.42 },
      { color: "#A99B88", share: 0.22 },
    ],
    tankShare: 0.08,
    tankColors: ["#ECE8DF"],
    apartmentNumbers: false,
  },
};

/**
 * Istanbul airport approaches (O-7 / airport motorway). Yellow city taxis are the well-known Istanbul
 * colour; coaches and vans stay unbranded because operator liveries were not verified for this pack.
 */
export const TR_ISTANBUL: RegionStyle = {
  id: "tr-istanbul",
  demand: URBAN_DEMAND,
  label: ["Istanbul, Türkiye", "튀르키예 이스탄불"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#F4C21B", label: ["Istanbul yellow taxi", "이스탄불 노란 택시"], share: 12 },
    { kind: "bus", color: "#F3F4F6", label: ["Airport coach", "공항 버스"], share: 8 },
    { kind: "van", color: "#F2F1EC", label: ["Airport shuttle van", "공항 셔틀 밴"], share: 7 },
    { kind: "truck", color: "#E6E2DA", label: ["Cargo truck", "화물 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(60),
    { kind: "taxi", color: "#F4C21B", label: ["Istanbul yellow taxi", "이스탄불 노란 택시"], share: 8 },
    { kind: "bus", color: "#F3F4F6", label: ["Airport coach", "공항 버스"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 4 })),
    { kind: "tanker", color: "#C9CCD1", label: ["Fuel tanker", "연료 탱크로리"], share: 6 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#B8664D", share: 0.30 },
      { color: "#9AA0A6", share: 0.30 },
    ],
    tankShare: 0.10,
    tankColors: ["#D9DDE1"],
    apartmentNumbers: false,
  },
};

export const SG_SINGAPORE: RegionStyle = {
  id: "sg-singapore",
  demand: URBAN_DEMAND,
  label: ["Singapore", "싱가포르"],
  driveSide: "left",
  streetMix: [
    ...privateCars(58),
    { kind: "taxi", color: "#1E5AA8", accent: "#F2C94C", label: ["ComfortDelGro taxi (blue)", "싱가포르 택시 (파랑)"], share: 8 },
    { kind: "taxi", color: "#F2C94C", accent: "#1E5AA8", label: ["CityCab taxi (yellow)", "싱가포르 택시 (노랑)"], share: 5 },
    { kind: "bus", color: "#3A9D5C", accent: "#F5F7FA", label: ["Lush Green city bus", "싱가포르 시내버스"], share: 11 },
    { kind: "truck", color: "#F2F0EA", label: ["Port delivery truck", "항만 배달 트럭"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 1.8 })),
  ],
  heavyMix: [
    ...privateCars(38),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 8 })),
    { kind: "truck", color: "#E2B93B", label: ["PSA prime mover", "PSA 컨테이너 트랙터"], share: 8 },
    { kind: "tanker", color: "#B3402F", label: ["Bunker fuel tanker", "탱크로리"], share: 4 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#9C5B4A", share: 0.22 },
      { color: "#6E7B85", share: 0.22 },
    ],
    tankShare: 0.06,
    tankColors: ["#D0D7DE"],
    apartmentNumbers: false,
  },
};

export const CH_ZURICH: RegionStyle = {
  id: "ch-zurich",
  demand: URBAN_DEMAND,
  label: ["Zurich, Switzerland", "스위스 취리히"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#F4F5F7", accent: "#F2C94C", label: ["Zurich taxi", "취리히 택시"], share: 5 },
    { kind: "bus", color: "#F6F8FA", accent: "#1C5AA6", label: ["VBZ city bus (blue/white)", "VBZ 시내버스"], share: 14 },
    { kind: "van", color: "#F2F0EA", label: ["Swiss Post van", "스위스 우체국 밴"], share: 8 },
    { kind: "truck", color: "#E6E9EE", label: ["Delivery truck", "배송 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(66),
    { kind: "bus", color: "#F5C400", accent: "#1F2630", label: ["PostAuto yellow coach", "스위스 포스트버스"], share: 12 },
    { kind: "truck", color: "#F2F0EA", label: ["Cargo truck", "화물 트럭"], share: 14 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#A4533E", share: 0.42 },
      { color: "#6A6F76", share: 0.18 },
    ],
    tankShare: 0,
    tankColors: [],
    apartmentNumbers: false,
  },
};

export const US_NYC: RegionStyle = {
  id: "us-nyc",
  demand: { ...URBAN_DEMAND, nightBusShare: 0.16 },
  label: ["New York City, USA", "미국 뉴욕"],
  driveSide: "right",
  streetMix: [
    ...privateCars(50),
    { kind: "taxi", color: "#F7B731", accent: "#1A1E24", label: ["NYC yellow cab", "뉴욕 옐로캡"], share: 20 },
    { kind: "bus", color: "#F5F7FA", accent: "#0039A6", label: ["MTA city bus", "MTA 시내버스"], share: 12 },
    { kind: "van", color: "#F2F0EA", label: ["Midtown delivery van", "맨해튼 배송 밴"], share: 10 },
    { kind: "truck", color: "#DCE1E8", label: ["Box truck", "화물 트럭"], share: 8 },
  ],
  heavyMix: [
    ...privateCars(54),
    { kind: "taxi", color: "#F7B731", accent: "#1A1E24", label: ["NYC yellow cab", "뉴욕 옐로캡"], share: 14 },
    { kind: "bus", color: "#F5F7FA", accent: "#0039A6", label: ["MTA express bus", "MTA 급행버스"], share: 14 },
    { kind: "truck", color: "#E2E6EC", label: ["Freight truck", "화물 트럭"], share: 12 },
  ],
  road: { centerLine: "#F2C14E", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#686E75", share: 0.35 },
      { color: "#8B7D70", share: 0.20 },
    ],
    tankShare: 0.18,
    tankColors: ["#8C6D4F"],
    apartmentNumbers: false,
  },
};

export const PA_PANAMA: RegionStyle = {
  id: "pa-panama",
  demand: URBAN_DEMAND,
  label: ["Panama Canal, Panama", "파나마 운하"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#F2C94C", accent: "#1F2630", label: ["Panama yellow taxi", "파나마 택시"], share: 9 },
    { kind: "bus", color: "#F4F6F8", accent: "#F28C28", label: ["MiBus city coach", "파나마 시내버스"], share: 10 },
    { kind: "truck", color: "#ECEAE4", label: ["Canal support truck", "운하 지원 트럭"], share: 8 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 1.2 })),
  ],
  heavyMix: [
    ...privateCars(50),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 6 })),
    { kind: "tanker", color: "#B3402F", label: ["Fuel tanker", "탱크로리"], share: 4 },
  ],
  road: { centerLine: "#F2C14E", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#A85642", share: 0.32 },
      { color: "#7C868E", share: 0.18 },
    ],
    tankShare: 0.05,
    tankColors: ["#B0B8C0"],
    apartmentNumbers: false,
  },
};

export const FR_PARIS: RegionStyle = {
  id: "fr-paris",
  demand: URBAN_DEMAND,
  label: ["Paris, France", "프랑스 파리"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#2C333D", accent: "#E5484D", label: ["Parisian G7 taxi", "파리 택시"], share: 7 },
    { kind: "bus", color: "#F5F7FA", accent: "#00B2A9", label: ["RATP bus (jade/white)", "RATP 시내버스"], share: 12 },
    { kind: "van", color: "#F2F0EA", label: ["Delivery van", "배송 밴"], share: 8 },
    { kind: "truck", color: "#E6E9EE", label: ["Cargo truck", "화물 트럭"], share: 7 },
  ],
  heavyMix: [
    ...privateCars(62),
    { kind: "bus", color: "#F5F7FA", accent: "#00B2A9", label: ["RoissyBus / RATP", "공항 리무진 버스"], share: 10 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3.5 })),
    { kind: "tanker", color: "#B3402F", label: ["Fuel tanker", "항공유 탱크로리"], share: 3 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#6A7685", share: 0.45 },
      { color: "#8C6352", share: 0.15 },
    ],
    tankShare: 0,
    tankColors: [],
    apartmentNumbers: false,
  },
};

export const DE_GERMANY: RegionStyle = {
  id: "de-germany",
  demand: URBAN_DEMAND,
  label: ["Germany (Hamburg / Frankfurt)", "독일 (함부르크 · 프랑크푸르트)"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#E8D7A8", accent: "#22262B", label: ["German ivory taxi", "독일 아이보리 택시"], share: 7 },
    { kind: "bus", color: "#F6F8FA", accent: "#D71921", label: ["HVV / VGF city bus", "독일 시내버스"], share: 11 },
    { kind: "van", color: "#F5C400", label: ["DHL parcel van", "DHL 배송 밴"], share: 8 },
    { kind: "truck", color: "#E6E9EE", label: ["Autobahn lorry", "물류 트럭"], share: 8 },
  ],
  heavyMix: [
    ...privateCars(48),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 6.5 })),
    { kind: "truck", color: "#F5C400", label: ["DHL logistics truck", "물류 트럭"], share: 6 },
    { kind: "tanker", color: "#B3402F", label: ["Tanker truck", "탱크로리"], share: 4 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#A14F3D", share: 0.36 },
      { color: "#5C636B", share: 0.22 },
    ],
    tankShare: 0,
    tankColors: [],
    apartmentNumbers: false,
  },
};

export const AU_SYDNEY: RegionStyle = {
  id: "au-sydney",
  demand: URBAN_DEMAND,
  label: ["Sydney, Australia", "호주 시드니"],
  driveSide: "left",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#F5F7FA", accent: "#F2C94C", label: ["Sydney taxi", "시드니 택시"], share: 7 },
    { kind: "bus", color: "#009EDB", accent: "#F5F7FA", label: ["Sydney Buses (cyan)", "시드니 시내버스"], share: 13 },
    { kind: "van", color: "#F2F0EA", label: ["Tradesman ute / van", "배송 밴"], share: 8 },
    { kind: "truck", color: "#E6E9EE", label: ["Delivery truck", "배송 트럭"], share: 6 },
  ],
  heavyMix: [
    ...privateCars(64),
    { kind: "bus", color: "#009EDB", accent: "#F5F7FA", label: ["Sydney Express bus", "시드니 급행버스"], share: 12 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3 })),
    { kind: "tanker", color: "#B3402F", label: ["Fuel tanker", "탱크로리"], share: 3 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#A45B46", share: 0.34 },
      { color: "#687480", share: 0.20 },
    ],
    tankShare: 0.02,
    tankColors: ["#B8C0C8"],
    apartmentNumbers: false,
  },
};

export const HK_HONGKONG: RegionStyle = {
  id: "hk-hongkong",
  demand: { ...URBAN_DEMAND, nightBusShare: 0.14 },
  label: ["Hong Kong", "홍콩"],
  driveSide: "left",
  streetMix: [
    ...privateCars(48),
    { kind: "taxi", color: "#D62828", accent: "#E5E7EB", label: ["Hong Kong red taxi", "홍콩 빨간 택시"], share: 18 },
    { kind: "bus", color: "#C89D54", accent: "#C8102E", label: ["KMB / Citybus double-decker", "홍콩 2층 버스"], share: 16 },
    { kind: "van", color: "#F5E9C8", accent: "#2F8A5B", label: ["Public light minibus", "홍콩 미니버스"], share: 10 },
    { kind: "truck", color: "#ECEAE4", label: ["Logistics truck", "물류 트럭"], share: 8 },
  ],
  heavyMix: [
    ...privateCars(36),
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 8 })),
    { kind: "bus", color: "#C89D54", accent: "#C8102E", label: ["Hong Kong double-decker", "홍콩 2층 버스"], share: 10 },
    { kind: "tanker", color: "#B3402F", label: ["Fuel tanker", "탱크로리"], share: 4 },
  ],
  road: { centerLine: "#FFFFFF", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#7B848E", share: 0.30 },
      { color: "#5F8A72", share: 0.12 },
    ],
    tankShare: 0.16,
    tankColors: ["#D0D7DE"],
    apartmentNumbers: false,
  },
};

/**
 * Greater São Paulo / Guarulhos. White municipal taxis, intercity coaches on the airport
 * motorways, Brazilian CTB road paint (yellow separates opposing flows, white lane lines),
 * clay-tile and fibre-cement roofs with blue fibreglass water tanks. Stylisation only.
 */
export const BR_SAO_PAULO: RegionStyle = {
  id: "br-sao-paulo",
  demand: URBAN_DEMAND,
  label: ["São Paulo / Guarulhos, Brazil", "브라질 상파울루·과룰류스"],
  driveSide: "right",
  streetMix: [
    ...privateCars(66),
    { kind: "taxi", color: "#F4F4F2", accent: "#1F2630", label: ["White taxi", "흰색 택시"], share: 9 },
    { kind: "bus", color: "#F2F3F5", accent: "#2E6DB4", label: ["City bus", "시내버스"], share: 9 },
    { kind: "van", color: "#F4F2EC", label: ["Airport shuttle van", "공항 셔틀 밴"], share: 7 },
    { kind: "truck", color: "#E8E4DC", label: ["Delivery truck", "배송 트럭"], share: 9 },
  ],
  heavyMix: [
    ...privateCars(56),
    { kind: "bus", color: "#F2F3F5", accent: "#2E6DB4", label: ["Intercity coach", "시외버스"], share: 10 },
    ...BOX_TRUCKS.map((v) => ({ ...v, share: 3 })),
    { kind: "truck", color: "#E8E4DC", label: ["Air cargo truck", "항공 화물 트럭"], share: 10 },
    { kind: "tanker", color: "#E9E7E1", label: ["Fuel tanker", "연료 탱크로리"], share: 6 },
  ],
  road: { centerLine: "#F2C14E", laneLine: "#FFFFFF", crosswalks: true },
  roofs: {
    tints: [
      { color: "#A8553A", share: 0.34 },
      { color: "#8E9094", share: 0.30 },
    ],
    tankShare: 0.22,
    tankColors: ["#2E6DB4", "#3B7CC4"],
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
  [GB_LONDON.id]: GB_LONDON,
  [AE_DUBAI.id]: AE_DUBAI,
  [SG_SINGAPORE.id]: SG_SINGAPORE,
  [TR_ISTANBUL.id]: TR_ISTANBUL,
  [CH_ZURICH.id]: CH_ZURICH,
  [US_NYC.id]: US_NYC,
  [PA_PANAMA.id]: PA_PANAMA,
  [FR_PARIS.id]: FR_PARIS,
  [DE_GERMANY.id]: DE_GERMANY,
  [AU_SYDNEY.id]: AU_SYDNEY,
  [HK_HONGKONG.id]: HK_HONGKONG,
  [BR_SAO_PAULO.id]: BR_SAO_PAULO,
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
