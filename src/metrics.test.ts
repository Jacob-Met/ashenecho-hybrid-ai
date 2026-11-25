import {expect,test} from 'bun:test';
import {percentile95,PresentationTiming} from './metrics';

test('p95 agrees with a fully sorted reference across ring sizes and duration distributions',()=>{
  const samples=new Float64Array(600),scratch=new Float64Array(600);
  let seed=7;
  for(let pattern=0;pattern<5;pattern++){
    for(let i=0;i<samples.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      samples[i]=pattern===0?i:pattern===1?600-i:pattern===2?.25:pattern===3?(i%4===0?250:.2):(seed%100000)/1000;
    }
    for(const count of [0,1,2,10,19,20,21,59,100,307,599,600]){
      const reference=Array.from(samples.subarray(0,count)).sort((a,b)=>a-b);
      const before=Array.from(samples);
      expect(percentile95(samples,count,scratch)).toBe(reference.length?reference[Math.min(count-1,Math.floor(count*.95))]:0);
      expect(Array.from(samples)).toEqual(before);
    }
  }
});

test('deferred active callbacks contribute CPU work and elapsed time to the next presentation',()=>{
  const timing=new PresentationTiming();
  expect(timing.record(10,true,true,1,.3,.6,.1)).toBe(false);
  expect(timing.record(20,true,false,2,.5,1,.5)).toBe(false);
  expect(timing.record(30,true,false,3,.4,2,.6)).toBe(false);
  expect(timing.record(40,true,true,4,1,2,1)).toBe(true);
  expect(timing.interval).toBe(30);expect(timing.cpu).toBe(9);
  expect(timing.simulation).toBeCloseTo(1.9);expect(timing.render).toBe(5);expect(timing.uiAudio).toBeCloseTo(2.1);
  expect(timing.record(50,true,true,1,.2,.7,.1)).toBe(true);
  expect(timing.interval).toBe(10);expect(timing.cpu).toBe(1);
});

test('paused redraws and unpresented resume work cannot dilute or contaminate active samples',()=>{
  const timing=new PresentationTiming();
  timing.record(10,true,true,1,0,1,0);
  timing.record(20,true,false,8,2,4,2);
  expect(timing.record(30,false,false,500,100,200,200)).toBe(false);
  expect(timing.record(40,false,true,9,1,7,1)).toBe(false);
  expect(timing.record(100,true,false,20,4,12,4)).toBe(false);
  expect(timing.record(110,true,true,2,.5,1,.5)).toBe(false);
  expect(timing.record(120,true,true,3,.5,2,.5)).toBe(true);
  expect(timing.interval).toBe(10);expect(timing.cpu).toBe(3);
  expect(timing.simulation).toBe(.5);expect(timing.render).toBe(2);expect(timing.uiAudio).toBe(.5);
});

test('lifecycle reset discards a partially accumulated active interval',()=>{
  const timing=new PresentationTiming();
  timing.record(0,true,true,1,0,1,0);
  expect(timing.record(1000,true,false,6,1,4,1)).toBe(false);
  timing.reset();
  expect(timing.record(5000,true,true,3,1,1,1)).toBe(false);
  expect(timing.record(5017,true,true,2,.5,1,.5)).toBe(true);
  expect(timing.interval).toBe(17);expect(timing.cpu).toBe(2);
});
