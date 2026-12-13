import type { LocalProjection } from "../../core/projection";
import type { Pt } from "./geometry";

// Approximate visible paint bounds, traced on the (640,410) crop of the BNCT
// Esri export. Use the returned extent (see bnct-parking.ts), not the request.
// Stroke spacing and width are illustrative; no lane or traffic data is added.
const pads: readonly Pt[][] = [
  [[145,195],[190,192],[190,240],[145,246]], [[197,190],[242,186],[242,234],[197,239]],
  [[248,185],[292,181],[292,228],[248,233]], [[300,170],[345,165],[345,222],[300,227]],
  [[352,165],[398,160],[398,215],[352,221]], [[405,158],[452,153],[452,208],[405,214]],
  [[460,152],[505,147],[505,200],[460,206]], [[945,62],[988,58],[988,104],[945,110]],
  [[1000,57],[1043,53],[1043,97],[1000,103]], [[1055,50],[1098,46],[1098,90],[1055,96]],
  [[1112,45],[1152,41],[1152,84],[1112,90]], [[1165,40],[1207,36],[1207,78],[1165,84]],
  [[1222,36],[1262,32],[1262,72],[1222,77]],
];

export function bnctTransferPaint(projection: LocalProjection): Pt[][] {
  return pads.map((pad) => pad.map(([x, y]) => {
    const p = projection.lonLatToWorld(128.804 + (640 + x) * 0.0000075, 35.06828125 - (410 + y) * 0.0000075);
    return [p.x, p.y];
  }));
}
