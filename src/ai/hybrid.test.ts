import { afterEach, expect, spyOn, test } from 'bun:test';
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
  const result = parseDoctrine(JSON.stringify(d),2,'cloud');
  expect([result.aggression,result.comboLength,result.weather,result.source]).toEqual([0.9,1,0,'cloud']);
  for (const mutation of [{lore:'<tag>'},{comboLength:1.1},{name:''},{weights:{slash:0.5}},{weather:'1'}]) {
    expect(()=>parseDoctrine(JSON.stringify({...d,...mutation}),2,'cloud')).toThrow();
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
  state.time=3; state.trace.greedyChains++; ai.tick(state); state.phase='dead'; await ai.endRun(state.trace);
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
  expect(seen[0].latencyMs).toBeGreaterThan(100); expect(ai.telemetry.lastLatencyMs).toBe(seen[0].latencyMs);
  expect(ai.telemetry.lastRequestLatencyMs).toBeGreaterThan(100);
  expect(ai.telemetry.lastQueueDelayMs+ai.telemetry.lastRequestLatencyMs!).toBeLessThanOrEqual(ai.telemetry.lastLatencyMs+1e-6);
  state.time=5; ai.tick(state); expect(calls).toBe(1); expect(ai.telemetry.lastRequestLatencyMs).toBeNull();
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

test('late raw-browser preparation releases its session after disposal, airplane or combat start',async()=>{
  for (const stop of ['dispose','airplane','combat']) {
    let start!:()=>void, complete!:(session:unknown)=>void, destroyed=0;
    const started=new Promise<void>(r=>{start=r;});
    Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{
      availability:async()=>'available',create:()=>new Promise(r=>{complete=r;start();})
    }}});
    const ai=createHybridAI(()=>{}), pending=ai.prepare(); await started;
    if (stop === 'dispose') ai.dispose(); else if(stop === 'airplane') ai.setAirplane(true); else ai.tick(arena());
    complete({destroy(){destroyed++;}}); await pending;
    expect(destroyed).toBe(1); expect(ai.telemetry.modelReady).toBe(false);
    ai.dispose(); expect(destroyed).toBe(1);
  }
});

test('lost device capability releases the session and permits a fresh user-initiated preparation',async()=>{
  let sessions=0, destroyed=0;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{availability:async()=>'available',create:async()=>{
    sessions++; return {destroy(){destroyed++;},prompt:async()=>{throw Error('Device unavailable');}};
  }}}});
  const ai=createHybridAI(()=>{}), state=arena(); await ai.prepare(); ai.tick(state); state.time=1; ai.tick(state);
  await Bun.sleep(0); expect(ai.telemetry.modelReady).toBe(false); expect(ai.telemetry.deviceBackend).toBe('heuristic');
  expect(destroyed).toBe(1); await ai.prepare(); expect(sessions).toBe(1);
  expect(ai.telemetry.deviceStatus).toContain('between duels');
  state.phase='dead'; await ai.endRun(state.trace); await ai.prepare();
  expect(sessions).toBe(2); expect(ai.telemetry.modelReady).toBe(true);
  ai.dispose(); expect(destroyed).toBe(2);
});

test('last three bounded traces survive reload and denied local storage falls back to memory',async()=>{
  const {loadHistory}=await import('./history'); let saved='';
  const localStorage={setItem(_key:string,value:string){saved=value;},getItem(){return saved;}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage}});
  const ai=createHybridAI(()=>{}); ai.setAirplane(true);
  for (let run=1;run<=5;run++) await ai.endRun({...trace(),run});
  ai.dispose(); expect(loadHistory().map(t=>t.run)).toEqual([3,4,5]);
  saved='{' ; expect(loadHistory()).toEqual([]);
  Object.defineProperty(globalThis,'window',{configurable:true,value:{get localStorage(){throw Error('Access denied');}}});
  const other=createHybridAI(()=>{}); expect((await other.endRun(trace())).source).toBe('local'); other.dispose();
});


test('each applied decision measures from observation even if a promise beats an overdue timer',async()=>{
  let clock=1000;
  const timer=spyOn(performance,'now').mockImplementation(()=>clock);
  try {
    for (const [elapsed,fail] of [[120,false],[120.5,false],[47,true]] as const) {
      bridge(async()=>{
        clock+=elapsed;
        if (fail) throw Error('Device busy');
        return 'feint';
      });
      const seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t)), state=arena();
      await ai.prepare(); ai.tick(state); state.time=1; ai.tick(state); await Bun.sleep(0);
      const expected=fail || elapsed>120 ? 'heuristic' : 'native-model';
      expect(seen).toHaveLength(1); expect(seen[0].source).toBe(expected);
      expect(seen[0].latencyMs).toBe(elapsed); expect(ai.telemetry.lastLatencyMs).toBe(elapsed);
      expect(ai.telemetry.lastQueueDelayMs).toBe(0); expect(ai.telemetry.lastRequestLatencyMs).toBe(elapsed);
      if (elapsed>120) expect(ai.telemetry.deviceStatus).toContain('deadline missed');
      ai.dispose();
    }
  } finally {timer.mockRestore();}
});

test('saved Airplane choice survives reload while actual connectivity independently gates cloud dispatch',async()=>{
  const fixture=`import {createHybridAI} from './src/ai/index';
    const values=new Map(); let fetches=0;
    globalThis.window={localStorage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)}};
    globalThis.fetch=async()=>{fetches++;throw Error('unexpected network')};
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
    const make=()=>createHybridAI(()=>{}), t=${JSON.stringify(trace())};
    const first=make(); first.setAirplane(true); first.dispose();
    const reload=make(); await reload.initialize();
    if(!reload.telemetry.airplane || !navigator.onLine || !reload.telemetry.cloudConfigured || (await reload.endRun(t)).source!=='local') throw Error('lost switch');
    reload.setAirplane(false); reload.dispose();
    Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
    const physical=make(); await physical.initialize();
    if(physical.telemetry.airplane || !physical.telemetry.cloudStatus.startsWith('Offline') || (await physical.endRun(t)).source!=='local') throw Error('lost physical state');
    physical.dispose(); Object.defineProperty(window,'localStorage',{get(){throw Error('Access denied');}});
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
    const denied=make(); denied.setAirplane(true);
    if(!denied.telemetry.airplane || (await denied.endRun(t)).source!=='local' || fetches!==0 || denied.telemetry.cloudCalls!==0) throw Error('denied storage broke offline');
    denied.dispose();`;
  const env=JSON.stringify({FIREBASE_API_KEY:'fixture',FIREBASE_PROJECT_ID:'fixture',FIREBASE_APP_ID:'fixture'});
  const child=Bun.spawn([process.execPath,'--define',`__ASHENECHO_ENV__=${env}`,'--eval',fixture],{stdout:'pipe',stderr:'pipe'});
  expect(await child.exited).toBe(0);
});

test('native session preparation is primed once per fight and reset at run end and disposal',async()=>{
  const events:string[]=[];
  const native={availability:async()=>true,prime:async(lead:boolean)=>{events.push('prime:'+lead);return true;},
    tactic:async()=>{events.push('tactic');return 'feint';},reset:async()=>{events.push('reset');}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:native}});
  const ai=createHybridAI(()=>{}), state=arena();
  ai.setAirplane(true); await ai.prepare(); ai.tick(state); ai.tick(state); state.time=1; ai.tick(state);
  await Bun.sleep(0); state.phase='dead'; await ai.endRun(state.trace);
  state.run++; state.phase='combat'; state.time=0; ai.tick(state); ai.dispose();
  expect(events).toEqual(['prime:false','prime:false','tactic','reset','prime:false','reset']);
  expect(ai.telemetry.cloudCalls).toBe(0);
});

test('first-time combat preparation returns status without probing the browser or starting a download',async()=>{
  let probes=0, creates=0;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{
    availability:async()=>{probes++;return 'downloadable';},create:async()=>{creates++;return {destroy(){},prompt:async()=>'feint'};}
  }}});
  const ai=createHybridAI(()=>{}), state=arena(); ai.tick(state); await ai.prepare();
  expect(probes).toBe(0); expect(creates).toBe(0); expect(ai.telemetry.deviceStatus).toContain('between duels');
  state.phase='dead'; await ai.endRun(state.trace); await ai.prepare(); expect(ai.telemetry.modelReady).toBe(true);
  state.run++;state.time=0;state.phase='combat';ai.tick(state);state.time=1;ai.tick(state);await Bun.sleep(0);
  expect(creates).toBe(1);expect(ai.telemetry.deviceBackend).toBe('browser-model');ai.dispose();
});

test('park retains a settled device without work on resume or a stale active native tactic',async()=>{
  let resolve!:(value:string)=>void, calls=0, canceled=0, available=0;
  const native={availability:async()=>{available++;return true;},tactic:()=>{calls++;return new Promise<string>(r=>{resolve=r;});},cancel:async()=>{canceled++;},reset:async()=>{}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:native}});
  const seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t)), state=arena();
  ai.setAirplane(true); await ai.prepare(); ai.tick(state);state.time=1;ai.tick(state);
  ai.setSuspended(true);ai.setSuspended(true); state.time=4;ai.tick(state);await ai.prepare();
  await expect(ai.endRun(trace())).rejects.toHaveProperty('name','AbortError');
  expect(canceled).toBe(1); expect(calls).toBe(1); expect(ai.telemetry.deviceStatus).toContain('paused');
  ai.setSuspended(false);const restored={...ai.telemetry}; resolve('punish');await Bun.sleep(0);
  expect(seen).toHaveLength(0);expect(ai.telemetry).toEqual(restored);expect(available).toBe(1);
  expect(ai.telemetry.airplane).toBe(true);expect(ai.telemetry.modelReady).toBe(true);
  ai.tick(state);state.time+=.1;state.trace.greedyChains++;ai.tick(state);resolve('feint');await Bun.sleep(0);expect(seen[0].source).toBe('native-model');ai.dispose();
});

test('park interrupts unfinished preparation and releases a late browser session after resume',async()=>{
  let release!:(session:unknown)=>void, started!:()=>void, destroyed=0, creates=0;
  const entered=new Promise<void>(r=>{started=r;});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{availability:async()=>'available',create:()=>{
    creates++;started();return new Promise(r=>{release=r;});
  }}}});
  const ai=createHybridAI(()=>{}), pending=ai.prepare();await entered;ai.setSuspended(true);await ai.prepare();
  ai.setSuspended(false);const restored={...ai.telemetry};release({destroy(){destroyed++;}});await pending;
  expect(ai.telemetry).toEqual(restored);expect(ai.telemetry.modelReady).toBe(false);expect(destroyed).toBe(1);expect(creates).toBe(1);ai.dispose();
});

test('idle raw context survives a park while an interrupted raw transcript is discarded',async()=>{
  let creates=0,destroys=0,complete!:(text:string)=>void;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{availability:async()=>'available',create:async()=>{
    creates++;return {destroy(){destroys++;},prompt:()=>new Promise<string>(r=>{complete=r;})};
  }}}});
  const seen:Tactic[]=[], ai=createHybridAI(t=>seen.push(t)), state=arena();await ai.prepare();
  ai.setSuspended(true);ai.setSuspended(false);expect(ai.telemetry.modelReady).toBe(true);expect(destroys).toBe(0);
  ai.tick(state);state.time=1;ai.tick(state);ai.setSuspended(true);ai.setSuspended(false);complete('punish');await Bun.sleep(0);
  expect(seen).toHaveLength(0);expect(ai.telemetry.modelReady).toBe(false);expect(destroys).toBe(1);expect(creates).toBe(1);ai.dispose();
});

test('a destroyed raw owner cannot block its replacement or release the replacement’s active slot',async()=>{
  let created=0;
  const calls:number[]=[], destroyed:number[]=[], finish:Array<(text:string)=>void>=[];
  const provider={availability:async()=>'available',create:async()=>{
    const id=++created;
    return {destroy:()=>{destroyed.push(id);},prompt:()=>{calls.push(id);return new Promise<string>(r=>{finish.push(r);});}};
  }};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:provider}});
  const ai=createHybridAI(()=>{}), state=arena();
  try {
    await ai.prepare();ai.tick(state);state.time=1;ai.tick(state);
    await Bun.sleep(145);expect(ai.telemetry.deviceStatus).toContain('deadline missed');
    ai.setSuspended(true);ai.setSuspended(false);expect(destroyed).toEqual([1]);
    state.phase='dead';await ai.endRun(state.trace);await ai.prepare();
    state.run++;state.phase='combat';state.time=0;ai.tick(state);state.time=.2;state.trace.greedyChains++;ai.tick(state);
    expect(calls).toEqual([1,2]);
    const before={...ai.telemetry};finish[0]('punish');await Bun.sleep(0);expect(ai.telemetry).toEqual(before);
    await Bun.sleep(145);expect(ai.telemetry.deviceStatus).toContain('deadline missed');
    state.time=2;state.trace.blocks+=2;ai.tick(state);
    expect(calls).toEqual([1,2]);expect(ai.telemetry.lastRequestLatencyMs).toBeNull();
    finish[1]('wait');await Bun.sleep(0);state.time=4;state.trace.greedyChains++;ai.tick(state);
    expect(calls).toEqual([1,2,2]);finish[2]('punish');await Bun.sleep(0);
    expect(ai.telemetry.deviceBackend).toBe('browser-model');
  } finally {ai.dispose();}
});

test('a fresh duel can use its replacement browser context while the destroyed context still owes a reply',async()=>{
  const prompted:number[]=[],destroyed:number[]=[],finish:Array<(reply:string)=>void>=[];
  let creates=0;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{
    availability:async()=>'available',create:async()=>{
      const id=++creates;
      return {destroy(){destroyed.push(id);},prompt:()=>{prompted.push(id);return new Promise<string>(r=>finish.push(r));}};
    }
  }}});
  const seen:Tactic[]=[],ai=createHybridAI(t=>seen.push(t)),state=arena();
  try {
    await ai.prepare();ai.tick(state);state.time=1;ai.tick(state);expect(prompted).toEqual([1]);
    state.phase='dead';await ai.endRun(state.trace);await Bun.sleep(0);
    expect(destroyed).toEqual([1]);expect(creates).toBe(2);
    state.phase='combat';state.run++;state.time=0;ai.tick(state);state.time=1;ai.tick(state);
    expect(prompted).toEqual([1,2]);
    const before={...ai.telemetry};finish[0]('punish');await Bun.sleep(0);
    expect(seen).toHaveLength(0);expect(ai.telemetry).toEqual(before);
    ai.setSuspended(true);expect(destroyed).toEqual([1,2]);
    finish[1]('feint');await Bun.sleep(0);expect(seen).toHaveLength(0);
  } finally {ai.dispose();}
});

for(const recover of ['gesture','later duel'] as const) {
  test(`failed browser rotation after six prompts recovers by ${recover}`,async()=>{
    let installed=true,creates=0,prompts=0,destroys=0;
    Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{
      availability:async()=>installed?'available':'unavailable',create:async()=>{
        creates++;return {destroy(){destroys++;},prompt:async()=>{prompts++;return 'punish';}};
      }
    }}});
    const ai=createHybridAI(()=>{}),state=arena();
    try {
      await ai.prepare();ai.tick(state);
      for(let n=1;n<=7;n++){state.time=n*3;state.trace.greedyChains++;ai.tick(state);await Bun.sleep(0);}
      expect(prompts).toBe(6);expect(destroys).toBe(1);expect(ai.telemetry.deviceBackend).toBe('heuristic');
      installed=false;state.phase='dead';await ai.endRun(state.trace);await Bun.sleep(0);
      expect(ai.telemetry.modelReady).toBe(false);expect(ai.telemetry.deviceStatus).toContain('unavailable');
      installed=true;
      if(recover==='gesture')await Promise.all([ai.prepare(),ai.prepare()]);
      else {
        state.phase='combat';state.run++;state.time=0;ai.tick(state);await ai.prepare();
        expect(creates).toBe(1);state.phase='dead';await ai.endRun(state.trace);await Bun.sleep(0);
      }
      expect(creates).toBe(2);expect(ai.telemetry.modelReady).toBe(true);
      state.phase='combat';state.run++;state.time=0;ai.tick(state);
      state.time=.1;state.trace.greedyChains++;ai.tick(state);await Bun.sleep(0);
      expect(prompts).toBe(7);expect(ai.telemetry.deviceBackend).toBe('browser-model');
    } finally {ai.dispose();}
    expect(destroys).toBe(creates);
  });
}

test('a completed browser rotation clears its pending status without relabeling the last heuristic',async()=>{
  let clones=0,finish!:(value:typeof session)=>void;
  const session={destroy(){},prompt:async()=>'punish'};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{LanguageModel:{
    availability:async()=>'available',create:async()=>({...session,clone:async()=>{
      if(++clones===1)return session;
      return new Promise<typeof session>(r=>{finish=r;});
    }})
  }}});
  const ai=createHybridAI(()=>{}),state=arena();
  try {
    await ai.prepare();ai.tick(state);
    for(let n=1;n<=7;n++){state.time=n*3;state.trace.greedyChains++;ai.tick(state);await Bun.sleep(0);}
    expect(ai.telemetry.deviceStatus).toContain('preparing browser context');
    finish({...session});await Bun.sleep(0);
    expect(ai.telemetry.deviceStatus).toBe('Browser Prompt API');
    expect(ai.telemetry.deviceBackend).toBe('heuristic');expect(ai.telemetry.lastRequestLatencyMs).toBeNull();
  } finally {ai.dispose();}
});
