import type { BerthCallRecord, BerthSchedulePayload, VesselRecord } from "../types/diorama";
import { viewportApiFetch } from "./api-client";

/**
 * Zero-cost official terminal berth schedule adapter (PNIT, PNC, HPNT).
 * Tries edge-cached Cloudflare Pages Function (/api/berths) first, then falls back
 * to the bundled recorded snapshot so zero-API-key local usage stays populated.
 */
export async function fetchBerthSchedule(
  apiUrl: string | undefined,
  fallbackUrl: string | undefined
): Promise<BerthSchedulePayload | null> {
  if (apiUrl) {
    try {
      const res = await viewportApiFetch(apiUrl);
      if (res.ok) {
        const json = (await res.json()) as Partial<BerthSchedulePayload>;
        if (Array.isArray(json.berths) && json.berths.length > 0) {
          return {
            scene: json.scene ?? "busan-new-port",
            recordedAt: json.recordedAt ?? new Date().toISOString(),
            sourcesOk: json.sourcesOk,
            attribution: json.attribution ?? "Official Terminal Berth Schedule",
            berths: json.berths,
          };
        }
      }
    } catch {
      // fall through to bundled sample snapshot
    }
  }

  if (fallbackUrl) {
    try {
      const res = await fetch(fallbackUrl);
      if (res.ok) {
        const json = (await res.json()) as Partial<BerthSchedulePayload>;
        if (Array.isArray(json.berths)) {
          return {
            scene: json.scene ?? "busan-new-port",
            recordedAt: json.recordedAt ?? new Date().toISOString(),
            attribution: json.attribution ?? "Official Terminal Berth Schedule",
            berths: json.berths,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export function normalizeVesselName(name: string): string {
  return (name || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Convert an official terminal berth call into a VesselRecord WITHOUT fabricating an MMSI.
 * Provenance (`source: "berth_schedule"`, `terminal`, `berth`, `carrier`) is preserved explicitly.
 */
export function berthCallToVessel(call: BerthCallRecord): VesselRecord {
  return {
    id: call.id,
    mmsi: 0,
    imo: null,
    name: call.name,
    callsign: call.carrier,
    flag: call.carrier || "KR",
    shipType: 70, // Container / Cargo
    length: call.length || 260,
    beam: call.beam || 40,
    destination: `${call.terminal} ${call.berth}${call.route ? ` (${call.route})` : ""}`,
    navStatus: call.berthStatus === "berthed" ? 5 : 0,
    lon: call.lon,
    lat: call.lat,
    sog: 0,
    cog: call.heading,
    heading: call.heading,
    seen: call.atb,
    source: "berth_schedule",
    terminal: call.terminal,
    berth: call.berth,
    carrier: call.carrier,
    route: call.route,
    atb: call.atb,
    atd: call.atd,
    berthStatus: call.berthStatus,
  };
}
