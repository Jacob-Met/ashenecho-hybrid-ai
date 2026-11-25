import { test, expect } from 'bun:test';
import { createAudio } from '../src/audio';
import { createGame } from '../src/game';

class Parameter {
  value=0;
  writes=0;
  values:{value:number;at:number}[]=[];
  setValueAtTime(value:number,at:number) {this.values.push({value,at});this.writes++;}
  exponentialRampToValueAtTime(value:number,at:number) {this.setValueAtTime(value,at);}
  linearRampToValueAtTime(value:number,at:number) {this.setValueAtTime(value,at);}
  setTargetAtTime(value:number,at:number) {this.setValueAtTime(value,at);}
  cancelScheduledValues(at:number) {this.values=this.values.filter(point=>point.at<at);}
}
class NodeStub {
  gain=new Parameter();
  frequency=new Parameter();
  target?:NodeStub;
  connect(target:NodeStub) {this.target=target;return target;}
  disconnect() {this.target=undefined;}
  reaches(end:NodeStub):boolean {return this===end||!!this.target?.reaches(end);}
}
class Source extends NodeStub {
  loop=false;
  stoppedAt:number|undefined;
  start() {}
  stop(time=0) {this.stoppedAt=time;}
}

async function withAudio(failFirstBuffer:boolean, exercise:(contexts:Context[])=>Promise<void>) {
  const contexts:Context[]=[];
  class AudioMock extends Context {
    constructor(){super();contexts.push(this);}
    override createBuffer() {
      if(failFirstBuffer&&contexts.length===1)throw new Error('Audio buffer unavailable');
      return super.createBuffer();
    }
  }
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{AudioContext:AudioMock}});
  try {await exercise(contexts);}
  finally {
    if(original)Object.defineProperty(globalThis,'window',original);
    else Reflect.deleteProperty(globalThis,'window');
  }
}

class Context {
  state='running';
  currentTime=0;
  sampleRate=80;
  destination=new NodeStub();
  sources:Source[]=[];
  closeCalls=0;
  nodes:NodeStub[]=[];
  record<T extends NodeStub>(node:T){this.nodes.push(node);return node;}
  connectedSources(){return this.sources.filter(source=>source.reaches(this.destination));}
  writes(){return this.nodes.reduce((n,node)=>n+node.gain.writes+node.frequency.writes,0);}
  createGain(){return this.record(new NodeStub());}
  createDynamicsCompressor(){return this.record(new NodeStub());}
  createBiquadFilter(){return this.record(new NodeStub());}
  createBuffer(){return {duration:2,getChannelData:()=>new Float32Array(160)};}
  createBufferSource(){const s=this.record(new Source());this.sources.push(s);return s;}
  createOscillator(){return this.createBufferSource();}
  async resume(){this.state="running";}
  async close(){this.state='closed';this.closeCalls++;}
}

test('retry ends the old bell, keeps one rain loop, and scores only advancing combat time',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.unlock();
      const ctx=contexts[0],rain=ctx.connectedSources()[0];
      expect(rain.loop).toBe(true);expect(ctx.connectedSources()).toHaveLength(1);
      audio.event('victory',0,0,1);
      expect(ctx.connectedSources()).toHaveLength(4);
      await audio.unlock();g.retry();audio.event('start',0,0,1);
      expect(contexts.length).toBe(1);
      const pitched=ctx.connectedSources().filter(source=>!source.loop);
      expect(pitched.map(source=>source.frequency.values[0]?.value)).toEqual([124,198]);
      expect(ctx.connectedSources()).toContain(rain);
      g.state.time=2;
      audio.update(g.state);
      ctx.currentTime=60;
      audio.update(g.state);
      expect(ctx.connectedSources()).toEqual([rain]);
      g.state.time=6;
      audio.update(g.state);
      expect(ctx.connectedSources()).toHaveLength(4);
    } finally {audio.dispose();}
    expect(contexts[0].sources.every(source=>source.stoppedAt===0)).toBe(true);
    await audio.unlock();
    expect(contexts.length).toBe(1);
  });
});

test('failed cold initialization closes its context and the next gesture can retry',async()=>{
  await withAudio(true,async contexts=>{
    const audio=createAudio();
    try {
      await expect(audio.unlock()).rejects.toThrow('Audio buffer unavailable');
      expect(contexts[0].closeCalls).toBe(1);
      await audio.unlock();
      expect(contexts.length).toBe(2);
      expect(contexts[1].sources.some(source=>source.loop)).toBe(true);
    } finally {audio.dispose();audio.dispose();}
    expect(contexts[1].closeCalls).toBe(1);
  });
});

test('recovery reuses an unlocked graph, honors mute, and retries rejection only on an explicit call',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.resumeIfUnlocked();
      expect(contexts.length).toBe(0);
      await audio.unlock();
      const ctx=contexts[0],gate=Promise.withResolvers<void>();
      let calls=0;
      ctx.state='interrupted';
      ctx.resume=()=>{calls++;return gate.promise;};
      audio.setMuted(true);
      await audio.resumeIfUnlocked();
      expect(calls).toBe(0);
      audio.setMuted(false);
      const first=audio.resumeIfUnlocked(),second=audio.resumeIfUnlocked();
      expect(calls).toBe(1);
      gate.reject(new Error('Gesture required'));
      await Promise.all([first,second]);
      g.start();audio.update(g.state);
      audio.event('bell',0,0,1);
      expect(calls).toBe(1);
      ctx.resume=async()=>{calls++;ctx.state='running';};
      await audio.resumeIfUnlocked();
      await audio.resumeIfUnlocked();
      expect(calls).toBe(2);
      expect(contexts.length).toBe(1);
    } finally {audio.dispose();}
  });
});

test('disposal settles pending audio recovery even when the platform resume remains pending',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    await audio.unlock();
    const ctx=contexts[0],gate=Promise.withResolvers<void>();
    ctx.state='suspended';
    ctx.resume=()=>gate.promise;
    const recovery=audio.resumeIfUnlocked();
    audio.dispose();
    await recovery;
    gate.reject(new Error('Context has closed'));
    await audio.resumeIfUnlocked();
    expect(ctx.closeCalls).toBe(1);
    expect(contexts.length).toBe(1);
  });
});

test('combat bursts reuse bounded voices, preserve steel partials, and stay silent when muted',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.unlock();
      const ctx=contexts[0],nodesAfterUnlock=ctx.nodes.length;
      expect(nodesAfterUnlock).toBe(43);
      expect(ctx.sources).toHaveLength(19);
      const rain=ctx.connectedSources()[0];
      audio.event('parry',0,0,1);
      expect(ctx.connectedSources().filter(v=>!v.loop).map(v=>v.frequency.values[0].value)).toEqual([1286,2173,3527]);
      for(let i=0;i<40;i++) {
        ctx.currentTime+=.015;
        audio.event('hit',0,0,1);audio.event('bell',0,0,1);audio.event('parry',0,0,1);
      }
      expect(ctx.nodes).toHaveLength(nodesAfterUnlock);
      expect(ctx.connectedSources().length).toBeLessThanOrEqual(11);

      audio.setMuted(true);
      expect(ctx.connectedSources()).toEqual([rain]);
      const writes=ctx.writes();g.start();
      audio.event('parry',0,0,1);audio.event('hit',0,0,1);audio.update(g.state);
      expect(ctx.writes()).toBe(writes);
      expect(ctx.nodes).toHaveLength(nodesAfterUnlock);
    } finally {audio.dispose();}
    expect(contexts[0].sources.every(s=>s.stoppedAt===0)).toBe(true);
  });
});

test('ambient taiko cannot steal a full bank of parry and terminal notes',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.unlock();g.start();
      const ctx=contexts[0];
      audio.update(g.state); // Apply weather before measuring transmissions.
      audio.event('parry',0,0,1);audio.event('victory',0,0,1);audio.event('parry',0,0,1);
      expect(ctx.connectedSources()).toHaveLength(11);
      const writes=ctx.writes();
      g.state.time=2;
      audio.update(g.state);
      expect(ctx.writes()).toBe(writes);
    } finally {audio.dispose();}
  });
});

test('a parry takes over a gliding deathblow voice without resetting its pitch during release',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    try {
      await audio.unlock();
      const ctx=contexts[0];
      audio.event('deathblow',0,0,1);
      audio.event('parry',0,0,1);
      audio.event('parry',0,0,1);
      const drum=ctx.connectedSources().find(s=>s.frequency.values[0]?.value===198)!;
      const [onset,endpoint]=drum.frequency.values;
      ctx.currentTime=.08;
      // A real AudioParam.value reflects the current point of its exponential ramp.
      const fraction=(ctx.currentTime-onset.at)/(endpoint.at-onset.at);
      const soundingPitch=onset.value*Math.pow(endpoint.value/onset.value,fraction);
      drum.frequency.value=soundingPitch;
      const scrape=ctx.connectedSources().find(s=>s.loop&&s.target?.frequency.values.some(point=>point.value===5600&&point.at===0))!.target!.frequency;
      const [filterStart,filterEnd]=scrape.values;
      const cutoff=filterStart.value*Math.pow(filterEnd.value/filterStart.value,ctx.currentTime/filterEnd.at);
      scrape.value=cutoff;
      audio.event('parry',0,0,1);
      const scheduled=drum.frequency.values;
      const outgoing=scheduled.filter(point=>point.at<=ctx.currentTime).at(-1)!;
      const incoming=scheduled.find(point=>point.at>ctx.currentTime)!;
      expect(outgoing.value).toBeCloseTo(soundingPitch,6);
      expect(incoming.at).toBeCloseTo(ctx.currentTime+.004,8);
      expect(incoming.value).toBe(1286);
      expect(scrape.values.filter(point=>point.at<=ctx.currentTime).at(-1)?.value).toBeCloseTo(cutoff,6);
    } finally {audio.dispose();}
  });
});

test('a muted delayed victory bell has no attack left after immediate unmute and retry',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    try {
      await audio.unlock();
      const ctx=contexts[0];
      audio.event('victory',0,0,1);
      const bell=ctx.connectedSources().find(s=>s.frequency.values[0]?.value===440)!;
      const outlet=bell.target!;
      expect(outlet.gain.values.some(point=>point.at>=.25&&point.value>0)).toBe(true);
      ctx.currentTime=.04;audio.setMuted(true);audio.setMuted(false);
      audio.event('start',0,0,1);
      expect(outlet.gain.values.some(point=>point.at>=.25&&point.value>0)).toBe(false);
      expect(outlet.reaches(ctx.destination)).toBe(false);
      expect(ctx.connectedSources().length).toBe(4);
    } finally {audio.dispose();}
  });
});

test('a second steal during release cancels the intermediate attack and preserves the outgoing fade',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    try {
      await audio.unlock();
      const ctx=contexts[0];
      for(const cue of ['parry','death','death','block'] as const)audio.event(cue,0,0,1);
      const block=ctx.connectedSources().find(s=>s.frequency.values[0]?.value===347)!;
      ctx.currentTime=.032;
      audio.event('hit',0,0,1);
      const intermediate=ctx.connectedSources().find(s=>s.frequency.values.some(p=>p.value===124))!;
      expect(intermediate).not.toBe(block);
      const fadeEnds=ctx.currentTime+.004;
      expect(intermediate.frequency.values.some(p=>p.at===fadeEnds&&p.value===124)).toBe(true);
      ctx.currentTime+=128/48000;
      audio.event('block',0,0,1);
      expect(block.target!.gain.values).toContainEqual({at:fadeEnds,value:0});
      expect(block.frequency.values).toContainEqual({at:ctx.currentTime+.004,value:347});
      expect(intermediate.target!.gain.values.filter(p=>p.at>ctx.currentTime&&p.value>0)).toEqual([]);
      expect(intermediate.frequency.values.filter(p=>p.at>ctx.currentTime)).toEqual([]);
    } finally {audio.dispose();}
  });
});

test('landed strikes and guarded impacts preserve a full bank of parry and terminal cues',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    try {
      await audio.unlock();
      const ctx=contexts[0];
      for(const cue of ['parry','parry','death'] as const)audio.event(cue,0,0,1);
      const writes=ctx.writes(),nodes=ctx.nodes.length;
      for(const cue of ['boss-hit','block'] as const)audio.event(cue,0,0,1);
      expect(ctx.writes()).toBe(writes);
      expect(ctx.nodes).toHaveLength(nodes);
    } finally {audio.dispose();}
  });
});
