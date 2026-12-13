import type { LdmModel } from "../models/ldm";

export type YardMachineKind = "yard-rtg" | "yard-straddle" | "yard-bnct-armg" | "yard-dgt-armg";

/** Surveyed machine spec. The nominal height ends at the girder, not the machinery-house
 * bounding box, so it must be scaled by the explicit model height (parseLdm preserves it).
 * rtg: yard-gen GANTRY.rtg span 23.5m over six rows and truck lane, wheelbase7m, 18m 1-over-5.
 * straddle: one row3.5m, wheelbase6.4m, 14.5m 1-over-3 (tools/models/yard_equipment.py).
 */
export const YARD_MACHINE_SPECS = {
  "yard-rtg": { spanM: 23.5, wheelbaseM: 7, nominalHeightM: 18 },
  "yard-dgt-armg": { spanM: 34, wheelbaseM: 10, nominalHeightM: 24 },
  "yard-bnct-armg": { spanM: 30, wheelbaseM: 10, nominalHeightM: 24 },
  "yard-straddle": { spanM: 3.5, wheelbaseM: 6.4, nominalHeightM: 14.5 },
} as const;

export interface YardMachineModelScale {
  kind: YardMachineKind;
  spanM: number;
  wheelbaseM: number;
  nominalHeightM: number;
  fromModel: Pick<LdmModel, "height">;
  heightExaggeration: number;
}

export function yardMachineScale(input: YardMachineModelScale): [number, number, number] {
  const spec = YARD_MACHINE_SPECS[input.kind];
  return [
    input.spanM / spec.spanM,
    input.wheelbaseM / spec.wheelbaseM,
    (input.nominalHeightM * input.heightExaggeration) / input.fromModel.height,
  ];
}
