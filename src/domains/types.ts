import type { DioramaDomain, DioramaEntity } from "../types/diorama";
import type { IconName } from "../design-system/icons";

export interface DomainPluginDescriptor {
  readonly domain: DioramaDomain;
  readonly icon: IconName;
  readonly labelEn: string;
  readonly labelKo: string;
  readonly verticalAxisUnit: string;
  readonly supportedSources: readonly string[];
  describeEntity(entity: DioramaEntity): string;
}

export function assertNever(x: never): never {
  throw new Error(`Unhandled domain entity: ${JSON.stringify(x)}`);
}
