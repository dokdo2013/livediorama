/**
 * Rail and express-coach liveries, chosen from a service's line code / operator.
 *
 * Every entry is a **stylised 4-colour cue** (body, belt, stripe, roof, nose) for a
 * miniature 3D model, not a reproduction of a paint specification or a logo. Colours were
 * read off the reference photographs listed in `docs/fidelity/rail-liveries.md`; where no
 * photograph supported a combination, the entry is deliberately absent so the neutral
 * default is kept rather than invented.
 *
 * `belt` is the surface above the waist stripe (E5/E7 upper body). When it equals `body`
 * the model reads as single-colour stock.
 */

export interface VehicleLivery {
  body: string;
  roof: string;
  stripe: string;
  nose: string;
  /** Upper body above the waist stripe; defaults to `body`. */
  belt?: string;
}

export interface LiveryEntry extends VehicleLivery {
  /** Which reference photograph the colours were read from. */
  evidence: string;
}

/**
 * Photograph references. All are Wikimedia Commons files inspected on 2026-12-07; the
 * colour values are the inspector's read of each photo, not sampled paint constants.
 */
const EVIDENCE = {
  sbbIc2000: "Commons File:Double Deck Intercity (IC) train at Zurich Hauptbahnhof.JPG",
  sbbGiruno: "Commons File:SBB RABe 501 017.jpg",
  szu: "Commons File:30 SZU Bt 986 Zuerich Leimbach 120415.jpg",
  mnrM8: "Commons File:Tracks 3 and 5 platforms at Stamford station, September 2018.JPG",
  lirrM7: "Commons File:LIRR M7 railcar.JPG",
  mtaR160: "Commons File:NYC Subway R160 Train.JPG",
  eurostar: "Commons File:Eurostar e320, Paris Nord 01.jpg",
  lner: "Commons File:British Rail Class 800 'Azuma' of LNER at Leeds railway station (5th July 2019) 003.jpg",
  thameslink: "Commons File:015 The Class 700 Of Thameslink At Finsbury Park.jpg",
  javelin: "Commons File:St Pancras railway station MMB 31 395018.jpg",
  tube: "Commons File:Amersham station MMB 18 S Stock.jpg",
  n700s: "Commons File:Line scan photo of Shinkansen N700A Series Set G13 in 2017, car 01.png",
  e5: "Commons File:Series-E5-U2 Hayabusa-30.jpg",
  e6: "Commons File:E6 series Z2 Komachi 20221031.jpg",
  e7: "Commons File:JRW-Series-W7 W3.jpg",
  e235: "Commons File:Line scan photo of Yamanote line E235 series dllu 01.jpg",
  tokyoMetro: "Commons File:Tokyo-Metro Series1000-1008 Marunouchi-Line.jpg",
  jrEastLines: "ja.wikipedia 日本の鉄道ラインカラー一覧 (JR East line colours: JC/JK/JO/JE/JT-JU)",
  mugunghwa: "Commons File:DL Mugunghwa Train.jpg",
  itxSaemaeul: "Commons File:ITX-Saemaeul.jpg",
  ktxSancheon: "Commons File:KTX-Sancheon.jpg",
  srt: "Commons File:SRT train 130000 Series.jpg",
  ice: "Commons File:Buttenheim DBAG Class 412-20230407-RM-162955.jpg",
  tgvLyria: "Commons File:TGV Lyria 4721 in Zürich HB.jpg",
  willer: "Commons File:Willer Express 1008 Ponta Express.jpg",
  jrBusKanto: "Commons File:JR-Bus-Kanto-D674-05501 in Osaka Highway bus station.jpg",
  odakyu: "Commons File:OdakyuHakone1501.jpeg",
  keio: "Commons File:Chuo-Highway-Bus-Keio-Dentetsu.jpg",
  airportLimousine: "Commons File:Airport Limousine Bus Narita Intl. Airport South Wing.jpg",
  alpico: "Commons File:ALPICO Kotsu 10695.jpg",
  fujikyu: "Commons File:Fujikyu Matsuda Branch.jpg",
  dongyang: "Commons File:Dongyang Express 4025.JPG",
  dongbu: "Commons File:Dongbu Express Hyundai Universe Express Noble 1175.jpg",
  kumho: "Commons File:Kumho Bus Lines 1001.JPG",
  chunil: "Commons File:Chunil Express 9711.JPG",
  hanil: "Commons File:Hanil Express 5025.JPG",
  honam: "Commons File:Honam Express 5024.JPG",
  samhwa: "Commons File:Incheon Bus 9501.JPG",
  songnisan: "Commons File:Kumho Songnisan Buslines 8213.JPG",
} as const;

/** Railway, metro and high-speed stock. Key = stable id also used by tests. */
export const RAIL_LIVERIES = {
  // ---- Korea ----
  // Mugunghwa: cream body, red window band, blue line above it, dark blue cab.
  mugunghwa: { body: "#EDE7DB", roof: "#B9B4A8", stripe: "#2E4E7E", nose: "#1D3D6B", belt: "#C8342E", evidence: EVIDENCE.mugunghwa },
  // ITX-Saemaeul: red upper body, silver lower panels, charcoal cab cap.
  "itx-saemaeul": { body: "#C8202C", roof: "#B0B2B6", stripe: "#9A9E98", nose: "#4A4F5A", belt: "#C8202C", evidence: EVIDENCE.itxSaemaeul },
  // KTX-Sancheon: white body, periwinkle blue car-end bands.
  ktx: { body: "#EEF0F0", roof: "#F7F9F9", stripe: "#5B6FBE", nose: "#3C4C8E", evidence: EVIDENCE.ktxSancheon },
  // SRT: ivory body, deep purple belt, dark aubergine roof.
  srt: { body: "#EDE3CC", roof: "#3A2433", stripe: "#4E2A55", nose: "#E4D6BC", evidence: EVIDENCE.srt },

  // ---- Switzerland / Germany / France ----
  // SBB IC2000: white upper body, charcoal inter-deck band, red doors.
  "sbb-ic2000": { body: "#E8EBEB", roof: "#4B4C47", stripe: "#D3202A", nose: "#E8EBEB", belt: "#E8EBEB", evidence: EVIDENCE.sbbIc2000 },
  // RABe 501 Giruno: white body, black window band, red door/nose blocks.
  "sbb-giruno": { body: "#F0F0EE", roof: "#E4E6E6", stripe: "#181B1A", nose: "#E23832", evidence: EVIDENCE.sbbGiruno },
  // SZU commuter stock: red body over the whole side, grey roof.
  szu: { body: "#C42E36", roof: "#4A4548", stripe: "#F2F2F0", nose: "#C42E36", evidence: EVIDENCE.szu },
  // DB ICE 4: white body, continuous dark window band, red sill stripe, red nose.
  ice: { body: "#E4E2DA", roof: "#E0E3E5", stripe: "#C63A2C", nose: "#C63A2C", evidence: EVIDENCE.ice },
  // TGV Lyria: white power car, red band sweeping down the nose.
  "tgv-lyria": { body: "#DAE1D9", roof: "#2D3134", stripe: "#D0303A", nose: "#DAE1D9", evidence: EVIDENCE.tgvLyria },

  // ---- United States ----
  // Metro-North M8: brushed stainless, red stripe below the windows, dark skirt.
  mnr: { body: "#B8B6B4", roof: "#6A6E72", stripe: "#A01C22", nose: "#B8B6B4", evidence: EVIDENCE.mnrM8 },
  // LIRR M7: stainless, yellow front band.
  lirr: { body: "#9A9EA3", roof: "#707070", stripe: "#E5B825", nose: "#23262E", evidence: EVIDENCE.lirrM7 },
  // MTA subway (R160): unpainted stainless with copper trim; the route bullet carries identity.
  mta: { body: "#A8A8A4", roof: "#8C8C88", stripe: "#A38F7D", nose: "#A8A8A4", evidence: EVIDENCE.mtaR160 },

  // ---- United Kingdom ----
  // Eurostar e320: silver-grey body, navy window panel, yellow line and nose.
  eurostar: { body: "#979CA1", roof: "#2F3B5E", stripe: "#ECD021", nose: "#ECD021", belt: "#202E46", evidence: EVIDENCE.eurostar },
  // LNER Azuma: white body, red band at window height, yellow-gold nose tip.
  lner: { body: "#C8CAC4", roof: "#767883", stripe: "#B01E24", nose: "#D9A840", belt: "#B01E24", evidence: EVIDENCE.lner },
  // Thameslink 700: white body, blue doors, yellow front mask.
  thameslink: { body: "#CAD4DD", roof: "#495157", stripe: "#3D6F99", nose: "#B78517", evidence: EVIDENCE.thameslink },
  // Southeastern 395 Javelin: navy body, orange cantrail line, yellow nose.
  "se-395": { body: "#1E2C64", roof: "#3A4580", stripe: "#D07A3A", nose: "#F2D200", evidence: EVIDENCE.javelin },
  // London Underground S Stock: silver body, red doors and cab, navy skirt band.
  tube: { body: "#999395", roof: "#8C93AB", stripe: "#B5252F", nose: "#C22530", evidence: EVIDENCE.tube },

  // ---- Japan ----
  // N700S: white body and white nose, blue window-line band. (The nose is not blue.)
  n700s: { body: "#F2F4F2", roof: "#E9ECEA", stripe: "#3A4E7A", nose: "#F2F4F2", evidence: EVIDENCE.n700s },
  // E5: tokki-green upper body over the whole upper half, white lower, pink line, green nose.
  e5: { body: "#E9E9E4", roof: "#489A83", stripe: "#E4579F", nose: "#489A83", belt: "#489A83", evidence: EVIDENCE.e5 },
  // E6: red upper body over the roof, white lower, silver line, red nose.
  e6: { body: "#E6E6EA", roof: "#D61B2A", stripe: "#9FA3A6", nose: "#D61B2A", belt: "#D61B2A", evidence: EVIDENCE.e6 },
  // E7/W7: sky-blue upper body, ivory lower, copper line, blue nose.
  e7: { body: "#F9F8F3", roof: "#5E6878", stripe: "#C09584", nose: "#0158E5", belt: "#0158E5", evidence: EVIDENCE.e7 },
  // E235 Yamanote: stainless body, uguisu-green doors and upper panels.
  e235: { body: "#DFE3E6", roof: "#9AA0A4", stripe: "#80C241", nose: "#80C241", evidence: EVIDENCE.e235 },
  // JR East line-colour stock (E233/E235/E231 series): stainless body, line-colour band.
  // Previously present in the inline ladder; kept so those services do not regress.
  chuo: { body: "#ECEFF3", roof: "#F6F8FA", stripe: "#F15A22", nose: "#F15A22", evidence: EVIDENCE.jrEastLines },
  keihin: { body: "#E8EFF5", roof: "#F5F9FC", stripe: "#00B2E5", nose: "#0095C8", evidence: EVIDENCE.jrEastLines },
  // Yokosuka/Sobu rapid: blue over cream (横須賀色).
  sobu: { body: "#EDE7D2", roof: "#F4F6F9", stripe: "#0067C0", nose: "#F2C94C", evidence: EVIDENCE.jrEastLines },
  keiyo: { body: "#ECEFF3", roof: "#F6F8FA", stripe: "#C9252F", nose: "#C9252F", evidence: EVIDENCE.jrEastLines },
  // Ueno-Tokyo line: Shonan green + orange, purple line colour on the maps.
  "ueno-tokyo": { body: "#ECEFF3", roof: "#F5F7FA", stripe: "#F68B1E", nose: "#2E8B57", evidence: EVIDENCE.jrEastLines },
  // Tokyo Metro Marunouchi: yellow body with a red cantrail band.
  tokyoMetro: { body: "#FDD531", roof: "#6A5050", stripe: "#C83A2C", nose: "#FDD531", evidence: EVIDENCE.tokyoMetro },
} as const satisfies Record<string, LiveryEntry>;

export type RailLiveryId = keyof typeof RAIL_LIVERIES;

/**
 * Neutral fallback: light body, teal waist stripe, exactly what every unlisted service drew
 * before this table existed. The roof keeps the model's own baked value so stock we have no
 * photograph for is not quietly repainted.
 */
export const DEFAULT_RAIL_LIVERY: VehicleLivery = { body: "#E4EAF0", roof: "#C9D0D6", stripe: "#0B6E87", nose: "#1B2633" };

/**
 * Matching rules, first hit wins. Ordered so the specific beats the generic: a full
 * "Tokaido Shinkansen" must not be caught by a bare `shinkansen` test, and Seoul's
 * "Line 1" must not collide with New York's "Line 7".
 */
const RAIL_RULES: ReadonlyArray<readonly [RailLiveryId, RegExp]> = [
  // Korea. ITX before the bare saemaeul test, or "ITX-Saemaeul" would match Mugunghwa first.
  ["itx-saemaeul", /itx[\s-]*saemaeul|itx-새마을/],
  ["mugunghwa", /mugunghwa|무궁화|saemaeul/],
  ["ktx", /ktx(?!.*(eum|cheongryong|candle))|sancheon/],
  ["srt", /\bsrt\b/],
  // Switzerland / Germany / France
  ["sbb-giruno", /giruno|rabe\s*50[01]/],
  // "IC" on its own is the SBB Intercity product code the Zurich fixture emits.
  ["sbb-ic2000", /^ic$|\bic\s*\d|ic2000|intercity/],
  ["szu", /\bszu\b|sihltal|uetliberg/],
  ["ice", /\bice\b/],
  ["tgv-lyria", /tgv|lyria/],
  // United States
  ["mnr", /\bmnr\b|metro-?north/],
  ["lirr", /\blirr\b|long island/],
  ["mta", /lexington|line 7|shuttle|subway/],
  // United Kingdom
  ["eurostar", /eurostar|e320|class 374/],
  ["lner", /\blner\b|azuma|class 80[01]/],
  ["thameslink", /thameslink|class 700/],
  ["se-395", /southeastern|javelin|class 395/],
  ["tube", /\btube\b|underground|\bpiccadilly\b|\bvictoria\b|\bcentral\b/],
  // Japan: named services before the generic series.
  ["n700s", /n700|tokaido/],
  // Tohoku only as the Shinkansen line itself: "Keihin-Tohoku" is a commuter line.
  ["e5", /\be5\b|(?<!keihin-)tohoku|hayabusa/],
  ["e6", /\be6\b|komachi|akita/],
  ["e7", /\be7\b|\bw7\b|hokuriku|kagayaki|tsurugi/],
  ["e235", /yamanote/],
  ["chuo", /chuo|中央線|青梅/],
  ["keihin", /keihin|negishi|京浜東北/],
  ["sobu", /sobu|yokosuka|総武|横須賀/],
  ["keiyo", /keiyo|京葉/],
  ["ueno-tokyo", /ueno-tokyo|ueno\s*tokyo|上野東京/],
  ["tokyoMetro", /marunouchi|ginza|tozai|toei|metro(?!-?north)/],
];

/** Livery id for a service, or null when no photograph supports one. */
export function railLiveryId(lineCode: string): RailLiveryId | null {
  const lc = lineCode.toLowerCase();
  for (const [id, re] of RAIL_RULES) if (re.test(lc)) return id;
  return null;
}

export function railLivery(lineCode: string): VehicleLivery {
  const id = railLiveryId(lineCode);
  return id ? RAIL_LIVERIES[id] : DEFAULT_RAIL_LIVERY;
}

/** Neutral coach fallback; the roof keeps the model's baked value, as above. */
export const DEFAULT_BUS_LIVERY: VehicleLivery = { body: "#F2F4F7", roof: "#E8EBEE", stripe: "#0B6E87", nose: "#0B6E87" };

/** Express-coach liveries, keyed by operator. */
export const BUS_LIVERIES = {
  // Japan
  willer: { body: "#EFEFF2", roof: "#E8B0DC", stripe: "#C0448A", nose: "#261918", evidence: EVIDENCE.willer },
  "jr-bus-kanto": { body: "#F0EFEA", roof: "#FFFFFF", stripe: "#9A9C9E", nose: "#151515", evidence: EVIDENCE.jrBusKanto },
  odakyu: { body: "#F6F6F5", roof: "#FFFFFF", stripe: "#E41E1E", nose: "#F04A28", evidence: EVIDENCE.odakyu },
  keio: { body: "#F4F2F0", roof: "#FFFFFF", stripe: "#9B0114", nose: "#9B0114", evidence: EVIDENCE.keio },
  "airport-limousine": { body: "#F8F8F6", roof: "#FFFFFF", stripe: "#E04A1A", nose: "#E04A1A", evidence: EVIDENCE.airportLimousine },
  alpico: { body: "#F0F0F0", roof: "#FFFFFF", stripe: "#C2436D", nose: "#F0F0F0", evidence: EVIDENCE.alpico },
  fujikyu: { body: "#F4F4F2", roof: "#FFFFFF", stripe: "#2F7D4F", nose: "#F4F4F2", evidence: EVIDENCE.fujikyu },
  // Korea
  dongyang: { body: "#F4F5F2", roof: "#FFFFFF", stripe: "#36619D", nose: "#36619D", evidence: EVIDENCE.dongyang },
  // Cream upper over olive green lower: the two-tone split is the identity cue.
  dongbu: { body: "#7E9D4D", roof: "#E8E8CC", stripe: "#E8E8CC", nose: "#4A5E36", evidence: EVIDENCE.dongbu },
  kumho: { body: "#F0F2EC", roof: "#FFFFFF", stripe: "#C03A20", nose: "#C03A20", evidence: EVIDENCE.kumho },
  chunil: { body: "#A8864F", roof: "#2A2C30", stripe: "#E6DCC8", nose: "#A8864F", evidence: EVIDENCE.chunil },
  hanil: { body: "#A48A5C", roof: "#15171C", stripe: "#5C2228", nose: "#A48A5C", evidence: EVIDENCE.hanil },
  honam: { body: "#F2F2F0", roof: "#FFFFFF", stripe: "#E0303A", nose: "#C8202A", evidence: EVIDENCE.honam },
  samhwa: { body: "#D9541E", roof: "#D9541E", stripe: "#F2F2F0", nose: "#D9541E", evidence: EVIDENCE.samhwa },
  songnisan: { body: "#F2F2F2", roof: "#D3232F", stripe: "#D3232F", nose: "#D3232F", evidence: EVIDENCE.songnisan },
} as const satisfies Record<string, LiveryEntry>;

export type BusLiveryId = keyof typeof BUS_LIVERIES;

const BUS_RULES: ReadonlyArray<readonly [BusLiveryId, RegExp]> = [
  ["willer", /willer|ウィラー/],
  ["jr-bus-kanto", /jr\s*bus|ジェイアールバス/],
  ["odakyu", /odakyu|小田急/],
  ["keio", /keio|京王/],
  ["airport-limousine", /airport limousine|空港連絡/],
  ["alpico", /alpico|アルピコ/],
  ["fujikyu", /fujikyu|富士急/],
  ["dongyang", /dongyang|동양/],
  ["dongbu", /dongbu|동부/],
  ["kumho", /kumho|금호/],
  ["chunil", /chunil|cheonil|천일/],
  ["hanil", /hanil|한일/],
  ["honam", /honam|호남/],
  ["samhwa", /samhwa|삼화/],
  ["songnisan", /songnisan|속리산/],
];

/** Livery id for a coach, or null when the operator has no photographic entry. */
export function busLiveryId(operator: string): BusLiveryId | null {
  const op = operator.toLowerCase();
  for (const [id, re] of BUS_RULES) if (re.test(op)) return id;
  return null;
}

/**
 * Operator livery first, class second. The class must never override an operator we have a
 * photograph for: premium coaches still carry their company's paint.
 */
export function busLivery(operator: string, busClass?: string): VehicleLivery {
  const id = busLiveryId(operator);
  if (id) return BUS_LIVERIES[id];
  if (busClass === "premium") return { body: "#2B3442", roof: "#3B4657", stripe: "#E2B659", nose: "#E2B659" };
  return DEFAULT_BUS_LIVERY;
}
