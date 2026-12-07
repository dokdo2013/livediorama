import type { Gateboard, GateboardAircraft } from "../../adapters/adsb-flights";

/** Keep alphabetic concourse prefixes; only whitespace/case and numeric padding are cosmetic. */
export function normalizeGateRef(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^(\D*)0+(\d)/, "$1$2");
}
const baseGate = (ref: string): string => ref.replace(/^(\d+)[LR]$/, "$1");
const epoch = (value: string | number | null | undefined): number => {
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const ms = Date.parse(value ?? "");
  return Number.isFinite(ms) ? ms : -Infinity;
};

/** Exact substand wins. An unsuffixed stand may resolve L/R, never L directly to R. */
export function matchGateAircraft(ref: string | undefined, parked: readonly GateboardAircraft[], terminal?: string): GateboardAircraft | null {
  const key = normalizeGateRef(ref);
  if (!key) return null;
  const compatible = parked.filter((ac) => {
    const gate = normalizeGateRef(ac.gate);
    return gate && (gate === key || (baseGate(gate) === baseGate(key) && (gate === baseGate(gate) || key === baseGate(key)))) &&
      (!terminal || !ac.terminal || normalizeGateRef(terminal) === normalizeGateRef(ac.terminal));
  });
  compatible.sort((a, b) => Number(normalizeGateRef(b.gate) === key) - Number(normalizeGateRef(a.gate) === key) ||
    epoch(b.since) - epoch(a.since) || epoch(b.until) - epoch(a.until) || a.ident.localeCompare(b.ident));
  return compatible[0] ?? null;
}

/** Age alone does not change pixels, but every identity/placement change does. */
export function gateboardSignature(board: Gateboard | null | undefined): string {
  return JSON.stringify(board ? [board.airport, board.source, [...board.parked].map((ac) =>
    [ac.ident, ac.iata, ac.operator, ac.registration, ac.aircraftType, ac.terminal, ac.gate, ac.since, ac.until, ac.status]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))] : null);
}
export const isHeavyAircraft = (type: string): boolean => /^(B7[4678]|A3[3458])/.test(type.trim().toUpperCase());
