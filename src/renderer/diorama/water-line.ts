import type { Pt } from "./geometry";

/** Conservative, precomputed wet-only runs. Never invent a replacement navigation route.
 * A run requires its centre and four cardinal clearance samples to be water.
 * Called on map load, not on animation frames.
 */
export function wetLineRuns(
  points: readonly Pt[],
  isWater: (x: number, y: number) => boolean,
  stepM = 10,
  clearanceM = 12
): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  const flush = (): void => { if (run.length > 1) runs.push(run); run = []; };
  const wet = (x: number, y: number): boolean =>
    [[0, 0], [clearanceM, 0], [-clearanceM, 0], [0, clearanceM], [0, -clearanceM]]
      .every(([dx, dy]) => isWater(x + dx, y + dy));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, stepM)));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (wet(p[0], p[1])) run.push(p); else flush();
    }
  }
  flush();
  return runs;
}
