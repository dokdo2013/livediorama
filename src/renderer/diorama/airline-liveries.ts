/** Stylised identity cues, not exact logos or measured airport traffic shares. */
export interface AirlineLivery {
  fuselage: string; belly: string; tail: string; tailAccent: string; wings: string; engine: string; pattern: number;
}
const livery = (fuselage: string, tail: string, tailAccent: string, pattern: number): AirlineLivery =>
  ({ fuselage, tail, tailAccent, pattern, belly: "#D8E0E8", wings: "#DCE3EB", engine: fuselage });
export const AIRLINE_LIVERIES = {
  SQ: livery("#FFFFFF", "#102B50", "#EAB747", 13), // stylised golden bird, not exact logo
  TR: livery("#FFFFFF", "#FFDC00", "#111111", 14), // Scoot yellow / black wordmark cue
  KE: livery("#71C4E5", "#71C4E5", "#142A50", 1), // 2025 navy Taegeuk
  OZ: livery("#F4F3EE", "#4D5058", "#E82335", 2),
  EK: livery("#FFFFFF", "#FFFFFF", "#D71921", 3),
  BA: livery("#F7F9FC", "#092A5E", "#EF3340", 4),
  JL: livery("#FFFFFF", "#FFFFFF", "#CC0022", 5),
  NH: livery("#FFFFFF", "#154A97", "#31B7E7", 6),
  AF: livery("#FFFFFF", "#FFFFFF", "#ED2939", 7),
  LH: livery("#FFFFFF", "#05164D", "#FFFFFF", 8), // current white crane
  LH_CLASSIC: livery("#FFFFFF", "#05164D", "#FFAD00", 8),
  DL: livery("#FFFFFF", "#071D49", "#D7193F", 9),
  B6: livery("#FFFFFF", "#003876", "#00A1DE", 10),
  AA: livery("#D8DEE4", "#EAEFF3", "#C8102E", 11),
  UA: livery("#F7F9FC", "#005DAA", "#70B5E5", 12),
} satisfies Record<string, AirlineLivery>;
export type AirlineId = keyof typeof AIRLINE_LIVERIES;
const IDENTITIES: Array<[AirlineId, RegExp, RegExp]> = [
  ["SQ", /^SIA/, /singapore airlines/], ["TR", /^TGW/, /scoot/],
  ["KE", /^KAL/, /korean/], ["OZ", /^AAR/, /asiana/], ["EK", /^UAE/, /emirates/],
  ["BA", /^BAW/, /british/], ["JL", /^JAL/, /japan airlines|^jal$/], ["NH", /^ANA/, /all nippon|^ana$/],
  ["AF", /^AFR/, /air france/], ["LH", /^(DLH|DLA)/, /lufthansa/], ["DL", /^(DAL|EDV)/, /delta/],
  ["B6", /^JBU/, /jetblue/], ["AA", /^AAL/, /american/], ["UA", /^(UAL|SKW)/, /united/],
];
export function identifyAirline(callsign: string, airline = ""): AirlineId | undefined {
  return IDENTITIES.find(([, prefix, name]) => prefix.test(callsign.trim().toUpperCase()) || name.test(airline.toLowerCase()))?.[0];
}
export const AIRPORT_LIVERY_PROFILES = {
  sin: ["SQ", "TR"], icn: ["KE", "OZ"], hnd: ["JL", "NH"], jfk: ["DL", "B6", "AA"], cdg: ["AF"],
  fra: ["LH", "LH_CLASSIC"], dxb: ["EK"], lhr: ["BA"], sfo: ["UA", "DL", "AA", "KE", "NH"],
  eu: ["AF", "LH", "BA"], me: ["EK"], global: ["UA", "BA", "AF", "NH", "KE"],
} as const satisfies Record<string, readonly AirlineId[]>;
export type AirportLiveryProfile = keyof typeof AIRPORT_LIVERY_PROFILES;
export const SCENE_LIVERY_PROFILES: Record<string, AirportLiveryProfile> = {
  "singapore-changi": "sin", "incheon-airport": "icn", "tokyo-haneda": "hnd", "new-york-jfk": "jfk", "paris-cdg": "cdg",
  "frankfurt-airport": "fra", "dubai-airport": "dxb", "london-heathrow": "lhr", "san-francisco-airport": "sfo",
};
export function standLivery(profile: AirportLiveryProfile, seed: number): AirlineLivery {
  const ids = AIRPORT_LIVERY_PROFILES[profile];
  return AIRLINE_LIVERIES[ids[Math.min(ids.length - 1, Math.max(0, Math.floor(seed * ids.length)))]];
}
/** Canvas fallback: bounded coloured bands/emblems at the original fin size. */
export function drawTailPattern(ctx: CanvasRenderingContext2D, pattern: number, x: number, y: number, w: number, h: number, base: string, accent: string): void {
  ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  if (pattern === 13) {
    ctx.beginPath(); ctx.moveTo(w*.2,h*.7); ctx.lineTo(w*.75,h*.2); ctx.lineTo(w*.6,h*.6);
    ctx.lineTo(w*.4,h*.58); ctx.lineTo(w*.27,h*.8); ctx.closePath(); ctx.fill();
  } else if (pattern === 14) {
    ctx.save(); ctx.translate(w*.15,h*.55); ctx.rotate(-.18); ctx.fillRect(0,0,w*.7,h*.16); ctx.restore();
  } else if ([1, 5, 8, 12].includes(pattern)) {
    ctx.beginPath(); ctx.ellipse(w * .52, h * .5, w * .24, h * .35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = base; ctx.fillRect(w * .32, h * .46, w * .4, h * .09);
  } else {
    const colors = pattern === 3 ? ["#009A49", "#FFFFFF", "#111111"] : pattern === 7 ? ["#002157", "#FFFFFF", "#ED2939"] : pattern === 2 ? ["#E82335", "#FFD044", "#1768A9"] : [accent, base, "#FFFFFF", accent];
    colors.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, h * i / colors.length, w, h / colors.length + .1); });
    if (pattern === 3) { ctx.fillStyle = accent; ctx.fillRect(0, 0, w * .25, h); }
  }
  ctx.restore();
}
