import assert from 'node:assert/strict';
import {PNG} from 'playwright-core/lib/utilsBundle';

export function checkArenaPixels(png,name) {
  const {width,height,data}=PNG.sync.read(png);
  // Sample the scene to the right of centered text, or above the tall portrait drawer.
  const portraitDrawer=name==='09-mobile-director';
  const x0=Math.ceil(width*.72),x1=Math.floor(width*.90);
  const y0=Math.ceil(height*(portraitDrawer ? .105 : .28)),y1=Math.floor(height*(portraitDrawer ? .19 : .48));
  let samples=0,lit=0,sum=0,squares=0;
  for(let y=y0;y<y1;y+=4)for(let x=x0;x<x1;x+=4){
    const i=4*(y*width+x),luma=(data[i]+2*data[i+1]+data[i+2])/4;
    samples++;sum+=luma;squares+=luma*luma;
    if(luma>=18)lit++;
  }
  const litFraction=lit/samples,lumaVariance=squares/samples-(sum/samples)**2;
  assert.ok(litFraction>=.10&&lumaVariance>=8,
    name+' arena is blank or lacks scene detail: lit fraction '+litFraction.toFixed(3)+', luma variance '+lumaVariance.toFixed(2));
  return {region:{x0,x1,y0,y1},samples,litFraction,lumaVariance};
}
