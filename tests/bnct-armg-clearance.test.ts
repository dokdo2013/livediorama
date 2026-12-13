import fs from 'node:fs';
import { expect, it } from 'vitest';
import { LocalProjection } from '../src/core/projection';
import { HarborMapLayer } from '../src/renderer/map-layer';
import { obbsOverlap, type Obb } from '../src/renderer/berth-solver';
import { getSceneManifest } from '../src/scenes/registry';

it.each(['yard-bnct-armg', 'yard-dgt-armg'])('checks %s supports against the generated yard', (model) => {
  const scene = getSceneManifest('busan-new-port');
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync('public/scenes/busan-new-port/data/map-osm.json','utf8')), new LocalProjection(scene.bbox), scene);
  const machines = layer.yardGantryPrisms.filter(p => p.gantry?.model === model);
  const bays = layer.yardBayPrisms.map(p => {
    const {a,b} = p.stripes!;
    const hl = Math.hypot(...a)/2;
    return {cx:p.cx,cy:p.cy,ux:a[0]/(2*hl),uy:a[1]/(2*hl),hl,hb:Math.hypot(...b)/2,h:p.h};
  });
  const supports: Obb[] = [];
  let wet=0, stackHits=0, supportHits=0;
  for (const p of machines) {
    const {ux,uy,span,base} = p.gantry!;
    const sl = base/10, sw=span/(model === 'yard-bnct-armg' ? 30 : 34);
    // Combined sill/legs/bogies envelope under 20.7 m, excluding the stowed spreader.
    for(const sign of [-1,1]) {
      const support = {cx:p.cx-sign*uy*span/2,cy:p.cy+sign*ux*span/2,ux,uy,hl:6.1*sl,hb:1*sw};
      for(const u of [-1,0,1]) for(const v of [-1,0,1]) {
        if(layer.isWater(support.cx+u*ux*support.hl-v*uy*support.hb,support.cy+u*uy*support.hl+v*ux*support.hb)) wet++;
      }
      if(bays.some(b=>obbsOverlap(b,support))) stackHits++;
      if(supports.some(b=>obbsOverlap(b,support))) supportHits++;
      supports.push(support);
    }
  }
  console.log(model + ' clearance', { machines: machines.length, wet, stackHits, supportHits, maxTierHeight: Math.max(...bays.map(b=>b.h)) });
  expect(machines.length).toBeGreaterThan(0);
  expect({wet,stackHits,supportHits}).toEqual({wet:0,stackHits:0,supportHits:0});
  expect(Math.max(...bays.map(b=>b.h))).toBeLessThan(18.65);
});

it('paints BCT with the orange DGT stacking-crane model, not the pink BNCT livery', () => {
  const scene = getSceneManifest('busan-new-port');
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync('public/scenes/busan-new-port/data/map-osm.json','utf8')), new LocalProjection(scene.bbox), scene);
  const [w, s, e, n] = [128.7966, 35.0612, 128.8050, 35.0662];
  const sw = layer.projection.lonLatToWorld(w, s);
  const ne = layer.projection.lonLatToWorld(e, n);
  const inBct = layer.yardGantryPrisms.filter((p) => p.cx > Math.min(sw.x, ne.x) && p.cx < Math.max(sw.x, ne.x)
    && p.cy > Math.min(sw.y, ne.y) && p.cy < Math.max(sw.y, ne.y));
  // 30 poses are generated over BCT's blocks; a conflicting pose slides along its rails instead of
  // being dropped, so no block loses its machine (#837 production showed 6 dropped).
  expect(inBct.length).toBeGreaterThanOrEqual(30);
  for (const p of inBct) {
    expect(p.gantry?.model).toBe('yard-dgt-armg');
    expect(p.gantry?.color).toBe('#e07a30');
  }
});
