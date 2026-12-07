import type { Gateboard, GateboardAircraft } from "../../adapters/adsb-flights";

/**
 * OSM gate labels and FlightAware board gates are written differently: OSM
 * carries "508L"/"508R" substands and "A11"; a board can hand over " a 011 ".
 * Only whitespace, case and numeric zero padding are cosmetic, so they are the
 * only things dropped here. A concourse letter is evidence and stays.
 */
export function normalizeGateRef(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^(\D*)0+(\d)/, "$1$2");
}

/** "508L" -> "508": the stand a substand belongs to. */
const baseGate = (ref: string): string => ref.replace(/^(\d+)[LR]$/, "$1");

const epoch = (value: string | null | undefined): number => {
  const ms = Date.parse(value ?? "");
  return Number.isFinite(ms) ? ms : -Infinity;
};

/**
 * A board leg belongs to a stand when the labels are the same gate, or when one
 * of them is the unsuffixed stand of a left/right pair. "508L" never matches
 * "508R": the two substands park separate airframes.
 */
const sameStand = (gate: string, key: string): boolean => {
  if (gate === key) return true;
  return baseGate(gate) === baseGate(key) && (gate === baseGate(gate) || key === baseGate(key));
};

/**
 * The airframe the board shows parked at this gate, or null. Identity evidence,
 * not a guess: a ref the board does not list parks nothing. Ties (the same gate
 * listed twice in one poll) go to the most recent gate-in, then the later
 * gate-out, then ident, so the choice never depends on feed order.
 */
export function matchGateAircraft(
  ref: string | undefined,
  parked: readonly GateboardAircraft[],
  terminal?: string,
): GateboardAircraft | null {
  const key = normalizeGateRef(ref);
  if (!key) return null;
  const compatible = parked.filter((ac) => {
    const gate = normalizeGateRef(ac.gate);
    if (!gate || !sameStand(gate, key)) return false;
    return !terminal || !ac.terminal || normalizeGateRef(terminal) === normalizeGateRef(ac.terminal);
  });
  compatible.sort((a, b) =>
    Number(normalizeGateRef(b.gate) === key) - Number(normalizeGateRef(a.gate) === key) ||
    epoch(b.since) - epoch(a.since) || epoch(b.until) - epoch(a.until) || a.ident.localeCompare(b.ident));
  return compatible[0] ?? null;
}

/**
 * What the board shape changes on screen: airport, source and every parked
 * identity with its gate. `boardAgeSec` and feed order are left out on purpose,
 * so a board that is only ageing or reshuffled never invalidates the bake.
 */
export function gateboardSignature(board: Gateboard | null | undefined): string {
  if (!board) return "none";
  const legs = board.parked.map((ac) =>
    [ac.ident, ac.iata, ac.operator, ac.registration, ac.aircraftType, ac.terminal, ac.gate, ac.since, ac.until, ac.status])
    .map((leg) => JSON.stringify(leg)).sort();
  return JSON.stringify([board.airport, board.source, legs]);
}

/**
 * The static bake key for a parking state. The authority is part of it: the
 * same board draws a different apron in live (board only) than in replay
 * (decorative plan plus board overrides).
 */
export const parkingCacheKey = (authority: "merged" | "board", board: Gateboard | null | undefined): string =>
  `${authority}|${gateboardSignature(board)}`;

/** Wide-body class from the airframe type the board reports (narrow-body otherwise). */
export const isHeavyAircraft = (type: string): boolean => /^(B7[4678]|A3[3458])/.test(type.trim().toUpperCase());

function normKey(v: string | null | undefined): string {
  return String(v ?? "").replace(/[\s-]+/g, "").toUpperCase();
}

export interface AviationHudFlight {
  onGround: boolean;
  callsign?: string | null;
  registration?: string | null;
}

export interface AviationHudCounts {
  total: number;
  airborne: number;
  onGround: number;
  dockedCount: number;
  adsbGroundOnlyCount: number;
}

/**
 * Reconciles live ADS-B aircraft in view with live gateboard-docked aircraft so the HUD
 * KPI card ("Aircraft / Airborne / On ground & parked") never contradicts the apron count
 * and never double-counts an aircraft transmitting ADS-B from its docked gate.
 */
export function computeAviationHudCounts(
  flights: readonly AviationHudFlight[],
  docked: readonly GateboardAircraft[],
): AviationHudCounts {
  const dockedIds = new Set<string>();
  const dockedRegs = new Set<string>();
  for (const d of docked) {
    const id = normKey(d.ident);
    const iata = normKey(d.iata);
    const reg = normKey(d.registration);
    if (id) dockedIds.add(id);
    if (iata) dockedIds.add(iata);
    if (reg) dockedRegs.add(reg);
  }

  let airborne = 0;
  let adsbGroundOnlyCount = 0;
  for (const f of flights) {
    if (!f.onGround) {
      airborne++;
      continue;
    }
    const cs = normKey(f.callsign);
    const reg = normKey(f.registration);
    if ((cs && dockedIds.has(cs)) || (reg && dockedRegs.has(reg))) continue;
    adsbGroundOnlyCount++;
  }

  const dockedCount = docked.length;
  const onGround = dockedCount + adsbGroundOnlyCount;
  return {
    total: airborne + onGround,
    airborne,
    onGround,
    dockedCount,
    adsbGroundOnlyCount,
  };
}
