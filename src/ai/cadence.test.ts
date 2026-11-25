import {expect,spyOn,test} from 'bun:test';
import {createGame} from '../game';
import type {GameInput,Tactic} from '../types';
import {createHybridAI} from './index';
import {CombatObserver} from './observer';

function input():GameInput{return {moveX:0,moveZ:0,dodge:false,attack:false,block:false,parry:false,deathblow:false};}

// Exercise the same fixed-step ordering as main, including the active transition
// before the first resumed input. Four steps represent one maximum catch-up frame.
for (const resumed of [false,true]) {
  test(`second dodge dispatches within its catch-up substep${resumed ? ' after restore' : ''}`,async()=>{
    const original=Object.getOwnPropertyDescriptor(globalThis,'window');
    const requests:number[]=[];
    let step=0, crossed=0;
    const bridge={availability:async()=>true,tactic:async()=>{requests.push(step);return 'feint';}};
    Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:bridge}});
    const game=createGame(), ai=createHybridAI(t=>game.applyTactic(t)), keys=input();
    try {
      await ai.prepare();game.start();ai.tick(game.state);
      if(resumed) {
        ai.setSuspended(true); ai.setSuspended(false);
        ai.tick(game.state); // Sample the unchanged baseline before consuming the restored first input.
      }
      for(let batch=0;batch<7;batch++) {
        for(let substep=0;substep<4;substep++) {
          step++;
          keys.dodge=step===1 || step>=8;
          game.step(1/60,keys);
          if(!crossed && game.state.trace.dodges===2) crossed=step;
          ai.tick(game.state);
        }
      }
      expect(game.state.trace.dodges).toBe(2);
      expect(crossed).toBe(23); // Third fixed step in the sixth render batch.
      expect(requests).toEqual([crossed]);
      await Bun.sleep(0);expect(ai.telemetry.deviceBackend).toBe('native-model');
    } finally {ai.dispose();if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
  });
}

test('cooldown coalesces a new habit and the applied latency includes its intentional wait',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  let frame=0, processingMs=0;const clock=spyOn(performance,'now').mockImplementation(()=>frame*1000/60+processingMs);
  const requests:number[]=[], seen:Tactic[]=[];
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:{availability:async()=>true,tactic:async()=>{requests.push(frame); processingMs+=37; return 'punish';}}}});
  const game=createGame(), ai=createHybridAI(t=>seen.push(t));
  try {
    await ai.prepare();game.start();ai.tick(game.state);
    for(frame=1;frame<=105;frame++){
      game.state.time=frame/60;
      if(frame===6 || frame===12)game.state.trace.parryAttempts++;
      if(frame===24)game.state.trace.greedyChains++;
      ai.tick(game.state);
      if(requests.at(-1)===frame)await Bun.sleep(0);
    }
    expect(requests[0]).toBe(12);expect(requests[1]-requests[0]).toBeGreaterThanOrEqual(75);
    expect(requests[1]-requests[0]).toBeLessThanOrEqual(76);expect(requests).toHaveLength(2);
    const queueMs=(requests[1]-24)*1000/60;
    expect(ai.telemetry.lastQueueDelayMs).toBeCloseTo(queueMs,4);
    expect(ai.telemetry.lastRequestLatencyMs).toBeCloseTo(37,4);
    expect(seen[1].latencyMs).toBeCloseTo(queueMs+37,4);
  } finally {ai.dispose();clock.mockRestore();if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});

test('unchanged steps use sparse heuristic waits and no device requests',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');let calls=0;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:{availability:async()=>true,tactic:async()=>{calls++;return 'wait';}}}});
  const game=createGame(), seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t));
  try { await ai.prepare();game.start();ai.tick(game.state);
    for(let frame=1;frame<=600;frame++){game.state.time=frame/60;ai.tick(game.state);}
    expect(calls).toBe(0);expect(ai.telemetry.lastRequestLatencyMs).toBeNull();
    expect(ai.telemetry.lastQueueDelayMs).toBeLessThanOrEqual(ai.telemetry.lastLatencyMs);
    expect(seen.map(t=>[t.kind,t.source])).toEqual(Array.from({length:3},()=>['wait','heuristic']));
  } finally {ai.dispose();if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});

test('rolling pairs expire across idle intervals and repeated habits are throttled',()=>{
  const game=createGame(), observer=new CombatObserver();game.start();const t=game.state.trace;
  observer.reset(t,0,true);let bursts=0;
  for(let frame=1;frame<=360;frame++){
    const time=frame/60;
    if(frame===1||frame===180||frame>=192&&frame%12===0)t.blocks++;
    if(observer.poll(t,time)){const decision=observer.take(time);if(decision.kind==='break-guard'){bursts++;expect(frame).toBeGreaterThanOrEqual(192);}}
  }
  expect(bursts).toBe(2);
});

test('park discards a queued habit while preserving the current duel',()=>{
  const game=createGame(), seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t));
  game.start(); ai.tick(game.state);
  game.state.time=.1; game.state.trace.greedyChains++; ai.tick(game.state);
  game.state.time=.2; game.state.trace.blocks+=2; ai.tick(game.state);
  ai.setSuspended(true); ai.setSuspended(false);
  game.state.time=1.5; ai.tick(game.state);
  expect(seen.map(t=>t.kind)).toEqual(['punish']);
  game.state.time=2.6; ai.tick(game.state);expect(seen.map(t=>t.kind)).toEqual(['punish','wait']);ai.dispose();
});

for (const [run,secondBlockStep] of [[1,180],[2,192],[3,203]] as const) {
  test(`held guard dispatches on the second blocked strike in duel ${run}`,()=>{
    const game=createGame(), keys=input();keys.block=true;
    const blocks:number[]=[], counters:number[]=[];
    let step=0;
    const ai=createHybridAI(t=>{game.applyTactic(t);if(t.kind==='break-guard')counters.push(step);});
    try {
      game.start();for(let i=1;i<run;i++)game.retry();ai.tick(game.state);
      for(step=1;step<=secondBlockStep;step++) {
        game.step(1/60,keys);
        if(game.state.trace.blocks>blocks.length)blocks.push(step);
        ai.tick(game.state);
      }
      expect(blocks).toEqual([94,secondBlockStep]);
      expect(counters).toEqual([secondBlockStep]);
    } finally {ai.dispose();}
  });
}

test('guarding isolated strikes across a missed boss hit does not trigger a block pair',()=>{
  const game=createGame(), keys=input(), counters:Tactic[]=[];
  const ai=createHybridAI(t=>{game.applyTactic(t);if(t.kind==='break-guard')counters.push(t);});
  try {
    game.start();ai.tick(game.state);
    for(let step=1;step<=320&&game.state.trace.blocks<2;step++) {
      keys.block=game.state.trace.blocks===0 || game.state.trace.hitsTaken>0;
      game.step(1/60,keys);ai.tick(game.state);
    }
    expect(game.state.trace.blocks).toBe(2);expect(game.state.trace.hitsTaken).toBe(1);
    expect(counters).toEqual([]);
  } finally {ai.dispose();}
});

test('repeated attack presses dispatch punish on the first accepted greedy chain',()=>{
  const game=createGame(), keys=input(), attacks:number[]=[], counters:number[]=[];
  let step=0;
  const ai=createHybridAI(t=>{game.applyTactic(t);if(t.kind==='punish')counters.push(step);});
  try {
    game.start();ai.tick(game.state);
    for(step=1;step<=50;step++) {
      keys.attack=(step-1)%8===0;
      game.step(1/60,keys);
      if(game.state.trace.attacks>attacks.length)attacks.push(step);
      ai.tick(game.state);
    }
    expect(attacks).toEqual([1,25,49]);expect(game.state.trace.greedyChains).toBe(1);
    expect(counters).toEqual([49]);
  } finally {ai.dispose();}
});
