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
  // Patterns 15-17 follow Changi SQ/TR 13-14; each id has its own shader and canvas branch. Photo-derived cues, not logos.
  LA: livery("#F4F4F6", "#1B0088", "#E8114B", 15), // LATAM: white body, indigo fin, coral bands
  G3: livery("#F4F4F4", "#F26A21", "#D9DBDE", 16), // GOL: orange fin, grey/white leading-edge wedge
  AD: { ...livery("#F5F5F5", "#0B1B5E", "#1FB5D8", 17), belly: "#0B1B5E", engine: "#14246E" }, // Azul navy belly, mosaic
  // Istanbul (docs/fidelity/istanbul-airport.md). Colours: Commons logo SVG fills + IST/STN/HAJ photos.
  TK: livery("#FFFFFF", "#C70A0C", "#FFFFFF", 18), // red fin, white disc with red wild-goose cue (not exact logo)
  PC: livery("#ECECE8", "#F2A900", "#E31F26", 19), // Pegasus yellow-orange fin fading to red, horse not drawn
  VF: livery("#FFFFFF", "#002554", "#008FDA", 20), // AJet navy fin with bright blue "A" mark cue
} satisfies Record<string, AirlineLivery>;
export type AirlineId = keyof typeof AIRLINE_LIVERIES;
const IDENTITIES: Array<[AirlineId, RegExp, RegExp]> = [
  ["SQ", /^SIA/, /singapore airlines/], ["TR", /^TGW/, /scoot/],
  ["KE", /^KAL/, /korean/], ["OZ", /^AAR/, /asiana/], ["EK", /^UAE/, /emirates/],
  ["BA", /^BAW/, /british/], ["JL", /^JAL/, /japan airlines|^jal$/], ["NH", /^ANA/, /all nippon|^ana$/],
  ["AF", /^AFR/, /air france/], ["LH", /^(DLH|DLA)/, /lufthansa/], ["DL", /^(DAL|EDV)/, /delta/],
  ["B6", /^JBU/, /jetblue/], ["AA", /^AAL/, /american/], ["UA", /^(UAL|SKW)/, /united/],
  // LATAM group AOCs (Brasil TAM, Chile LAN, Peru LPE, Ecuador LNE, Express LXP, Paraguay LAP, cargo LTG/LCO).
  ["LA", /^(TAM|LAN|LPE|LNE|LXP|LAP|LTG|LCO)\d/, /latam|^tam linhas/], ["G3", /^GLO\d/, /^gol\b|gol linhas|gol transportes/],
  ["AD", /^AZU\d/, /^azul\b|azul linhas|azul brazilian/],
  ["VF", /^TKJ/, /^ajet|anadolujet/], ["TK", /^THY/, /turkish airlines|turkish cargo|^thy$/], ["PC", /^PGT/, /pegasus/],
];
export function identifyAirline(callsign: string, airline = ""): AirlineId | undefined {
  const iata = callsign.trim().toUpperCase().match(/^([A-Z0-9]{2})(?=\d)/)?.[1];
  if (iata && Object.hasOwn(AIRLINE_LIVERIES, iata)) return iata as AirlineId;
  return IDENTITIES.find(([, prefix, name]) => prefix.test(callsign.trim().toUpperCase()) || name.test(airline.toLowerCase()))?.[0];
}
export const AIRPORT_LIVERY_PROFILES = {
  sin: ["SQ", "TR"], icn: ["KE", "OZ"], hnd: ["JL", "NH"], jfk: ["DL", "B6", "AA"], cdg: ["AF"],
  // T2 domestic GOL / LATAM and LATAM long-haul at T3 hold the jet-bridge stands; Azul is mostly T1 (no bridges).
  gru: ["LA", "G3", "LA", "G3", "AD"],
  fra: ["LH", "LH_CLASSIC"], dxb: ["EK"], lhr: ["BA"], sfo: ["UA", "DL", "AA", "KE", "NH"],
  // IST is the Turkish Airlines hub; AJet (TK subsidiary, bases SAW/ESB/AYT) flies some IST routes.
  // Pegasus is SAW-centred, so it is identified for live traffic but not parked on IST stands.
  // Weighting is hub identity, not measured traffic share.
  ist: ["TK", "TK", "TK", "TK", "TK", "VF"],
  eu: ["AF", "LH", "BA"], me: ["EK"], global: ["UA", "BA", "AF", "NH", "KE"],
} as const satisfies Record<string, readonly AirlineId[]>;
export type AirportLiveryProfile = keyof typeof AIRPORT_LIVERY_PROFILES;
export const SCENE_LIVERY_PROFILES: Record<string, AirportLiveryProfile> = {
  "sao-paulo-gru": "gru",
  "singapore-changi": "sin", "incheon-airport": "icn", "tokyo-haneda": "hnd", "new-york-jfk": "jfk", "paris-cdg": "cdg",
  "frankfurt-airport": "fra", "dubai-airport": "dxb", "london-heathrow": "lhr", "san-francisco-airport": "sfo",
  "istanbul-airport": "ist",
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
  } else if (pattern === 15) { // LATAM coral bands rising aft across the indigo fin
    for (const y0 of [.08, .48]) {
      ctx.beginPath(); ctx.moveTo(0, h * (y0 + .14)); ctx.lineTo(w, h * y0); ctx.lineTo(w, h * (y0 + .12)); ctx.lineTo(0, h * (y0 + .26)); ctx.closePath(); ctx.fill();
    }
  } else if (pattern === 16) { // GOL grey wedge hugging the leading edge
    ctx.beginPath(); ctx.moveTo(0, h * .9); ctx.quadraticCurveTo(w * .42, h * .55, w * .2, h * .2); ctx.lineTo(0, h * .2); ctx.closePath(); ctx.fill();
  } else if (pattern === 17) { // Azul mosaic cluster of small coloured squares
    const tiles = ["#1FB5D8", "#17A88C", "#6CC04A", "#F2D31B", "#F28A1E", "#D0307E"];
    for (let i = 0; i < 18; i++) {
      const cx = .45 + ((i * 7) % 6) * .07, cy = .3 + ((i * 5) % 4) * .065;
      ctx.fillStyle = tiles[i % tiles.length]; ctx.fillRect(w * cx, h * cy, w * .058, h * .055);
    }
  } else if (pattern === 18) { // TK white disc, red goose cue
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.ellipse(w * .5, h * .5, w * .26, h * .36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = base; ctx.beginPath(); ctx.moveTo(w * .34, h * .64); ctx.lineTo(w * .66, h * .3);
    ctx.lineTo(w * .58, h * .5); ctx.lineTo(w * .44, h * .7); ctx.closePath(); ctx.fill();
  } else if (pattern === 19) { // Pegasus yellow to red sweep
    ctx.fillStyle = "#F07D00"; ctx.fillRect(0, h * .45, w, h * .55);
    ctx.fillStyle = accent; ctx.fillRect(0, h * .75, w, h * .25);
  } else if (pattern === 20) { // AJet blue A cue
    ctx.beginPath(); ctx.moveTo(w * .3, h * .8); ctx.lineTo(w * .52, h * .2); ctx.lineTo(w * .74, h * .8);
    ctx.lineTo(w * .62, h * .8); ctx.lineTo(w * .52, h * .48); ctx.lineTo(w * .42, h * .8); ctx.closePath(); ctx.fill();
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
