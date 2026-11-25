import {expect,test} from 'bun:test';
import {desktop,recordRenderer} from './qa/record-renderer';

test('forcing one shadow submission preserves the ordinary cadence on both renderer tiers',()=>desktop(()=>{
  for(const [name,size,period] of [['SwiftShader',384,6],['recording GPU',768,3]] as const){
    const normal=recordRenderer(name,size),forced=recordRenderer(name,size);
    try{
      for(let frame=1;frame<=period*2+1;frame++){
        for(const r of [normal,forced]){r.ready.add(1);r.ready.add(2);}
        expect(normal.step()).toBe(true);expect(forced.step(frame===2||frame===period+1)).toBe(true);
      }
      expect(normal.frames).toEqual([1,period+1,2*period+1]);
      expect(forced.frames).toEqual([1,2,period+1,2*period+1]);
      const drawsPerPass=normal.depthDraws.filter(f=>f===1).length;
      expect(drawsPerPass).toBeGreaterThan(0);
      expect(forced.depthDraws.filter(f=>f===2)).toHaveLength(drawsPerPass);
      expect(forced.depthDraws.filter(f=>f!==2)).toEqual(normal.depthDraws);
      if(name==='recording GPU'){
        expect(normal.created).toBe(0);expect(normal.polls).toEqual([]);expect(normal.composites).toBe(0);
        expect(normal.renderer.stats.submissionLimit).toBe(0);
      }
    }finally{normal.renderer.dispose();forced.renderer.dispose();}
  }
}));

test('software submissions retire FIFO, preserve deferred time and shadows, and release the fixed pool',()=>desktop(()=>{
  const r=recordRenderer('llvmpipe',384),stats=r.renderer.stats;
  try{
    expect(r.created).toBe(2);expect(stats.submissionLimit).toBe(2);
    expect(r.step()).toBe(true);expect(r.step()).toBe(true);
    expect(r.queryOrder).toEqual([1,2]);expect(stats.pendingQueries).toBe(2);
    const draws=stats.drawCalls,triangles=stats.triangles,uploads=r.uploads;
    r.ready.add(2); // A newer result must not permit overwriting the older slot.
    expect(r.step(true)).toBe(false);expect(r.step()).toBe(false);expect(r.step()).toBe(false);
    expect(r.uploads).toBe(uploads);expect(stats.drawCalls).toBe(draws);expect(stats.triangles).toBe(triangles);
    expect(stats.deferredFrames).toBe(3);expect(r.frames).toEqual([1]);expect(r.clocks).toHaveLength(2);
    r.ready.add(1);expect(r.step()).toBe(true);expect(stats.pendingQueries).toBe(1);
    expect(r.clocks[2]).toBeCloseTo(6/60,12);expect(r.frames).toEqual([1,6]);
    for(let i=0;i<4;i++){r.ready.add(1);r.ready.add(2);expect(r.step()).toBe(true);}
    expect(r.frames).toEqual([1,6,10]); // The seventh actual submission is naturally scheduled.
    expect(r.queryOrder).toEqual([1,2,1,2,1,2,1]);expect(r.composites).toBe(7);expect(r.created).toBe(2);
  }finally{r.renderer.dispose();}
  expect(r.deleted).toEqual([1,2]);expect(stats.pendingQueries).toBe(0);
}));

test('active and paused resizes keep the old backing store until the replacement scene is admitted',()=>desktop(()=>{
  for(const paused of [false,true]){
    const r=recordRenderer('SwiftShader',384),stats=r.renderer.stats;
    try{
      expect(r.step()).toBe(true);expect(r.step()).toBe(true);
      const draws=stats.drawCalls,textureCount=r.textures.length,depthCount=r.depthSizes.length;
      const lastCamera=r.cameraFrames.length,delta=paused?0:1/60;
      r.canvas.clientWidth=500;r.canvas.clientHeight=500;r.renderer.resize();
      expect(r.step(paused,delta)).toBe(false);
      r.canvas.clientWidth=396;r.canvas.clientHeight=704;r.renderer.resize();
      expect(r.step(paused,delta)).toBe(false);
      expect([r.canvas.width,r.canvas.height,stats.width,stats.height]).toEqual([704,396,704,396]);
      expect(r.textures).toHaveLength(textureCount);expect(r.depthSizes).toHaveLength(depthCount);
      expect(r.aspects).toEqual([704/396]);expect(r.cameraFrames).toHaveLength(lastCamera);
      expect(stats.drawCalls).toBe(draws);expect(r.composites).toBe(2);
      r.ready.add(1);expect(r.step(paused,delta)).toBe(true);
      expect([r.canvas.width,r.canvas.height,stats.width,stats.height]).toEqual([396,704,396,704]);
      expect(r.textures.slice(textureCount)).toEqual([[396,704],[66,118]]);
      expect(r.depthSizes.slice(depthCount)).toEqual([[396,704]]);
      expect(r.aspects).toEqual([704/396,396/704]);expect(r.cameraFrames.at(-1)).toBe(5);
      expect(r.frames).toEqual([1,5]);expect(r.composites).toBe(3);expect(stats.pendingQueries).toBe(2);
    }finally{r.renderer.dispose();}
  }
}));
