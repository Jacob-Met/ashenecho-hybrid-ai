import { afterEach, expect, test } from 'bun:test';
import type { CombatTrace, GameState, Tactic } from '../types';
import { createHybridAI } from './index';
import { localDoctrine, parseDoctrine, snapshotTrace } from './doctrine';

function trace():CombatTrace {
  return {run:1, duration:25,outcome:'death',attacks:7,parries:1,parryAttempts:3,dodges:4,blocks:0,hitsTaken:3,damageDealt:18,dodgeLeft:3,dodgeRight:1,greedyChains:0,parryHistogram:[1,0,2]};
}
function arena():GameState {return {phase:'combat',run:1,time:0,trace:trace()} as GameState;}
const original = Object.getOwnPropertyDescriptor(globalThis,'window');
afterEach(() => {
  if (original) Object.defineProperty(globalThis,'window',original); else Reflect.deleteProperty(globalThis,'window');
});
function bridge(tactic:(prompt:string)=>Promise<string>, cancel = async()=>{}) {
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:{availability:async()=>true,tactic,cancel}}});
}

test('cloud JSON is bounded, validated and assigned a trusted source',()=>{
  const d = {...localDoctrine(trace()),aggression:100,comboLength:-20,weather:-1};
  const result = parseDoctrine(JSON.stringify(d),2);
  expect([result.aggression,result.comboLength,result.weather,result.source]).toEqual([0.9,1,0,'cloud']);
  for (const mutation of [{lore:'<tag>'},{comboLength:1.1},{name:''},{weights:{slash:0.5}},{weather:'1'}]) {
    expect(()=>parseDoctrine(JSON.stringify({...d,...mutation}),2)).toThrow();
  }
  const t = trace(), copy = snapshotTrace(t); t.parryHistogram[0] = 9;
  expect(copy.parryHistogram[0]).toBe(1);
});

test('cold local and airplane outcomes mutate doctrine without a cloud request',async()=>{
  const ai = createHybridAI(()=>{});
  await ai.initialize();
  for (const airplane of [false,true]) {
    ai.setAirplane(airplane);
    const t = trace(), d = await ai.endRun(t);
    expect(d.source).toBe('local'); expect(d.name).toBe('Reed Cutter');
    t.dodges = 0; t.blocks = 6;
    expect((await ai.endRun(t)).name).toBe('Hollow Bell');
    expect(ai.telemetry.cloudCalls).toBe(0);
  }
  ai.dispose();
});

test('successful device response is measured and late inference cannot leak into retry',async()=>{
  let resolve!:(kind:string)=>void, cancellations=0;
  bridge(()=>new Promise(r=>{resolve=r;}),async()=>{cancellations++;});
  const seen:Tactic[] = [], ai = createHybridAI(t=>seen.push(t)), state=arena();
  await ai.prepare(); ai.tick(state); state.time=1; ai.tick(state);
  resolve('feint'); await Bun.sleep(0);
  expect(seen.map(t=>[t.source,t.kind])).toEqual([['native-model','feint']]);
  expect(seen[0].latencyMs).toBeGreaterThanOrEqual(0);
  state.time=3; ai.tick(state); state.phase='dead'; await ai.endRun(state.trace);
  state.run++; state.phase='combat'; state.time=0; ai.tick(state);
  resolve('punish'); await Bun.sleep(0);
  expect(seen).toHaveLength(1); expect(cancellations).toBe(1); ai.dispose();
});

test('device deadline applies one heuristic and prevents overlapping model work',async()=>{
  let calls=0, resolve!:(response:string)=>void;
  bridge(()=>{calls++; return new Promise(r=>{resolve=r;});});
  const seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t)), state=arena();
  await ai.prepare(); ai.tick(state); state.time=1; ai.tick(state); await Bun.sleep(150);
  expect(seen.map(t=>t.source)).toEqual(['heuristic']); expect(seen[0].callout.split(' ')).toHaveLength(4);
  state.time=3; ai.tick(state); expect(calls).toBe(1);
  resolve('punish'); await Bun.sleep(0);
  expect(seen.map(t=>t.source)).toEqual(['heuristic','heuristic']); ai.dispose();
});

test('configured airplane and immediate retry suppress all requests before dispatch',async()=>{
  // Separate Bun process exercises the compiled public env without leaking mocks into other tests.
  const source = `import {createHybridAI} from './src/ai/index';
    let fetches=0; globalThis.fetch=async()=>{fetches++;throw Error('unexpected network')};
    const ai=createHybridAI(()=>{}), t=${JSON.stringify(trace())};
    ai.setAirplane(true); const first=await ai.endRun(t);
    ai.setAirplane(false); const pending=ai.endRun(t); ai.tick({phase:'combat',run:2,time:0,trace:t});
    const second=await pending; await Bun.sleep(100);
    if(!ai.telemetry.cloudConfigured||ai.telemetry.cloudCalls||fetches||first.source!=='local'||second.source!=='local')process.exit(1); ai.dispose();`;
  const env = JSON.stringify({FIREBASE_API_KEY:'test',FIREBASE_PROJECT_ID:'test',FIREBASE_APP_ID:'test'});
  const child = Bun.spawn([process.execPath,'--define',`__ASHENECHO_ENV__=${env}`,'--eval',source],{stdout:'pipe',stderr:'pipe'});
  expect(await child.exited).toBe(0);
});
