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
