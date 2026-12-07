/** Gate occupancy inferred from cached FlightAware board legs, never an extra API request.
 * Arrivals require actual gate-in (touchdown alone is not gate arrival). Departures without
 * gate-out are considered boarding only in the two hours before their best known gate-out.
 * Unpaired arrivals expire after three hours; this is a bounded inference, not ground tracking.
 */
const HOUR = 3600000;
export const MAX_GATEBOARD_PARKED = 120;
const time = (value) => value ? Date.parse(value) : NaN;
const bestOut = (leg) => time(leg.actualOut || leg.estimatedOut || leg.scheduledOut);
const identity = (leg) => String(leg._reg || leg.registration || "").replace(/[\s-]/g, "").toUpperCase();
const iso = (ms) => new Date(ms).toISOString();

export function parkedAtGates(legs, nowMs, limit = MAX_GATEBOARD_PARKED) {
  if (!Array.isArray(legs) || !Number.isFinite(nowMs)) return [];
  const valid = legs.filter((leg) => leg && !leg.cancelled && !leg.diverted);
  const candidates = [];
  for (const leg of valid) {
    const arrival = leg._boardDirection === "arrival";
    const departure = leg._boardDirection === "departure";
    if (!arrival && !departure) continue;
    const gate = arrival ? leg.gateDestination : leg.gateOrigin;
    const terminal = (arrival ? leg.terminalDestination : leg.terminalOrigin) || null;
    if (!gate || !leg._ident) continue;
    let since;
    let until;
    if (arrival) {
      since = time(leg.actualIn);
      if (!Number.isFinite(since) || since > nowMs) continue;
      until = since + 3 * HOUR;
      // A subsequent departure of this airframe ends the arrival's occupancy, including when
      // that departure has already left (so an old arrival cannot resurrect a departed plane).
      const reg = identity(leg);
      const next = reg ? valid.filter((other) => other._boardDirection === "departure" &&
        identity(other) === reg && bestOut(other) >= since).sort((a, b) => bestOut(a) - bestOut(b))[0] : null;
      if (next) until = Math.min(until, bestOut(next));
    } else {
      if (leg.actualOut || leg._actualOff) continue;
      until = bestOut(leg);
      since = until - 2 * HOUR;
    }
    if (!Number.isFinite(since) || !Number.isFinite(until) || nowMs < since || nowMs >= until) continue;
    candidates.push({
      ident: leg._ident,
      iata: leg.flightNumber || null,
      operator: leg.operator || null,
      registration: leg.registration || null,
      aircraftType: leg.aircraftType || null,
      terminal,
      gate: String(gate).trim(),
      since: iso(since),
      until: iso(until),
      status: leg.status || null,
    });
  }
  // Most recent occupancy wins, first per airframe and then per physical terminal/gate.
  candidates.sort((a, b) => time(b.since) - time(a.since) || a.ident.localeCompare(b.ident));
  const gates = new Set();
  const aircraft = new Set();
  return candidates.filter((entry) => {
    const gateKey = `${entry.terminal || ""}:${entry.gate.toUpperCase()}`;
    const aircraftKey = identity(entry) || entry.ident;
    if (gates.has(gateKey) || aircraft.has(aircraftKey)) return false;
    gates.add(gateKey);
    aircraft.add(aircraftKey);
    return true;
  }).slice(0, limit);
}

const MIN_MS = 60 * 1000;

/**
 * Identifies real flights currently in their ground taxi window (pushback-to-takeoff or
 * touchdown-to-gate) from the already-cached FlightAware rolling board ($0 extra API spend).
 */
export function taxiingAtAirport(legs, nowMs, limit = 30) {
  if (!Array.isArray(legs) || !Number.isFinite(nowMs)) return [];
  const valid = legs.filter((leg) => leg && !leg.cancelled && !leg.diverted);
  const out = [];
  for (const leg of valid) {
    if (!leg._ident) continue;
    const arrival = leg._boardDirection === "arrival";
    const departure = leg._boardDirection === "departure";
    if (!arrival && !departure) continue;

    if (departure) {
      const gate = leg.gateOrigin;
      if (!gate) continue;
      if (leg._actualOff) continue; // already airborne
      const actOut = time(leg.actualOut);
      const estOut = bestOut(leg);
      let startMs = NaN;
      let endMs = NaN;
      if (Number.isFinite(actOut)) {
        // Real pushback observed, not yet airborne: taxiing out for up to 22 min
        if (actOut > nowMs || nowMs - actOut > 22 * MIN_MS) continue;
        startMs = actOut;
        endMs = actOut + 12 * MIN_MS;
      } else if (Number.isFinite(estOut)) {
        // Scheduled/estimated gate-out just passed within 10 min (not yet marked airborne)
        if (nowMs < estOut || nowMs - estOut > 10 * MIN_MS) continue;
        startMs = estOut;
        endMs = estOut + 10 * MIN_MS;
      } else {
        continue;
      }
      out.push({
        ident: leg._ident,
        iata: leg.flightNumber || null,
        operator: leg.operator || null,
        registration: leg.registration || null,
        aircraftType: leg.aircraftType || null,
        terminal: leg.terminalOrigin || null,
        gate: String(gate).trim(),
        direction: "outbound",
        since: iso(startMs),
        until: iso(endMs),
        status: leg.status || "Taxiing Out",
        source: "flightaware",
      });
    } else {
      const gate = leg.gateDestination;
      if (!gate) continue;
      if (leg.actualIn) continue; // already at gate
      const actOn = time(leg._actualOn);
      if (!Number.isFinite(actOn)) continue; // require real touchdown
      if (actOn > nowMs || nowMs - actOn > 16 * MIN_MS) continue;
      out.push({
        ident: leg._ident,
        iata: leg.flightNumber || null,
        operator: leg.operator || null,
        registration: leg.registration || null,
        aircraftType: leg.aircraftType || null,
        terminal: leg.terminalDestination || null,
        gate: String(gate).trim(),
        direction: "inbound",
        since: iso(actOn),
        until: iso(actOn + 9 * MIN_MS),
        status: leg.status || "Taxiing In",
        source: "flightaware",
      });
    }
  }
  out.sort((a, b) => time(b.since) - time(a.since) || a.ident.localeCompare(b.ident));
  const seen = new Set();
  return out.filter((entry) => {
    const key = identity(entry) || entry.ident;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

export function gateboardFromState(airport, state, nowMs) {
  const empty = { airport, source: "none", parked: [] };
  if (!state || state.status !== "ok" || !state.fetchedAt || !Array.isArray(state.legs)) return empty;
  // Infer direction for boards cached before the direction metadata was introduced.
  const legs = state.legs.flatMap((leg) => {
    if (!leg) return [];
    if (leg._boardDirection) return [leg];
    const directions = [];
    if (leg.origin?.icao === airport) directions.push({ ...leg, _boardDirection: "departure" });
    if (leg.destination?.icao === airport) directions.push({ ...leg, _boardDirection: "arrival" });
    return directions;
  });
  const parked = parkedAtGates(legs, nowMs);
  const taxiing = taxiingAtAirport(legs, nowMs);
  return {
    airport,
    source: "flightaware",
    boardAgeSec: Math.max(0, Math.round((nowMs - state.fetchedAt) / 1000)),
    parked,
    matches: parked.length,
    ...(taxiing.length > 0 ? { taxiing } : {}),
  };
}
