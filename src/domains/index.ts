import { assertNever, type DomainPluginDescriptor } from "./types";
import type { DioramaDomain, DioramaEntity } from "../types/diorama";

export const MARITIME_DOMAIN: DomainPluginDescriptor = {
  domain: "maritime",
  icon: "harbor",
  labelEn: "Maritime",
  labelKo: "항만·해상",
  verticalAxisUnit: "sea level (0m)",
  supportedSources: ["Open Waters AIS", "Terminal Berth Schedule", "METAR Weather"],
  describeEntity(entity: DioramaEntity): string {
    if (entity.domain !== "maritime") return entity.name;
    const v = entity.vessel;
    if (v.source === "berth_schedule" && v.terminal && v.berth) {
      return `${v.name} · ${v.terminal} ${v.berth}`;
    }
    return `${v.name} · ${v.sog.toFixed(1)} kt`;
  },
};

export const RAIL_DOMAIN: DomainPluginDescriptor = {
  domain: "rail",
  icon: "rail",
  labelEn: "Rail",
  labelKo: "철도·역사",
  verticalAxisUnit: "track level (L0 / B1 / B2)",
  supportedSources: ["Seoul Metro realtimePosition", "KORAIL / TAGO", "GTFS-RT"],
  describeEntity(entity: DioramaEntity): string {
    if (entity.domain !== "rail") return entity.name;
    const lvl = entity.level === 0 ? "L0" : `B${Math.abs(entity.level)}`;
    return `${entity.lineCode} #${entity.trainNumber} · ${lvl}`;
  },
};

export const AVIATION_DOMAIN: DomainPluginDescriptor = {
  domain: "aviation",
  icon: "aviation",
  labelEn: "Aviation",
  labelKo: "공항·항공",
  verticalAxisUnit: "altitude (m MSL / ground)",
  supportedSources: ["OpenSky ADS-B", "ADS-B Exchange / airplanes.live", "METAR"],
  describeEntity(entity: DioramaEntity): string {
    if (entity.domain !== "aviation") return entity.name;
    return entity.onGround
      ? `${entity.callsign} · TAXI`
      : `${entity.callsign} · ${Math.round(entity.altitudeM)}m`;
  },
};

export const TRANSIT_DOMAIN: DomainPluginDescriptor = {
  domain: "transit",
  icon: "bus",
  labelEn: "Express Bus",
  labelKo: "고속버스·터미널",
  verticalAxisUnit: "terminal concourse & ramps (0m)",
  supportedSources: ["KOBUS / TAGO Express Schedule", "Seoul TOPIS", "OpenStreetMap"],
  describeEntity(entity: DioramaEntity): string {
    if (entity.domain !== "transit") return entity.name;
    return `${entity.operator} · ${entity.routeName} (${entity.bay})`;
  },
};

export const DOMAIN_PLUGINS: Record<DioramaDomain, DomainPluginDescriptor> = {
  maritime: MARITIME_DOMAIN,
  rail: RAIL_DOMAIN,
  aviation: AVIATION_DOMAIN,
  transit: TRANSIT_DOMAIN,
};

export function summarizeEntity(entity: DioramaEntity): string {
  switch (entity.domain) {
    case "maritime":
      return MARITIME_DOMAIN.describeEntity(entity);
    case "rail":
      return RAIL_DOMAIN.describeEntity(entity);
    case "aviation":
      return AVIATION_DOMAIN.describeEntity(entity);
    case "transit":
      return TRANSIT_DOMAIN.describeEntity(entity);
    default:
      return assertNever(entity);
  }
}
