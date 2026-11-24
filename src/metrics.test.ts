import {expect,test} from 'bun:test';
import {percentile95} from './metrics';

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
