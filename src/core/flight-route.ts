import type { FlightAirportInfo, FlightRouteInfo } from "../adapters/adsb-flights";

/**
 * Pure formatters for the FlightAware route context shown on the aircraft inspector card.
 * Every helper returns null when the data is missing so the card can hide the row.
 */

export type FlightRouteRowId =
  | "route"
  | "routeSource"
  | "originGate"
  | "destinationGate"
  | "status"
  | "aircraft"
  | "departure"
  | "arrival";

export interface FlightRouteRow {
  id: FlightRouteRowId;
  value: string;
}

export interface FlightRouteLabels {
  terminal: string;
  gate: string;
  scheduled: string;
  estimated: string;
  actual: string;
  /** Shown under the route when it comes from the community route table instead of FlightAware */
  communityRouteSource?: string;
}

/** True when origin/destination come from the community route table (not FlightAware). */
export function isCommunityRoute(route: FlightRouteInfo | null | undefined): boolean {
  const src = route?.routeSource ?? null;
  return Boolean(src && src.includes("vrs-standing-data"));
}

export function airportCode(a: FlightAirportInfo | null | undefined): string | null {
  if (!a) return null;
  return a.iata || a.icao || null;
}

/** "ICN → JFK (Seoul → New York)" */
export function formatRouteLine(route: FlightRouteInfo | null | undefined): string | null {
  if (!route) return null;
  const from = airportCode(route.origin);
  const to = airportCode(route.destination);
  if (!from && !to) return null;
  const codes = `${from ?? "--"} → ${to ?? "--"}`;
  const fromCity = route.origin?.city ?? null;
  const toCity = route.destination?.city ?? null;
  if (fromCity || toCity) {
    return `${codes} (${fromCity ?? "--"} → ${toCity ?? "--"})`;
  }
  return codes;
}

/** "Terminal 2 · Gate 233" (either part may be absent). */
export function formatGateLine(
  terminal: string | null | undefined,
  gate: string | null | undefined,
  labels: Pick<FlightRouteLabels, "terminal" | "gate">
): string | null {
  const parts: string[] = [];
  if (terminal) parts.push(`${labels.terminal} ${terminal}`);
  if (gate) parts.push(`${labels.gate} ${gate}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "14:05" in the airport's IANA time zone (UTC with suffix when the zone is unknown). */
export function formatLocalTime(
  iso: string | null | undefined,
  timeZone: string | null | undefined,
  locale: string
): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const opts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat(locale, { ...opts, timeZone }).format(t);
    } catch {
      // unknown zone → UTC below
    }
  }
  return `${new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(t)} UTC`;
}

/** "Sched 10:25 · Actual 10:41" — scheduled plus the best available estimate/actual. */
export function formatTimesLine(
  scheduled: string | null | undefined,
  estimated: string | null | undefined,
  actual: string | null | undefined,
  timeZone: string | null | undefined,
  labels: Pick<FlightRouteLabels, "scheduled" | "estimated" | "actual">,
  locale: string
): string | null {
  const parts: string[] = [];
  const s = formatLocalTime(scheduled, timeZone, locale);
  if (s) parts.push(`${labels.scheduled} ${s}`);
  const a = formatLocalTime(actual, timeZone, locale);
  const e = a ? null : formatLocalTime(estimated, timeZone, locale);
  if (a) parts.push(`${labels.actual} ${a}`);
  else if (e && e !== s) parts.push(`${labels.estimated} ${e}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Rows for the inspector card in display order; rows without data are omitted. */
export function describeFlightRoute(
  route: FlightRouteInfo | null | undefined,
  labels: FlightRouteLabels,
  locale: string,
  fallbackRegistration?: string | null
): FlightRouteRow[] {
  if (!route) return [];
  const rows: FlightRouteRow[] = [];
  const push = (id: FlightRouteRowId, value: string | null) => {
    if (value) rows.push({ id, value });
  };
  push("route", formatRouteLine(route));
  if (isCommunityRoute(route)) push("routeSource", labels.communityRouteSource ?? null);
  push("departure", formatTimesLine(
    route.scheduledOut,
    route.estimatedOut,
    route.actualOut,
    route.origin?.timezone,
    labels,
    locale
  ));
  push("originGate", formatGateLine(route.terminalOrigin, route.gateOrigin, labels));
  push("arrival", formatTimesLine(
    route.scheduledIn,
    route.estimatedIn,
    route.actualIn,
    route.destination?.timezone,
    labels,
    locale
  ));
  push("destinationGate", formatGateLine(route.terminalDestination, route.gateDestination, labels));
  push("status", route.status);
  const reg = route.registration || fallbackRegistration || null;
  const aircraft = [route.aircraftType, reg].filter((v): v is string => Boolean(v)).join(" · ");
  push("aircraft", aircraft || null);
  return rows;
}
