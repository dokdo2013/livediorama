/**
 * Two-pylon cable-stayed bridge helpers: pylon placement from the span arrangement, semi-fan
 * stay cables, and the deck height profile of the road chains that cross the cable-stayed section.
 *
 * Everything here runs once when a scene loads. Per frame the renderer only blits the baked
 * pylon sprites and the static overhead layer, so there is no per-frame geometry.
 *
 * Busan Harbor Bridge (부산항대교) values and their sources are written down in
 * docs/fidelity/busan-north-port.md.
 */
import type { Chain } from "./polyline";

/**
 * Model base name exported into public/models by tools/models/busan_bridge.py. The pylon ships as
 * two files cut at the deck surface (`-lower`, `-upper`) so the part under the deck is painted
 * before the deck and the rest after it.
 */
export const BUSAN_HARBOR_BRIDGE_PYLON_MODEL = "landmark-busan-harbor-bridge-pylon";

export type PylonPart = "lower" | "upper";

/** File name of one piece of a split pylon model. */
export function pylonModelPart(base: string, part: PylonPart): string {
  return `${base}-${part}`;
}

export interface CableStayedSpec {
  /** Span lengths from the south-west end to the north-east end (meters). Pylons sit at the two longest-span ends. */
  spansM: readonly number[];
  pylonHeightM: number;
  /** Road surface above the sea over the cable-stayed section. */
  deckHeightM: number;
  /** Half width of the deck, where the two cable planes are anchored. */
  deckHalfWidthM: number;
  /** Stay cables drawn per side of a pylon per cable plane. */
  cablesPerSide: number;
  /** Height band on the pylon shaft where the stays are anchored (semi-fan). */
  anchorBandM: [number, number];
  /** Half spacing of the two cable planes on the shaft. */
  shaftAnchorHalfWidthM: number;
  /** Stay cable stroke (default: translucent, so dense fans read as a soft haze). */
  stayStyle?: { day: string; night: string; widthM: number; minPx: number };
  /** Coloured flood glow round the pylons at night (default true). */
  nightGlow?: boolean;
  /** Pylon outline for the flat fallback and the cast shadow (default: the Busan inverted Y). */
  pylonShape?: PylonShape;
}

export interface PylonShape {
  footingTopM: number;
  legBaseHalfSpreadM: number;
  /** Height where the legs reach `joinHalfSpreadM` (the top for separate twin columns). */
  joinM: number;
  joinHalfSpreadM: number;
  crossbeamM: readonly [number, number];
  /** Two free-standing columns: no single shaft above the join. */
  twin?: boolean;
}

/**
 * 부산항대교. Published: cable-stayed section 1,114 m as 60 + 227 + 540 + 227 + 60 m,
 * pylon about 190 m, clearance 60-64 m, deck 18.2-28.7 m wide. Deck half width,
 * cable count and the anchorage band are photo estimates.
 */
export const BUSAN_HARBOR_BRIDGE: CableStayedSpec = {
  spansM: [60, 227, 540, 227, 60],
  pylonHeightM: 190,
  deckHeightM: 64,
  deckHalfWidthM: 12.5,
  cablesPerSide: 14,
  anchorBandM: [140, 184],
  shaftAnchorHalfWidthM: 2.6,
};

/**
 * Outline of the inverted-Y pylon in the model's own axes (meters), shared by the Blender script
 * (tools/models/busan_bridge.py), the flat fallback and the cast shadow. `y` is across the deck.
 */
export const BUSAN_PYLON_SHAPE: PylonShape = {
  footingTopM: 6,
  legBaseHalfSpreadM: 30,
  joinM: 132,
  joinHalfSpreadM: 3.6,
  crossbeamM: [55, 61] as const,
};

export interface XY {
  x: number;
  y: number;
}

/** Ground point in world meters (x east, y south) with a height. */
export interface Xyz extends XY {
  z: number;
}

export interface CableStayedLayout {
  start: XY;
  end: XY;
  /** Unit vector from start to end (world ground axes). */
  axis: XY;
  /** Unit vector to the left of the axis (across the deck). */
  across: XY;
  length: number;
  pylons: [XY, XY];
}

const sum = (a: readonly number[]): number => a.reduce((s, v) => s + v, 0);

/** Distances of the two pylons from the south-west end of the section. */
export function pylonStations(spansM: readonly number[]): [number, number] {
  let mainIdx = 0;
  spansM.forEach((s, i) => {
    if (s > spansM[mainIdx]) mainIdx = i;
  });
  const before = sum(spansM.slice(0, mainIdx));
  return [before, before + spansM[mainIdx]];
}

/**
 * Pylon positions along the straight section between its two mapped ends. The mapped
 * length is fitted to the published total, so the main span keeps its published length.
 */
export function layoutCableStayed(start: XY, end: XY, spec: Pick<CableStayedSpec, "spansM">): CableStayedLayout {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const axis = { x: dx / length, y: dy / length };
  const across = { x: axis.y, y: -axis.x };
  const total = sum(spec.spansM);
  const mid = length / 2;
  const [s1, s2] = pylonStations(spec.spansM);
  const at = (s: number): XY => ({ x: start.x + axis.x * s, y: start.y + axis.y * s });
  return {
    start,
    end,
    axis,
    across,
    length,
    pylons: [at(mid - total / 2 + s1), at(mid - total / 2 + s2)],
  };
}

export interface StayCable {
  /** Which cable plane: +1 on the `across` side of the deck, -1 on the other. */
  plane: 1 | -1;
  /** Anchor on the pylon shaft. */
  top: Xyz;
  /** Anchor on the deck edge. */
  deck: Xyz;
}

/**
 * Two-plane semi-fan stays for one pylon: on each side of the pylon the outermost cable is
 * anchored highest on the shaft, the innermost lowest, spread over the anchorage band.
 */
export function semiFanCables(
  layout: CableStayedLayout,
  pylonIndex: 0 | 1,
  spec: CableStayedSpec
): StayCable[] {
  const p = layout.pylons[pylonIndex];
  const total = sum(spec.spansM);
  const [s1, s2] = pylonStations(spec.spansM);
  const main = s2 - s1;
  // Back stays reach the auxiliary pier (end of the side span next to the pylon);
  // main span stays stop just short of midspan.
  const mainIdx = spec.spansM.indexOf(main);
  const side = pylonIndex === 0 ? spec.spansM[mainIdx - 1] : spec.spansM[mainIdx + 1];
  const back = side ?? (pylonIndex === 0 ? s1 : total - s2);
  const reaches = [
    { dir: -1, reach: back - 6 },
    { dir: 1, reach: main / 2 - 8 },
  ];
  const sign = pylonIndex === 0 ? 1 : -1;
  const first = 22;
  const out: StayCable[] = [];
  const n = Math.max(2, spec.cablesPerSide);
  const [zLo, zHi] = spec.anchorBandM;
  for (const { dir, reach } of reaches) {
    for (let k = 0; k < n; k++) {
      const f = k / (n - 1);
      const d = first + (reach - first) * f;
      const along = d * dir * sign;
      const zTop = zLo + (zHi - zLo) * f;
      for (const plane of [1, -1] as const) {
        out.push({
          plane,
          top: {
            x: p.x + layout.across.x * spec.shaftAnchorHalfWidthM * plane,
            y: p.y + layout.across.y * spec.shaftAnchorHalfWidthM * plane,
            z: zTop,
          },
          deck: {
            x: p.x + layout.axis.x * along + layout.across.x * spec.deckHalfWidthM * plane,
            y: p.y + layout.axis.y * along + layout.across.y * spec.deckHalfWidthM * plane,
            z: spec.deckHeightM,
          },
        });
      }
    }
  }
  return out;
}

/**
 * Pier positions of the section (ends and auxiliary piers, without the pylons) on the ground,
 * measured with the same fit as the pylons.
 */
export function cableStayedPiers(layout: CableStayedLayout, spec: Pick<CableStayedSpec, "spansM">): XY[] {
  const total = sum(spec.spansM);
  const [s1, s2] = pylonStations(spec.spansM);
  const offset = layout.length / 2 - total / 2;
  const out: XY[] = [];
  let acc = 0;
  for (let i = 0; i <= spec.spansM.length; i++) {
    if (acc !== s1 && acc !== s2) {
      const s = offset + acc;
      out.push({ x: layout.start.x + layout.axis.x * s, y: layout.start.y + layout.axis.y * s });
    }
    acc += spec.spansM[i] ?? 0;
  }
  return out;
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/**
 * Raise road chains that cross the cable-stayed section to the real deck height. Inside the
 * section (within `corridorM` of its axis) the deck is flat at `deckHeightM`; along the rest of
 * the same elevated run it rises smoothly from the run's ground ends, so approach viaducts climb
 * to the main span instead of the generic 20 m viaduct height. Returns how many chains changed.
 */
export function liftCableStayedDeck(
  chains: readonly Chain[],
  layout: CableStayedLayout,
  deckHeightM: number,
  corridorM = 22
): number {
  let changed = 0;
  for (const chain of chains) {
    const n = chain.pts.length;
    const inside: boolean[] = new Array<boolean>(n).fill(false);
    let any = false;
    for (let v = 0; v < n; v++) {
      const onBridge = (v > 0 && chain.edgeBridge[v - 1]) || (v < n - 1 && chain.edgeBridge[v]);
      if (!onBridge) continue;
      const rx = chain.pts[v][0] - layout.start.x;
      const ry = chain.pts[v][1] - layout.start.y;
      const s = rx * layout.axis.x + ry * layout.axis.y;
      const t = rx * layout.across.x + ry * layout.across.y;
      if (s >= 0 && s <= layout.length && Math.abs(t) <= corridorM) {
        inside[v] = true;
        any = true;
      }
    }
    if (!any) continue;
    // Elevated runs as vertex ranges [i, j] (edges i..j-1 are bridge edges).
    let e = 0;
    while (e < chain.edgeBridge.length) {
      if (!chain.edgeBridge[e]) {
        e++;
        continue;
      }
      const i = e;
      while (e < chain.edgeBridge.length && chain.edgeBridge[e]) e++;
      const j = e;
      let first = -1;
      let last = -1;
      for (let v = i; v <= j; v++) {
        if (!inside[v]) continue;
        if (first < 0) first = v;
        last = v;
      }
      if (first < 0) continue;
      const c = chain.cum;
      for (let v = i; v <= j; v++) {
        let z: number;
        if (v >= first && v <= last) {
          z = deckHeightM;
          // No generic viaduct piers under the stayed deck; real piers are drawn separately.
          (chain.freeSpan ??= new Array<boolean>(n).fill(false))[v] = true;
        }
        else if (v < first) z = deckHeightM * smooth((c[v] - c[i]) / Math.max(1, c[first] - c[i]));
        else z = deckHeightM * smooth((c[j] - c[v]) / Math.max(1, c[j] - c[last]));
        chain.z[v] = Math.max(chain.z[v], z);
      }
      chain.hasDeck = true;
      changed++;
    }
  }
  return changed;
}
