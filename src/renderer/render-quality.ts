/**
 * Whether the page renders at full quality (the "High" rendering preset, which is also what "Auto"
 * picks on a desktop).
 *
 * The 2026-12-12 interaction work (#732, #755) added frame budgets that trade picture for smoothness:
 * sprite stand-ins of another heading or resolution, skipped fallback vehicles, a low-resolution
 * whole-scene underlay and deferred static bakes while the camera moves, and train sprites baked at the
 * drawn size. Hyeonwoo, same day: "고품질에서는 기존처럼 최고품질로 보이도록 해야해" - on High the picture
 * must be what it was. So every one of those trades checks this flag; the optimisations that do not
 * change a pixel (occlusion grid, box rejection, cached shadow paths, single-pass blur) stay on always.
 */
let full = false;

export function setFullQuality(on: boolean): void {
  full = on;
}

export function isFullQuality(): boolean {
  return full;
}
