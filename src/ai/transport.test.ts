import { expect, test } from 'bun:test';
import { createGame } from '../game';
import type { CombatTrace, GameInput, GameState } from '../types';
import { localDoctrine, snapshotTrace } from './doctrine';

type HybridAI = ReturnType<typeof import('./index').createHybridAI>;

function playDodges(directions:readonly (readonly [number,number])[]) {
  const game=createGame(),state=game.state;
  const input:GameInput={moveX:0,moveZ:0,attack:false,block:false,dodge:false,parry:false,deathblow:false};
  game.start();
  for(let frame=0;frame<3600 && state.phase==='combat';frame++) {
    const direction=directions[state.trace.dodges];
    input.dodge=direction!==undefined;
    input.moveX=direction?.[0] ?? 0;
    input.moveZ=direction?.[1] ?? 0;
    game.step(1/60,input);
  }
  expect(state.phase).toBe('dead');
  return state.trace;
}

test('dodge bias counts resolved lateral directions while forward and back remain in the total',()=>{
  const cases=[
    {directions:[[0,1],[0,1],[0,1],[0,1]],sides:[0,0]},
    {directions:[[0,-1],[0,-1],[0,-1],[0,-1]],sides:[0,0]},
    {directions:[[-1,0],[1,0],[-1,1],[1,-1]],sides:[2,2]},
    // With the Warden directly ahead at the opening, a neutral dodge sidesteps toward +X.
    {directions:[[0,0]],sides:[0,1]}
  ] as const;
  for(const {directions,sides} of cases) {
    const trace=playDodges(directions);
    expect([trace.dodges,trace.dodgeLeft,trace.dodgeRight]).toEqual([directions.length,...sides]);
  }
});

// Use the browser-targeted Firebase package. Only the device and HTTP endpoints are simulated.
test('device warm-up preserves cloud Auth and a rejected director still saves a local doctrine',async()=>{
  const env={FIREBASE_API_KEY:'fixture',FIREBASE_PROJECT_ID:'fixture',FIREBASE_APP_ID:'fixture'};
  const bundle=await Bun.build({entrypoints:['src/ai/index.ts'],target:'browser',format:'esm',minify:true,define:{__ASHENECHO_ENV__:JSON.stringify(env)}});
  expect(bundle.success).toBe(true);
  const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
  const originalFetch=Object.getOwnPropertyDescriptor(globalThis,'fetch')!;
  const uid='only-this-fixture-user', now=Math.floor(Date.now()/1000);
  const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const token=`${encode({alg:'none'})}.${encode({sub:uid,iat:now,exp:now+3600,auth_time:now})}.fixture`;
  const trace:CombatTrace={run:3,duration:20,outcome:'death',attacks:6,parries:2,parryAttempts:3,dodges:1,blocks:0,hitsTaken:3,damageDealt:16,dodgeLeft:1,dodgeRight:0,greedyChains:1,parryHistogram:[0,2]};
  const journalKey='ashenecho.trace-history.v1';
  const storage=new Map([[journalKey,JSON.stringify([{...trace,run:1}])]]);
  const prompts:{task:string,previousRuns:CombatTrace[],latest:CombatTrace}[]=[];
  const past=(run:number)=>snapshotTrace({...trace,run});
  // Firestore REST returns typed fields, in descending creation order for this query.
  const remoteDocuments=[4,3,2].map(run=>{
    const fields=Object.fromEntries(Object.entries(past(run)).map(([key,value])=>[key,
      Array.isArray(value) ? {arrayValue:{values:value.map(n=>({integerValue:String(n)}))}} :
        typeof value === 'string' ? {stringValue:value} : {integerValue:String(value)}]));
    const document={name:'projects/fixture/databases/(default)/documents/users/'+uid+'/runs/remote-'+run,
      fields:{trace:{mapValue:{fields}}},updateTime:'2024-01-01T00:00:00Z'};
    return {document,readTime:'2024-01-01T00:00:00Z'};
  });
  let responseText="{}", deviceAvailable=true, deviceResponse='feint';
  let holdDirector=false, entered!:()=>void, finishReply!:()=>void, directorSignal:AbortSignal|null|undefined;
  const requested=new Promise<void>(r=>{entered=r;});
  const finishDirector=new Promise<void>(r=>{finishReply=r;});
  const routes:string[]=[]; let accessToken='',writePath='',savedSource='',devicePrompts=0;
  let pauseSignup=true, observedSignup!:()=>void, releaseSignup!:()=>void, requestSignal:AbortSignal|null|undefined;
  const signupStarted=new Promise<void>(r=>{observedSignup=r;});
  const signupRelease=new Promise<void>(r=>{releaseSignup=r;});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key) ?? null,setItem:(key:string,value:string)=>storage.set(key,value)},LanguageModel:{availability:async()=>deviceAvailable?'available':'unavailable',create:async()=>({prompt:async()=>{devicePrompts++;return deviceResponse;},destroy(){}})}}});
  Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(resource:RequestInfo|URL,options:RequestInit={})=>{
    const url=new URL(resource instanceof Request ? resource.url : String(resource)); routes.push(url.pathname);
    if (url.pathname.endsWith('accounts:signUp')) {
      if (pauseSignup) {requestSignal=options.signal; observedSignup(); await signupRelease;}
      return Response.json({idToken:token,refreshToken:'fixture',expiresIn:'3600',localId:uid});
    }
    if (url.pathname.endsWith('accounts:lookup')) return Response.json({users:[{localId:uid,createdAt:String(now*1000),lastLoginAt:String(now*1000)}]});
    if (url.pathname.endsWith(':runQuery')) return Response.json(remoteDocuments);
    if (url.pathname.endsWith(':generateContent')) {
      prompts.push(JSON.parse(JSON.parse(String(options.body)).contents[0].parts[0].text));
      accessToken=new Headers(options.headers).get('authorization') || '';
      if(holdDirector) {directorSignal=options.signal; entered(); await finishDirector;}
      return Response.json({candidates:[{content:{role:'model',parts:[{text:responseText}]},finishReason:'STOP'}]});
    }
    if (url.pathname.endsWith(':commit')) {
      const document=JSON.parse(String(options.body)).writes[0].update;
      writePath=document.name; savedSource=document.fields.doctrine.mapValue.fields.source.stringValue;
      return Response.json({writeResults:[{updateTime:new Date().toISOString()}],commitTime:new Date().toISOString()});
    }
    return Response.json({error:{message:'Unexpected test route'}},{status:400});
  }});
  let ai:HybridAI|undefined;
  try {
    const module=await import('data:text/javascript;base64,'+Buffer.from(await bundle.outputs[0].arrayBuffer()).toString('base64'));
    ai=module.createHybridAI(()=>{}) as HybridAI;
    ai.setAirplane(true); await ai.prepare(); const state={phase:'combat',time:0,run:trace.run,trace} as GameState;
    ai.tick(state); state.time=1; ai.tick(state); await Bun.sleep(0);
    expect(devicePrompts).toBe(1); expect(ai.telemetry.deviceBackend).toBe('browser-model'); expect(routes).toHaveLength(0);
    deviceAvailable=false;
    ai.setAirplane(false); const pending=ai.endRun(trace); await signupStarted;
    ai.setAirplane(true); expect(requestSignal?.aborted).toBe(true); releaseSignup();
    expect((await pending).source).toBe('local'); await Bun.sleep(15);
    expect(routes.some(route=>route.endsWith('accounts:lookup'))).toBe(false);
    expect(ai.telemetry.cloudCalls).toBe(0);
    pauseSignup=false; ai.setAirplane(false); const result=await ai.endRun(trace); await Bun.sleep(20);
    expect(result.source).toBe('local'); expect(ai.telemetry.cloudCalls).toBe(1);
    expect(accessToken).toBe('Firebase '+token); expect(writePath).toContain(`/users/${uid}/runs/`); expect(savedSource).toBe('local');
    const beforeSuspension=routes.length;
    holdDirector=true; const interrupted=ai.endRun({...trace,run:4}); await requested;
    ai.setSuspended(true); expect(directorSignal?.aborted).toBe(true);
    ai.setSuspended(false); const afterResume={...ai.telemetry}, routeCount=routes.length;
    finishReply(); await expect(interrupted).rejects.toHaveProperty('name','AbortError'); await Bun.sleep(10);
    expect(ai.telemetry).toEqual(afterResume);
    expect(routes.slice(beforeSuspension).filter(r=>r.endsWith(':runQuery') || r.endsWith(':commit'))).toEqual([]);
    await expect(fetch('https://firestore.googleapis.com/v1/projects/fixture')).rejects.toHaveProperty('name','AbortError');
    expect(routes).toHaveLength(routeCount);
    // Turning the switch off reopens eligibility at the next run end, never on toggle or retry.
    ai.setAirplane(true); const localTrace={...trace,run:5};
    expect((await ai.endRun(localTrace)).source).toBe("local");
    expect(routes).toHaveLength(routeCount);
    ai.setAirplane(false); expect(ai.telemetry.cloudStatus).toBe("Cloud director ready");
    const nextTrace={...trace,run:6};
    ai.tick({...state,run:6,time:0,trace:nextTrace});
    expect(ai.telemetry.cloudStatus).toBe("Cloud director · between duels only");
    ai.setAirplane(true);ai.setAirplane(false);
    expect(ai.telemetry.cloudStatus).toBe("Cloud director · between duels only");
    await expect(fetch("https://firestore.googleapis.com/v1/projects/fixture")).rejects.toHaveProperty("name","AbortError");
    expect(routes).toHaveLength(routeCount);
    holdDirector=false;responseText=JSON.stringify({...localDoctrine(nextTrace),name:"Returning bell"});
    const recovered=await ai.endRun(nextTrace);await Bun.sleep(20);
    expect([recovered.source,recovered.name]).toEqual(["cloud","Returning bell"]);
    expect(ai.telemetry.cloudStatus).toBe("Cloud doctrine received");
    expect(ai.telemetry.cloudCalls).toBe(3);expect(savedSource).toBe("cloud");

    // The same PREFER_ON_DEVICE route returns a real SDK ON_DEVICE source when
    // the resident browser provider is ready, without counting a cloud inference.
    deviceAvailable=true;
    deviceResponse='```json\n'+JSON.stringify({...localDoctrine(nextTrace),name:'Bell on device',source:'cloud'})+'\n```';
    const localModel=await ai.endRun({...nextTrace,run:7});
    await Bun.sleep(20);
    expect([localModel.id,localModel.source,localModel.name]).toEqual(['device-8','device','Bell on device']);
    expect(ai.telemetry.cloudStatus).toBe('On-device doctrine received');
    expect(ai.telemetry.cloudCalls).toBe(3);
    deviceAvailable=false;

    // Each case reopens the saved journal through the same entry point as a page reload.
    const latest=playDodges([[0,1],[0,-1],[0,1],[0,-1]]);
    expect([latest.dodges,latest.dodgeLeft,latest.dodgeRight]).toEqual([4,0,0]);
    const cases=[
      {saved:[],expected:[2,3,4],reads:1},
      {saved:[past(4)],expected:[2,3,4],reads:1},
      {saved:[past(4),past(5)],expected:[3,4,5],reads:1},
      {saved:[past(4),past(5),past(6)],expected:[4,5,6],reads:0},
      {saved:[past(4),{run:88},past(5)],expected:[3,4,5],reads:1}
    ];
    for (const {saved,expected,reads} of cases) {
      ai.dispose();
      storage.set(journalKey,JSON.stringify(saved));
      ai=module.createHybridAI(()=>{}) as HybridAI;
      const before=routes.length, promptCount=prompts.length;
      expect((await ai.endRun(latest)).source).toBe('cloud');
      await Bun.sleep(20);
      const traffic=routes.slice(before);
      expect(traffic.filter(r=>r.endsWith(':runQuery'))).toHaveLength(reads);
      expect(traffic.filter(r=>r.endsWith(':generateContent'))).toHaveLength(1);
      expect(traffic.filter(r=>r.endsWith(':commit'))).toHaveLength(1);
      expect(accessToken).toBe('Firebase '+token);
      expect(prompts.slice(promptCount)).toEqual([{task:expect.stringContaining('next boss encounter'),previousRuns:expected.map(past),latest:snapshotTrace(latest)}]);
    }
  } finally {
    ai?.dispose(); Object.defineProperty(globalThis,'fetch',originalFetch);
    if (originalWindow) Object.defineProperty(globalThis,'window',originalWindow); else Reflect.deleteProperty(globalThis,'window');
  }
});
