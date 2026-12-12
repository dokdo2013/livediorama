import type { LocalProjection } from "../../core/projection";
import { hash01, pointInPolygon, type Pt } from "./geometry";

// Esri World Imagery export, 2400×995. The returned extent, not the requested bbox,
// is (128.804,35.06081875,128.822,35.06828125): Esri expands latitude for the image aspect.
// Vertices and approximate row axes read on a 3× crop starting at (1900,400).
// BNCT's official layout corroborates the parking use, not its dimensions or occupancy.
const outline: Pt[] = [[585,250],[1085,188],[1125,200],[1142,240],[1138,392],[900,440],[600,490],[345,525],[325,470],[330,420],[485,385],[600,375],[568,300]];
const axes: [Pt, Pt, number][] = [
  [[625,250],[1065,218],0.30], [[660,300],[1060,245],0.60],
  [[665,352],[1010,295],0.54], [[680,425],[1065,360],0.62],
  [[360,412],[640,395],0.45], [[345,445],[660,425],0.60],
  [[345,475],[820,445],0.62], [[360,510],[530,495],0.36],
];
const paint = ["#c1c6c9", "#81939f", "#535e68", "#dedbd4", "#936361"];
export function bnctParking(projection: LocalProjection) {
  const project = ([x,y]: Pt): Pt => {
    const p = projection.lonLatToWorld(128.804 + (1900+x/3)*0.018/2400, 35.06828125 - (400+y/3)*0.0074625/995);
    return [p.x,p.y];
  };
  const ring = outline.map(project);
  const cars: { ring: Pt[]; paint: string }[] = [];
  axes.forEach(([a,b,fill], row) => {
    const [x,y] = project(a), [ex,ey] = project(b);
    const len = Math.hypot(ex-x,ey-y);
    const u = (ex-x)/len, v = (ey-y)/len;
    for (let t=1.5, slot=0; t<len-1.5; t+=2.8, slot++) {
      if (hash01(row+7,slot+19) > fill) continue;
      const footprint: Pt[] = [[-0.94,-2.2],[0.94,-2.2],[0.94,2.2],[-0.94,2.2]].map(([w,h]) => [x+u*(t+w)-v*h,y+v*(t+w)+u*h]);
      if (footprint.every(([px,py]) => pointInPolygon(px,py,ring))) {
        cars.push({ring:footprint,paint:paint[Math.floor(hash01(slot+11,row+27)*paint.length)]});
      }
    }
  });
  return {ring,cars};
}
